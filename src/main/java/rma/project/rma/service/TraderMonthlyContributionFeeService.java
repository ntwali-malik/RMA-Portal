package rma.project.rma.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import rma.project.rma.dto.RecordTraderMonthlyContributionRequest;
import rma.project.rma.dto.TraderMonthlyContributionFeeResponse;
import rma.project.rma.dto.TraderMonthlyContributionSummaryResponse;
import rma.project.rma.entity.CurrencyCode;
import rma.project.rma.entity.Member;
import rma.project.rma.entity.MemberStatus;
import rma.project.rma.entity.TraderMonthlyContributionFee;
import rma.project.rma.entity.TraderMonthlyContributionStatus;
import rma.project.rma.entity.User;
import rma.project.rma.entity.UserRole;
import rma.project.rma.repository.MemberRepository;
import rma.project.rma.repository.TraderMonthlyContributionFeeRepository;
import rma.project.rma.repository.UserRepository;
import rma.project.rma.security.UserPrincipal;

@Service
@RequiredArgsConstructor
public class TraderMonthlyContributionFeeService {

	public static final BigDecimal MONTHLY_FEE_AMOUNT = new BigDecimal("100000.00");

	private final TraderMonthlyContributionFeeRepository feeRepository;
	private final MemberRepository memberRepository;
	private final UserRepository userRepository;

	@Transactional(readOnly = true)
	public List<TraderMonthlyContributionFeeResponse> listForMonth(String month) {
		String billingMonth = parseMonth(month);
		Map<Long, TraderMonthlyContributionFee> byTrader = feeRepository
				.findByBillingMonthWithDetails(billingMonth)
				.stream()
				.collect(Collectors.toMap(f -> f.getTrader().getId(), Function.identity(), (a, b) -> a));

		return activeMineralTraders().stream()
				.map(trader -> {
					TraderMonthlyContributionFee existing = byTrader.get(trader.getId());
					if (existing != null) {
						return TraderMonthlyContributionFeeResponse.from(existing);
					}
					return TraderMonthlyContributionFeeResponse.unpaidPlaceholder(
							trader.getId(),
							trader.getCompanyName(),
							trader.getTinNumber(),
							trader.getTraderLicenseNumber(),
							trader.getDistrict(),
							billingMonth,
							MONTHLY_FEE_AMOUNT);
				})
				.sorted(Comparator.comparing(
						r -> r.traderName() != null ? r.traderName().toLowerCase() : "",
						String::compareTo))
				.toList();
	}

	@Transactional(readOnly = true)
	public TraderMonthlyContributionSummaryResponse summary(String month) {
		List<TraderMonthlyContributionFeeResponse> rows = listForMonth(month);
		int paid = 0;
		int unpaid = 0;
		int partial = 0;
		BigDecimal totalDue = BigDecimal.ZERO;
		BigDecimal totalPaid = BigDecimal.ZERO;
		for (TraderMonthlyContributionFeeResponse row : rows) {
			totalDue = totalDue.add(nullSafe(row.amountDue()));
			totalPaid = totalPaid.add(nullSafe(row.amountPaid()));
			if (row.status() == TraderMonthlyContributionStatus.PAID) {
				paid += 1;
			} else if (row.status() == TraderMonthlyContributionStatus.PARTIALLY_PAID) {
				partial += 1;
			} else {
				unpaid += 1;
			}
		}
		BigDecimal outstanding = totalDue.subtract(totalPaid);
		if (outstanding.signum() < 0) {
			outstanding = BigDecimal.ZERO;
		}
		return new TraderMonthlyContributionSummaryResponse(
				parseMonth(month),
				MONTHLY_FEE_AMOUNT,
				rows.size(),
				paid,
				unpaid,
				partial,
				totalDue,
				totalPaid,
				outstanding);
	}

	@Transactional
	public TraderMonthlyContributionFeeResponse recordPayment(
			Long traderId, String month, RecordTraderMonthlyContributionRequest request, UserPrincipal principal) {
		assertFinanceAccess(principal);
		String billingMonth = parseMonth(month);
		Member trader = requireActiveMineralTrader(traderId);
		User recorder = userRepository
				.findById(principal.id())
				.orElseThrow(() -> new IllegalArgumentException("User not found"));

		BigDecimal amount = request != null && request.amount() != null
				? request.amount().setScale(2, RoundingMode.HALF_UP)
				: MONTHLY_FEE_AMOUNT;
		if (amount.signum() <= 0) {
			throw new IllegalArgumentException("Payment amount must be greater than zero");
		}
		if (amount.compareTo(MONTHLY_FEE_AMOUNT) > 0) {
			throw new IllegalArgumentException("Payment cannot exceed the monthly contribution fee of 100,000 RWF");
		}

		TraderMonthlyContributionFee fee = feeRepository
				.findByTraderIdAndBillingMonth(trader.getId(), billingMonth)
				.orElseGet(() -> {
					TraderMonthlyContributionFee created = new TraderMonthlyContributionFee();
					created.setTrader(trader);
					created.setBillingMonth(billingMonth);
					created.setAmountDue(MONTHLY_FEE_AMOUNT);
					created.setAmountPaid(BigDecimal.ZERO);
					created.setCurrency(CurrencyCode.RWF);
					created.setStatus(TraderMonthlyContributionStatus.UNPAID);
					return created;
				});

		BigDecimal alreadyPaid = nullSafe(fee.getAmountPaid());
		BigDecimal due = fee.getAmountDue() != null ? fee.getAmountDue() : MONTHLY_FEE_AMOUNT;
		BigDecimal remaining = due.subtract(alreadyPaid);
		if (remaining.signum() <= 0) {
			throw new IllegalArgumentException("This trader has already paid the contribution fee for " + billingMonth);
		}
		if (amount.compareTo(remaining) > 0) {
			throw new IllegalArgumentException(
					"Payment exceeds outstanding balance of " + remaining.toPlainString() + " RWF");
		}

		BigDecimal newPaid = alreadyPaid.add(amount).setScale(2, RoundingMode.HALF_UP);
		fee.setAmountDue(due);
		fee.setAmountPaid(newPaid);
		fee.setPaymentDate(request != null && request.paymentDate() != null ? request.paymentDate() : LocalDate.now());
		fee.setPaymentMethod(trimToNull(request != null ? request.paymentMethod() : null));
		fee.setReferenceNumber(trimToNull(request != null ? request.referenceNumber() : null));
		fee.setNotes(trimToNull(request != null ? request.notes() : null));
		fee.setRecordedBy(recorder);
		refreshStatus(fee);
		TraderMonthlyContributionFee saved = feeRepository.save(fee);
		return TraderMonthlyContributionFeeResponse.from(
				feeRepository.findByIdWithDetails(saved.getId()).orElse(saved));
	}

	@Transactional
	public TraderMonthlyContributionFeeResponse clearPayment(Long feeId, UserPrincipal principal) {
		assertFinanceAccess(principal);
		TraderMonthlyContributionFee fee = feeRepository
				.findByIdWithDetails(feeId)
				.orElseThrow(() -> new IllegalArgumentException("Contribution fee record not found"));
		fee.setAmountPaid(BigDecimal.ZERO);
		fee.setPaymentDate(null);
		fee.setPaymentMethod(null);
		fee.setReferenceNumber(null);
		fee.setNotes(null);
		fee.setPaidAt(null);
		fee.setRecordedBy(null);
		fee.setStatus(TraderMonthlyContributionStatus.UNPAID);
		TraderMonthlyContributionFee saved = feeRepository.save(fee);
		return TraderMonthlyContributionFeeResponse.from(
				feeRepository.findByIdWithDetails(saved.getId()).orElse(saved));
	}

	private void refreshStatus(TraderMonthlyContributionFee fee) {
		BigDecimal due = nullSafe(fee.getAmountDue());
		BigDecimal paid = nullSafe(fee.getAmountPaid());
		if (paid.compareTo(due) >= 0 && due.signum() > 0) {
			fee.setAmountPaid(due);
			fee.setStatus(TraderMonthlyContributionStatus.PAID);
			fee.setPaidAt(Instant.now());
		} else if (paid.signum() > 0) {
			fee.setStatus(TraderMonthlyContributionStatus.PARTIALLY_PAID);
			fee.setPaidAt(null);
		} else {
			fee.setStatus(TraderMonthlyContributionStatus.UNPAID);
			fee.setPaidAt(null);
		}
	}

	private List<Member> activeMineralTraders() {
		return memberRepository.findAll().stream()
				.filter(Member::isMineralTrader)
				.filter(m -> m.getStatus() == MemberStatus.ACTIVE)
				.sorted(Comparator.comparing(
						m -> m.getCompanyName() != null ? m.getCompanyName().toLowerCase() : "",
						String::compareTo))
				.toList();
	}

	private Member requireActiveMineralTrader(Long traderId) {
		Member trader = memberRepository
				.findById(traderId)
				.orElseThrow(() -> new IllegalArgumentException("Trader not found"));
		if (!trader.isMineralTrader()) {
			throw new IllegalArgumentException("Selected member is not a mineral trader");
		}
		if (trader.getStatus() != MemberStatus.ACTIVE) {
			throw new IllegalArgumentException("Only active mineral traders can be recorded for contribution fees");
		}
		return trader;
	}

	private void assertFinanceAccess(UserPrincipal principal) {
		if (principal == null
				|| (principal.role() != UserRole.ADMIN && principal.role() != UserRole.FINANCE)) {
			throw new AccessDeniedException("Only finance can manage trader monthly contribution fees");
		}
	}

	private static String parseMonth(String month) {
		if (month == null || month.isBlank()) {
			throw new IllegalArgumentException("Month is required (YYYY-MM)");
		}
		try {
			return YearMonth.parse(month.trim()).toString();
		} catch (DateTimeException ex) {
			throw new IllegalArgumentException("Invalid month format. Use YYYY-MM.");
		}
	}

	private static BigDecimal nullSafe(BigDecimal value) {
		return value != null ? value : BigDecimal.ZERO;
	}

	private static String trimToNull(String value) {
		if (!StringUtils.hasText(value)) {
			return null;
		}
		return value.trim();
	}
}
