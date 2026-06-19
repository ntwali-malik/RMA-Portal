package rma.project.rma.service;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import rma.project.rma.dto.InvoiceMonthlySummaryResponse;
import rma.project.rma.dto.InvoicePaymentResponse;
import rma.project.rma.dto.InvoiceReceivablesSummaryResponse;
import rma.project.rma.dto.InvoiceRecordResponse;
import rma.project.rma.dto.InvoiceTraderSummaryResponse;
import rma.project.rma.dto.PendingInvoicePaymentResponse;
import rma.project.rma.dto.RecordInvoicePaymentRequest;
import rma.project.rma.dto.RejectInvoicePaymentRequest;
import rma.project.rma.dto.TraderInvoiceLineItemResponse;
import rma.project.rma.dto.TraderInvoiceResponse;
import rma.project.rma.entity.CurrencyCode;
import rma.project.rma.entity.Invoice;
import rma.project.rma.entity.InvoiceLineItem;
import rma.project.rma.entity.InvoicePayment;
import rma.project.rma.entity.InvoicePaymentStatus;
import rma.project.rma.entity.InvoiceStatus;
import rma.project.rma.entity.Member;
import rma.project.rma.entity.MemberType;
import rma.project.rma.entity.MineralSaleType;
import rma.project.rma.entity.MineralTransaction;
import rma.project.rma.entity.TransactionStatus;
import rma.project.rma.entity.User;
import rma.project.rma.entity.UserRole;
import rma.project.rma.notification.InvoiceNotificationService;
import rma.project.rma.repository.InvoicePaymentRepository;
import rma.project.rma.repository.InvoiceRepository;
import rma.project.rma.repository.MemberRepository;
import rma.project.rma.repository.MineralTransactionRepository;
import rma.project.rma.repository.UserRepository;
import rma.project.rma.security.UserPrincipal;

@Service
@RequiredArgsConstructor
public class InvoiceService {

	private static final int PAYMENT_TERMS_DAYS = 30;
	private static final List<TransactionStatus> INVOICE_STATUSES =
			List.of(TransactionStatus.COMPLETED, TransactionStatus.PENDING);

	private final MineralTransactionRepository mineralTransactionRepository;
	private final MemberRepository memberRepository;
	private final InvoiceRepository invoiceRepository;
	private final InvoicePaymentRepository invoicePaymentRepository;
	private final UserRepository userRepository;
	private final InvoiceNotificationService invoiceNotificationService;

	@Transactional(readOnly = true)
	public InvoiceMonthlySummaryResponse monthlySummary(String month) {
		List<MineralTransaction> transactions = transactionsForMonth(month);
		Map<Long, TraderAccumulator> byTrader = new LinkedHashMap<>();

		for (MineralTransaction tx : transactions) {
			Member buyer = tx.getBatch().getBuyer();
			if (buyer == null) {
				continue;
			}
			TraderAccumulator acc =
					byTrader.computeIfAbsent(buyer.getId(), id -> new TraderAccumulator(buyer));
			acc.add(tx);
		}

		Map<Long, Invoice> issuedByTrader = issuedInvoicesForMonth(month);

		List<InvoiceTraderSummaryResponse> traders = byTrader.values().stream()
				.sorted(Comparator.comparing((TraderAccumulator a) -> a.trader.getCompanyName(), String.CASE_INSENSITIVE_ORDER))
				.map(acc -> acc.toSummary(issuedByTrader.get(acc.trader.getId())))
				.toList();
		return new InvoiceMonthlySummaryResponse(traders);
	}

	@Transactional(readOnly = true)
	public List<InvoiceRecordResponse> listInvoices(String month, InvoiceStatus status) {
		List<Invoice> invoices = StringUtils.hasText(month)
				? invoiceRepository.findByBillingMonthWithTrader(month.trim())
				: invoiceRepository.findAllWithTrader();
		return invoices.stream()
				.filter(inv -> status == null || inv.getStatus() == status)
				.map(inv -> {
					refreshStatus(inv);
					return InvoiceRecordResponse.summary(inv);
				})
				.toList();
	}

	@Transactional(readOnly = true)
	public InvoiceRecordResponse getInvoice(Long id) {
		Invoice invoice = requireInvoiceWithDetails(id);
		refreshStatus(invoice);
		return InvoiceRecordResponse.from(invoice);
	}

	@Transactional(readOnly = true)
	public InvoiceReceivablesSummaryResponse receivablesSummary(String month) {
		List<Invoice> invoices = StringUtils.hasText(month)
				? invoiceRepository.findByBillingMonthWithTrader(month.trim())
				: invoiceRepository.findAllWithTrader();

		int issued = 0;
		int paid = 0;
		int overdue = 0;
		int partial = 0;
		BigDecimal outstanding = BigDecimal.ZERO;
		BigDecimal collected = BigDecimal.ZERO;
		BigDecimal totalDue = BigDecimal.ZERO;

		for (Invoice invoice : invoices) {
			if (invoice.getStatus() == InvoiceStatus.CANCELLED) {
				continue;
			}
			refreshStatus(invoice);
			issued += 1;
			totalDue = totalDue.add(invoice.getAmountDue());
			collected = collected.add(invoice.getAmountPaid());
			BigDecimal balance = invoice.getAmountDue().subtract(invoice.getAmountPaid()).max(BigDecimal.ZERO);
			outstanding = outstanding.add(balance);
			switch (invoice.getStatus()) {
				case PAID -> paid += 1;
				case OVERDUE -> overdue += 1;
				case PARTIALLY_PAID -> partial += 1;
				default -> { /* no-op */ }
			}
		}

		return new InvoiceReceivablesSummaryResponse(
				issued, paid, overdue, partial, outstanding, collected, totalDue);
	}

	@Transactional
	public InvoiceRecordResponse issueInvoice(Long traderId, String month, UserPrincipal principal) {
		assertFinanceAccess(principal);
		Member trader = memberRepository
				.findById(traderId)
				.orElseThrow(() -> new IllegalArgumentException("Trader not found"));
		if (!trader.isMineralTrader()) {
			throw new IllegalArgumentException("Member is not a mineral trader");
		}
		String billingMonth = parseMonth(month).label();
		if (invoiceRepository.findByTraderIdAndBillingMonth(traderId, billingMonth).isPresent()) {
			throw new IllegalArgumentException("Invoice already issued for this trader and month");
		}

		MonthRange range = parseMonth(month);
		List<MineralTransaction> transactions = mineralTransactionRepository.findInvoiceTransactionsForTraderAndMonth(
				traderId, range.from(), range.to(), INVOICE_STATUSES, MineralSaleType.PRIMARY);
		if (transactions.isEmpty()) {
			throw new IllegalArgumentException("No billable transactions found for this trader and month");
		}

		User issuer = userRepository
				.findById(principal.id())
				.orElseThrow(() -> new IllegalArgumentException("Issuer not found"));

		BigDecimal grandTotal = BigDecimal.ZERO;
		Invoice invoice = new Invoice();
		invoice.setTrader(trader);
		invoice.setBillingMonth(billingMonth);
		invoice.setInvoiceReference(buildInvoiceReference(billingMonth, traderId));
		invoice.setStatus(InvoiceStatus.ISSUED);
		invoice.setCurrency(CurrencyCode.RWF);
		invoice.setIssuedAt(Instant.now());
		invoice.setIssuedBy(issuer);
		invoice.setDueDate(LocalDate.now().plusDays(PAYMENT_TERMS_DAYS));
		invoice.setTransactionCount(transactions.size());

		int lineOrder = 0;
		for (MineralTransaction tx : transactions) {
			grandTotal = grandTotal.add(tx.getTotalAmount());
			InvoiceLineItem line = new InvoiceLineItem();
			line.setInvoice(invoice);
			line.setTransactionId(tx.getId());
			line.setTransactionDate(tx.getTransactionDate());
			line.setMiningCompany(tx.getSeller().getCompanyName());
			line.setMineralName(tx.getMineral().getName());
			line.setQuantityKg(tx.getQuantity());
			line.setUnitPriceRwf(tx.getUnitPrice());
			line.setTotalAmountRwf(tx.getTotalAmount());
			line.setTransactionStatus(tx.getStatus());
			line.setLineOrder(lineOrder++);
			invoice.getLineItems().add(line);
		}
		invoice.setAmountDue(grandTotal);
		invoice.setAmountPaid(BigDecimal.ZERO);

		Invoice saved = invoiceRepository.save(invoice);
		invoiceNotificationService.notifyInvoiceIssued(saved);
		return InvoiceRecordResponse.from(saved);
	}

	@Transactional(readOnly = true)
	public List<InvoiceRecordResponse> listMyInvoices(UserPrincipal principal) {
		Member trader = resolveTraderMember(principal);
		return invoiceRepository.findByTraderIdOrderByIssuedAtDesc(trader.getId()).stream()
				.filter(inv -> inv.getStatus() != InvoiceStatus.CANCELLED)
				.map(inv -> {
					refreshStatus(inv);
					return InvoiceRecordResponse.summary(inv);
				})
				.toList();
	}

	@Transactional(readOnly = true)
	public InvoiceRecordResponse getMyInvoice(Long id, UserPrincipal principal) {
		Invoice invoice = loadInvoiceForTrader(id, principal);
		refreshStatus(invoice);
		return InvoiceRecordResponse.from(invoice);
	}

	@Transactional(readOnly = true)
	public List<PendingInvoicePaymentResponse> listPendingTraderPayments() {
		return invoicePaymentRepository.findByStatusWithDetails(InvoicePaymentStatus.PENDING_VERIFICATION).stream()
				.map(PendingInvoicePaymentResponse::from)
				.toList();
	}

	@Transactional
	public InvoicePaymentResponse confirmTraderPayment(Long paymentId, UserPrincipal principal) {
		assertFinanceAccess(principal);
		InvoicePayment payment = invoicePaymentRepository
				.findByIdWithDetails(paymentId)
				.orElseThrow(() -> new IllegalArgumentException("Payment not found"));
		if (payment.getStatus() != InvoicePaymentStatus.PENDING_VERIFICATION) {
			throw new IllegalArgumentException("Payment is not awaiting verification");
		}

		Invoice invoice = payment.getInvoice();
		if (invoice.getStatus() == InvoiceStatus.CANCELLED) {
			throw new IllegalArgumentException("Cancelled invoices cannot receive payments");
		}
		if (invoice.getStatus() == InvoiceStatus.PAID) {
			throw new IllegalArgumentException("Invoice is already fully paid");
		}

		BigDecimal balance = invoice.getAmountDue().subtract(invoice.getAmountPaid());
		if (payment.getAmount().compareTo(balance) > 0) {
			throw new IllegalArgumentException("Confirmed amount exceeds outstanding balance");
		}

		User verifier = userRepository
				.findById(principal.id())
				.orElseThrow(() -> new IllegalArgumentException("User not found"));

		payment.setStatus(InvoicePaymentStatus.CONFIRMED);
		payment.setVerifiedBy(verifier);
		payment.setVerifiedAt(Instant.now());
		payment.setRejectionReason(null);
		invoice.setAmountPaid(invoice.getAmountPaid().add(payment.getAmount()));
		refreshStatus(invoice);

		return InvoicePaymentResponse.from(payment);
	}

	@Transactional
	public InvoicePaymentResponse rejectTraderPayment(
			Long paymentId, RejectInvoicePaymentRequest request, UserPrincipal principal) {
		assertFinanceAccess(principal);
		InvoicePayment payment = invoicePaymentRepository
				.findByIdWithDetails(paymentId)
				.orElseThrow(() -> new IllegalArgumentException("Payment not found"));
		if (payment.getStatus() != InvoicePaymentStatus.PENDING_VERIFICATION) {
			throw new IllegalArgumentException("Payment is not awaiting verification");
		}

		User verifier = userRepository
				.findById(principal.id())
				.orElseThrow(() -> new IllegalArgumentException("User not found"));

		payment.setStatus(InvoicePaymentStatus.REJECTED);
		payment.setVerifiedBy(verifier);
		payment.setVerifiedAt(Instant.now());
		payment.setRejectionReason(trimToNull(request != null ? request.rejectionReason() : null));

		return InvoicePaymentResponse.from(payment);
	}

	@Transactional
	public InvoiceRecordResponse recordPayment(Long id, RecordInvoicePaymentRequest request, UserPrincipal principal) {
		assertFinanceAccess(principal);
		Invoice invoice = requireInvoiceWithDetails(id);
		return applyConfirmedPayment(invoice, request, principal, true);
	}

	@Transactional
	public InvoiceRecordResponse submitTraderPayment(Long id, RecordInvoicePaymentRequest request, UserPrincipal principal) {
		assertTraderAccess(principal);
		Invoice invoice = loadInvoiceForTrader(id, principal);
		validatePaymentSubmission(invoice, request.amount());

		User submitter = userRepository
				.findById(principal.id())
				.orElseThrow(() -> new IllegalArgumentException("User not found"));

		InvoicePayment payment = buildPayment(invoice, request, submitter);
		payment.setStatus(InvoicePaymentStatus.PENDING_VERIFICATION);
		invoice.getPayments().add(payment);

		return InvoiceRecordResponse.from(invoice);
	}

	private InvoiceRecordResponse applyConfirmedPayment(
			Invoice invoice, RecordInvoicePaymentRequest request, UserPrincipal principal, boolean financeDirect) {
		validatePaymentSubmission(invoice, request.amount());

		User recorder = userRepository
				.findById(principal.id())
				.orElseThrow(() -> new IllegalArgumentException("User not found"));

		InvoicePayment payment = buildPayment(invoice, request, recorder);
		payment.setStatus(InvoicePaymentStatus.CONFIRMED);
		if (financeDirect) {
			payment.setVerifiedBy(recorder);
			payment.setVerifiedAt(Instant.now());
		}
		invoice.getPayments().add(payment);
		invoice.setAmountPaid(invoice.getAmountPaid().add(request.amount()));
		refreshStatus(invoice);

		return InvoiceRecordResponse.from(invoice);
	}

	private void validatePaymentSubmission(Invoice invoice, BigDecimal amount) {
		if (invoice.getStatus() == InvoiceStatus.CANCELLED) {
			throw new IllegalArgumentException("Cancelled invoices cannot receive payments");
		}
		if (invoice.getStatus() == InvoiceStatus.PAID) {
			throw new IllegalArgumentException("Invoice is already fully paid");
		}
		BigDecimal balance = availablePaymentBalance(invoice);
		if (amount.compareTo(balance) > 0) {
			throw new IllegalArgumentException("Payment exceeds outstanding balance");
		}
	}

	private BigDecimal availablePaymentBalance(Invoice invoice) {
		BigDecimal pending = sumPendingPayments(invoice);
		return invoice.getAmountDue().subtract(invoice.getAmountPaid()).subtract(pending).max(BigDecimal.ZERO);
	}

	private BigDecimal sumPendingPayments(Invoice invoice) {
		if (invoice.getPayments() == null || invoice.getPayments().isEmpty()) {
			return BigDecimal.ZERO;
		}
		return invoice.getPayments().stream()
				.filter(p -> p.getStatus() == InvoicePaymentStatus.PENDING_VERIFICATION)
				.map(InvoicePayment::getAmount)
				.reduce(BigDecimal.ZERO, BigDecimal::add);
	}

	private InvoicePayment buildPayment(Invoice invoice, RecordInvoicePaymentRequest request, User recorder) {
		InvoicePayment payment = new InvoicePayment();
		payment.setInvoice(invoice);
		payment.setAmount(request.amount());
		payment.setPaymentDate(request.paymentDate() != null ? request.paymentDate() : LocalDate.now());
		payment.setPaymentMethod(trimToNull(request.paymentMethod()));
		payment.setReferenceNumber(trimToNull(request.referenceNumber()));
		payment.setNotes(trimToNull(request.notes()));
		payment.setRecordedBy(recorder);
		return payment;
	}

	@Transactional
	public InvoiceRecordResponse cancelInvoice(Long id, UserPrincipal principal) {
		assertFinanceAccess(principal);
		Invoice invoice = requireInvoiceWithDetails(id);
		if (invoice.getStatus() == InvoiceStatus.PAID) {
			throw new IllegalArgumentException("Paid invoices cannot be cancelled");
		}
		if (invoice.getAmountPaid().compareTo(BigDecimal.ZERO) > 0) {
			throw new IllegalArgumentException("Invoices with payments cannot be cancelled");
		}
		if (sumPendingPayments(invoice).compareTo(BigDecimal.ZERO) > 0) {
			throw new IllegalArgumentException("Invoices with pending trader payments cannot be cancelled");
		}
		invoice.setStatus(InvoiceStatus.CANCELLED);
		return InvoiceRecordResponse.from(invoice);
	}

	@Transactional(readOnly = true)
	public TraderInvoiceResponse traderInvoice(Long traderId, String month) {
		String billingMonth = parseMonth(month).label();
		return invoiceRepository
				.findByTraderIdAndBillingMonth(traderId, billingMonth)
				.map(inv -> {
					refreshStatus(inv);
					return toTraderInvoiceResponse(inv);
				})
				.orElseGet(() -> buildPreviewTraderInvoice(traderId, billingMonth));
	}

	private TraderInvoiceResponse buildPreviewTraderInvoice(Long traderId, String billingMonth) {
		Member trader = memberRepository
				.findById(traderId)
				.orElseThrow(() -> new IllegalArgumentException("Trader not found"));
		if (!trader.isMineralTrader()) {
			throw new IllegalArgumentException("Member is not a mineral trader");
		}

		MonthRange range = parseMonth(billingMonth);
		List<MineralTransaction> transactions = mineralTransactionRepository.findInvoiceTransactionsForTraderAndMonth(
				traderId, range.from(), range.to(), INVOICE_STATUSES, MineralSaleType.PRIMARY);

		BigDecimal grandTotal = BigDecimal.ZERO;
		List<TraderInvoiceLineItemResponse> lineItems = new ArrayList<>();
		for (MineralTransaction tx : transactions) {
			grandTotal = grandTotal.add(tx.getTotalAmount());
			lineItems.add(new TraderInvoiceLineItemResponse(
					tx.getId(),
					tx.getTransactionDate(),
					tx.getSeller().getCompanyName(),
					tx.getMineral().getName(),
					tx.getQuantity(),
					tx.getUnitPrice(),
					tx.getTotalAmount(),
					tx.getStatus()));
		}

		return new TraderInvoiceResponse(
				null,
				null,
				BigDecimal.ZERO,
				grandTotal,
				trader.getId(),
				trader.getCompanyName(),
				trader.getTinNumber(),
				trader.getPhone(),
				trader.getEmail(),
				billingMonth,
				buildInvoiceReference(billingMonth, trader.getId()),
				Instant.now(),
				"Rwanda Mining Association",
				"Rwanda Mining Association",
				"4075200001114",
				"Equity Bank",
				PAYMENT_TERMS_DAYS,
				"Joseph NIYONGABO",
				"E.S",
				"Kicukiro, KN3, Silverback Mall, 2nd Floor",
				"+250 788 317 373 / +250 788 356 804",
				"info@rma.org.rw",
				"www.rma.org.rw",
				grandTotal,
				null,
				lineItems);
	}

	private TraderInvoiceResponse toTraderInvoiceResponse(Invoice invoice) {
		BigDecimal balance = invoice.getAmountDue().subtract(invoice.getAmountPaid()).max(BigDecimal.ZERO);
		List<TraderInvoiceLineItemResponse> lineItems = invoice.getLineItems() == null
				? List.of()
				: invoice.getLineItems().stream().map(TraderInvoiceLineItemResponse::fromEntity).toList();
		Member trader = invoice.getTrader();
		return new TraderInvoiceResponse(
				invoice.getId(),
				invoice.getStatus(),
				invoice.getAmountPaid(),
				balance,
				trader.getId(),
				trader.getCompanyName(),
				trader.getTinNumber(),
				trader.getPhone(),
				trader.getEmail(),
				invoice.getBillingMonth(),
				invoice.getInvoiceReference(),
				invoice.getIssuedAt(),
				"Rwanda Mining Association",
				"Rwanda Mining Association",
				"4075200001114",
				"Equity Bank",
				PAYMENT_TERMS_DAYS,
				"Joseph NIYONGABO",
				"E.S",
				"Kicukiro, KN3, Silverback Mall, 2nd Floor",
				"+250 788 317 373 / +250 788 356 804",
				"info@rma.org.rw",
				"www.rma.org.rw",
				invoice.getAmountDue(),
				null,
				lineItems);
	}

	private Map<Long, Invoice> issuedInvoicesForMonth(String month) {
		Map<Long, Invoice> map = new LinkedHashMap<>();
		for (Invoice invoice : invoiceRepository.findByBillingMonthWithTrader(month)) {
			refreshStatus(invoice);
			map.put(invoice.getTrader().getId(), invoice);
		}
		return map;
	}

	private void refreshStatus(Invoice invoice) {
		if (invoice.getStatus() == InvoiceStatus.CANCELLED) {
			return;
		}
		BigDecimal balance = invoice.getAmountDue().subtract(invoice.getAmountPaid());
		if (balance.compareTo(BigDecimal.ZERO) <= 0) {
			invoice.setStatus(InvoiceStatus.PAID);
			if (invoice.getPaidAt() == null) {
				invoice.setPaidAt(Instant.now());
			}
			return;
		}
		if (invoice.getAmountPaid().compareTo(BigDecimal.ZERO) > 0) {
			invoice.setStatus(InvoiceStatus.PARTIALLY_PAID);
			invoice.setPaidAt(null);
			return;
		}
		if (invoice.getDueDate() != null && LocalDate.now().isAfter(invoice.getDueDate())) {
			invoice.setStatus(InvoiceStatus.OVERDUE);
		} else {
			invoice.setStatus(InvoiceStatus.ISSUED);
		}
		invoice.setPaidAt(null);
	}

	private void assertFinanceAccess(UserPrincipal principal) {
		if (principal.role() != UserRole.ADMIN && principal.role() != UserRole.FINANCE) {
			throw new AccessDeniedException("Only finance can manage invoices");
		}
	}

	private void assertTraderAccess(UserPrincipal principal) {
		if (principal.role() != UserRole.MTRADER) {
			throw new AccessDeniedException("Only mineral traders can access this resource");
		}
	}

	private Member resolveTraderMember(UserPrincipal principal) {
		assertTraderAccess(principal);
		User user = userRepository
				.findById(principal.id())
				.orElseThrow(() -> new IllegalArgumentException("User not found"));
		if (!StringUtils.hasText(user.getEmail())) {
			throw new IllegalArgumentException("Your account has no email. Contact RMA support.");
		}
		return memberRepository
				.findByEmailIgnoreCaseAndRole(user.getEmail().trim(), MemberType.MINERAL_TRADER)
				.orElseThrow(() -> new IllegalArgumentException(
						"No mineral trader member is linked to your account email. Contact RMA support."));
	}

	private Invoice requireInvoiceWithDetails(Long id) {
		Invoice invoice = invoiceRepository
				.findByIdWithLineItems(id)
				.orElseThrow(() -> new IllegalArgumentException("Invoice not found"));
		invoiceRepository.findByIdWithPayments(id);
		return invoice;
	}

	private Invoice loadInvoiceForTrader(Long id, UserPrincipal principal) {
		Member trader = resolveTraderMember(principal);
		Invoice invoice = requireInvoiceWithDetails(id);
		if (!invoice.getTrader().getId().equals(trader.getId())) {
			throw new AccessDeniedException("You can only access your own invoices");
		}
		return invoice;
	}

	private List<MineralTransaction> transactionsForMonth(String month) {
		MonthRange range = parseMonth(month);
		return mineralTransactionRepository.findInvoiceTransactionsForMonth(
				range.from(), range.to(), INVOICE_STATUSES, MineralSaleType.PRIMARY);
	}

	private static String buildInvoiceReference(String month, Long traderId) {
		String[] parts = month.split("-");
		String year = parts.length > 0 ? parts[0] : "0000";
		String mon = parts.length > 1 ? parts[1] : "00";
		return "INV/RMA/" + year + "/" + mon + "/" + String.format("%03d", traderId % 1000);
	}

	private static MonthRange parseMonth(String month) {
		if (month == null || month.isBlank()) {
			throw new IllegalArgumentException("Month is required (YYYY-MM)");
		}
		try {
			YearMonth ym = YearMonth.parse(month.trim());
			return new MonthRange(ym.atDay(1), ym.atEndOfMonth(), ym.toString());
		} catch (DateTimeParseException ex) {
			throw new IllegalArgumentException("Invalid month format. Use YYYY-MM.");
		}
	}

	private static String trimToNull(String value) {
		if (!StringUtils.hasText(value)) {
			return null;
		}
		return value.trim();
	}

	private record MonthRange(LocalDate from, LocalDate to, String label) {}

	private static final class TraderAccumulator {
		private final Member trader;
		private int transactionCount;
		private BigDecimal totalAmount = BigDecimal.ZERO;
		private BigDecimal totalQuantity = BigDecimal.ZERO;
		private final Set<String> mineralTypes = new LinkedHashSet<>();

		private TraderAccumulator(Member trader) {
			this.trader = trader;
		}

		private void add(MineralTransaction tx) {
			transactionCount += 1;
			totalAmount = totalAmount.add(tx.getTotalAmount());
			totalQuantity = totalQuantity.add(tx.getQuantity());
			if (tx.getMineral() != null && tx.getMineral().getName() != null) {
				mineralTypes.add(tx.getMineral().getName());
			}
		}

		private InvoiceTraderSummaryResponse toSummary(Invoice issued) {
			if (issued == null) {
				return new InvoiceTraderSummaryResponse(
						trader.getId(),
						trader.getCompanyName(),
						trader.getTinNumber(),
						trader.getRepresentativeName(),
						transactionCount,
						totalAmount,
						totalQuantity,
						List.copyOf(mineralTypes),
						null,
						null,
						null,
						null,
						null,
						null,
						null);
			}
			BigDecimal balance = issued.getAmountDue().subtract(issued.getAmountPaid()).max(BigDecimal.ZERO);
			return new InvoiceTraderSummaryResponse(
					trader.getId(),
					trader.getCompanyName(),
					trader.getTinNumber(),
					trader.getRepresentativeName(),
					transactionCount,
					totalAmount,
					totalQuantity,
					List.copyOf(mineralTypes),
					issued.getId(),
					issued.getInvoiceReference(),
					issued.getStatus(),
					issued.getAmountDue(),
					issued.getAmountPaid(),
					balance,
					issued.getDueDate());
		}
	}
}
