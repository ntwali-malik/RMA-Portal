package rma.project.rma.service;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import rma.project.rma.dto.ExpenseItemRequest;
import rma.project.rma.dto.ExpenseResponse;
import rma.project.rma.dto.PettyCashDisburseRequest;
import rma.project.rma.dto.PettyCashFundRequest;
import rma.project.rma.dto.PettyCashLedgerEntryResponse;
import rma.project.rma.dto.PettyCashLedgerEntryUpdateRequest;
import rma.project.rma.dto.PettyCashSpendingRequest;
import rma.project.rma.dto.PettyCashWalletResponse;
import rma.project.rma.entity.CurrencyCode;
import rma.project.rma.entity.Expense;
import rma.project.rma.entity.ExpenseStatus;
import rma.project.rma.entity.PettyCashEntryType;
import rma.project.rma.entity.PettyCashLedgerEntry;
import rma.project.rma.entity.PettyCashSpendingItem;
import rma.project.rma.entity.PettyCashWallet;
import rma.project.rma.entity.User;
import rma.project.rma.entity.UserRole;
import rma.project.rma.repository.ExpenseRepository;
import rma.project.rma.repository.PettyCashLedgerEntryRepository;
import rma.project.rma.repository.PettyCashWalletRepository;
import rma.project.rma.repository.UserRepository;
import rma.project.rma.security.UserPrincipal;

@Service
@RequiredArgsConstructor
public class PettyCashService {

	private static final String DEFAULT_WALLET_NAME = "Office petty cash";
	private static final int MAX_SPENDING_ITEMS = 100;

	private final PettyCashWalletRepository walletRepository;
	private final PettyCashLedgerEntryRepository ledgerEntryRepository;
	private final ExpenseRepository expenseRepository;
	private final UserRepository userRepository;

	// Not read-only: the first call creates the default wallet, which PostgreSQL refuses inside a read-only transaction.
	@Transactional
	public PettyCashWalletResponse getWallet() {
		return PettyCashWalletResponse.from(ensureDefaultWalletEntity());
	}

	@Transactional
	public List<PettyCashLedgerEntryResponse> listLedger() {
		PettyCashWallet wallet = ensureDefaultWalletEntity();
		return ledgerEntryRepository.findByWalletIdOrderByCreatedAtDesc(wallet.getId()).stream()
				.map(PettyCashLedgerEntryResponse::from)
				.toList();
	}

	@Transactional(readOnly = true)
	public List<ExpenseResponse> listAwaitingDisbursement() {
		return expenseRepository.findAwaitingDisbursementWithItems().stream()
				.map(ExpenseResponse::from)
				.toList();
	}

	@Transactional
	public PettyCashLedgerEntryResponse fund(PettyCashFundRequest request, UserPrincipal current) {
		assertFinanceAccess(current);
		User actor = resolveUser(current.id());
		PettyCashWallet wallet = lockDefaultWallet();
		BigDecimal amount = request.amount();
		BigDecimal newBalance = wallet.getBalance().add(amount);
		wallet.setBalance(newBalance);

		PettyCashLedgerEntry entry = new PettyCashLedgerEntry();
		entry.setWallet(wallet);
		entry.setEntryType(PettyCashEntryType.FUNDING);
		entry.setAmount(amount);
		entry.setBalanceAfter(newBalance);
		entry.setDescription(StringUtils.hasText(request.notes()) ? request.notes().trim() : "Petty cash top-up");
		entry.setCreatedBy(actor);
		return PettyCashLedgerEntryResponse.from(ledgerEntryRepository.save(entry));
	}

	@Transactional
	public ExpenseResponse disburse(Long expenseId, PettyCashDisburseRequest request, UserPrincipal current) {
		assertFinanceAccess(current);
		User actor = resolveUser(current.id());
		Expense expense = expenseRepository
				.findByIdWithItems(expenseId)
				.orElseThrow(() -> new IllegalArgumentException("Expense request not found"));
		if (expense.getStatus() != ExpenseStatus.APPROVED) {
			throw new IllegalArgumentException("Only fully approved expense requests can be paid from petty cash");
		}
		if (expense.isPaid()) {
			throw new IllegalArgumentException("This expense request has already been paid");
		}

		PettyCashWallet wallet = lockDefaultWallet();
		BigDecimal amount = expense.getAmount();
		BigDecimal mtnCharges = normalizeMtnCharges(request != null ? request.mtnCharges() : null);
		BigDecimal totalDeduction = amount.add(mtnCharges);
		if (wallet.getBalance().compareTo(totalDeduction) < 0) {
			throw new IllegalArgumentException(
					"Insufficient petty cash balance. Available: "
							+ wallet.getBalance()
							+ " RWF, required: "
							+ totalDeduction
							+ " RWF");
		}

		BigDecimal newBalance = wallet.getBalance().subtract(totalDeduction);
		wallet.setBalance(newBalance);

		String description = StringUtils.hasText(request != null ? request.notes() : null)
				? request.notes().trim()
				: buildDisbursementDescription(expense);

		PettyCashLedgerEntry entry = new PettyCashLedgerEntry();
		entry.setWallet(wallet);
		entry.setEntryType(PettyCashEntryType.DISBURSEMENT);
		entry.setAmount(totalDeduction);
		entry.setMtnCharges(mtnCharges);
		entry.setBalanceAfter(newBalance);
		entry.setExpense(expense);
		entry.setDescription(description);
		entry.setPaidTo(trimToNull(request != null ? request.paidTo() : null));
		entry.setMomoCode(trimToNull(request != null ? request.momoCode() : null));
		entry.setCreatedBy(actor);
		ledgerEntryRepository.save(entry);

		expense.setPaid(true);
		expense.setPaidAt(Instant.now());
		expense.setPaidBy(actor);
		return ExpenseResponse.from(expenseRepository.save(expense));
	}

	@Transactional
	public PettyCashLedgerEntryResponse recordDirectSpending(PettyCashSpendingRequest request, UserPrincipal current) {
		assertFinanceAccess(current);

		List<ExpenseItemRequest> itemRequests = request.items();
		if (itemRequests.isEmpty()) {
			throw new IllegalArgumentException("Add at least one line item");
		}
		if (itemRequests.size() > MAX_SPENDING_ITEMS) {
			throw new IllegalArgumentException("Too many line items (max " + MAX_SPENDING_ITEMS + ")");
		}

		BigDecimal itemsTotal = BigDecimal.ZERO;
		for (ExpenseItemRequest item : itemRequests) {
			itemsTotal = itemsTotal.add(item.amount());
		}
		BigDecimal mtnCharges = normalizeMtnCharges(request.mtnCharges());
		BigDecimal totalDeduction = itemsTotal.add(mtnCharges);

		User actor = resolveUser(current.id());
		PettyCashWallet wallet = lockDefaultWallet();
		if (wallet.getBalance().compareTo(totalDeduction) < 0) {
			throw new IllegalArgumentException(
					"Insufficient petty cash balance. Available: "
							+ wallet.getBalance()
							+ " RWF, required: "
							+ totalDeduction
							+ " RWF");
		}

		BigDecimal newBalance = wallet.getBalance().subtract(totalDeduction);
		wallet.setBalance(newBalance);

		String description = StringUtils.hasText(request.notes())
				? request.notes().trim()
				: buildDirectSpendingDescription(request);

		PettyCashLedgerEntry entry = new PettyCashLedgerEntry();
		entry.setWallet(wallet);
		entry.setEntryType(PettyCashEntryType.DISBURSEMENT);
		entry.setAmount(totalDeduction);
		entry.setMtnCharges(mtnCharges);
		entry.setBalanceAfter(newBalance);
		entry.setDescription(description);
		entry.setPaidTo(trimToNull(request.paidTo()));
		entry.setMomoCode(trimToNull(request.momoCode()));
		entry.setSpendingDate(request.spendingDate());
		entry.setCreatedBy(actor);

		int lineOrder = 0;
		for (ExpenseItemRequest itemRequest : itemRequests) {
			PettyCashSpendingItem item = new PettyCashSpendingItem();
			item.setLedgerEntry(entry);
			item.setLabel(itemRequest.label().trim());
			item.setAmount(itemRequest.amount());
			item.setLineOrder(lineOrder++);
			entry.getSpendingItems().add(item);
		}

		return PettyCashLedgerEntryResponse.from(ledgerEntryRepository.save(entry));
	}

	@Transactional
	public PettyCashLedgerEntryResponse updateLedgerEntry(
			Long id, PettyCashLedgerEntryUpdateRequest request, UserPrincipal current) {
		assertFinanceAccess(current);
		PettyCashLedgerEntry entry = loadLedgerEntryForMutation(id);
		if (entry.getEntryType() == PettyCashEntryType.FUNDING) {
			applyFundingUpdate(entry, request);
		} else if (entry.getExpense() != null) {
			applyExpensePaymentUpdate(entry, request);
		} else {
			applyDirectSpendingUpdate(entry, request);
		}
		ledgerEntryRepository.save(entry);
		reconcileWallet(entry.getWallet());
		return PettyCashLedgerEntryResponse.from(
				ledgerEntryRepository.findByIdWithDetails(id).orElseThrow());
	}

	@Transactional
	public void deleteLedgerEntry(Long id, UserPrincipal current) {
		assertFinanceAccess(current);
		PettyCashLedgerEntry entry = loadLedgerEntryForMutation(id);
		if (entry.getExpense() != null) {
			Expense expense = entry.getExpense();
			expense.setPaid(false);
			expense.setPaidAt(null);
			expense.setPaidBy(null);
			expenseRepository.save(expense);
		}
		PettyCashWallet wallet = entry.getWallet();
		ledgerEntryRepository.delete(entry);
		reconcileWallet(wallet);
	}

	private PettyCashLedgerEntry loadLedgerEntryForMutation(Long id) {
		PettyCashWallet wallet = lockDefaultWallet();
		PettyCashLedgerEntry entry = ledgerEntryRepository
				.findByIdWithDetails(id)
				.orElseThrow(() -> new IllegalArgumentException("Ledger entry not found"));
		if (!entry.getWallet().getId().equals(wallet.getId())) {
			throw new IllegalArgumentException("Ledger entry not found");
		}
		return entry;
	}

	private void applyFundingUpdate(PettyCashLedgerEntry entry, PettyCashLedgerEntryUpdateRequest request) {
		if (request.amount() == null || request.amount().compareTo(BigDecimal.ZERO) <= 0) {
			throw new IllegalArgumentException("Enter a valid top-up amount");
		}
		entry.setAmount(request.amount());
		entry.setDescription(
				StringUtils.hasText(request.notes()) ? request.notes().trim() : "Petty cash top-up");
	}

	private void applyExpensePaymentUpdate(PettyCashLedgerEntry entry, PettyCashLedgerEntryUpdateRequest request) {
		Expense expense = entry.getExpense();
		if (expense == null) {
			throw new IllegalArgumentException("This ledger entry is not linked to an expense request");
		}
		BigDecimal mtnCharges = normalizeMtnCharges(request.mtnCharges());
		BigDecimal totalDeduction = expense.getAmount().add(mtnCharges);
		entry.setMtnCharges(mtnCharges);
		entry.setAmount(totalDeduction);
		entry.setDescription(
				StringUtils.hasText(request.notes())
						? request.notes().trim()
						: buildDisbursementDescription(expense));
		entry.setPaidTo(trimToNull(request.paidTo()));
		entry.setMomoCode(trimToNull(request.momoCode()));
	}

	private void applyDirectSpendingUpdate(PettyCashLedgerEntry entry, PettyCashLedgerEntryUpdateRequest request) {
		if (request.spendingDate() == null) {
			throw new IllegalArgumentException("Purchase date is required");
		}
		List<ExpenseItemRequest> itemRequests = request.items();
		if (itemRequests == null || itemRequests.isEmpty()) {
			throw new IllegalArgumentException("Add at least one line item");
		}
		if (itemRequests.size() > MAX_SPENDING_ITEMS) {
			throw new IllegalArgumentException("Too many line items (max " + MAX_SPENDING_ITEMS + ")");
		}

		BigDecimal itemsTotal = BigDecimal.ZERO;
		for (ExpenseItemRequest item : itemRequests) {
			itemsTotal = itemsTotal.add(item.amount());
		}
		BigDecimal mtnCharges = normalizeMtnCharges(request.mtnCharges());
		BigDecimal totalDeduction = itemsTotal.add(mtnCharges);

		entry.setAmount(totalDeduction);
		entry.setMtnCharges(mtnCharges);
		entry.setSpendingDate(request.spendingDate());
		entry.setDescription(buildDirectSpendingUpdateDescription(request));
		entry.setPaidTo(trimToNull(request.paidTo()));
		entry.setMomoCode(trimToNull(request.momoCode()));
		entry.getSpendingItems().clear();
		int lineOrder = 0;
		for (ExpenseItemRequest itemRequest : itemRequests) {
			PettyCashSpendingItem item = new PettyCashSpendingItem();
			item.setLedgerEntry(entry);
			item.setLabel(itemRequest.label().trim());
			item.setAmount(itemRequest.amount());
			item.setLineOrder(lineOrder++);
			entry.getSpendingItems().add(item);
		}
	}

	private String buildDirectSpendingUpdateDescription(PettyCashLedgerEntryUpdateRequest request) {
		if (StringUtils.hasText(request.notes())) {
			return request.notes().trim();
		}
		if (StringUtils.hasText(request.description())) {
			return request.description().trim();
		}
		return request.items().size() + " item(s)";
	}

	private void reconcileWallet(PettyCashWallet wallet) {
		List<PettyCashLedgerEntry> entries =
				ledgerEntryRepository.findByWalletIdOrderByCreatedAtAsc(wallet.getId());
		BigDecimal running = BigDecimal.ZERO;
		for (PettyCashLedgerEntry ledgerEntry : entries) {
			if (ledgerEntry.getEntryType() == PettyCashEntryType.FUNDING) {
				running = running.add(ledgerEntry.getAmount());
			} else {
				running = running.subtract(ledgerEntry.getAmount());
			}
			if (running.compareTo(BigDecimal.ZERO) < 0) {
				throw new IllegalArgumentException(
						"Insufficient petty cash balance for this ledger change");
			}
			ledgerEntry.setBalanceAfter(running);
		}
		wallet.setBalance(running);
		walletRepository.save(wallet);
	}

	private String buildDirectSpendingDescription(PettyCashSpendingRequest request) {
		if (StringUtils.hasText(request.description())) {
			return request.description().trim();
		}
		return request.items().size() + " item(s)";
	}

	private String buildDisbursementDescription(Expense expense) {
		String staffName = expense.getStaff() != null
				? (expense.getStaff().getFirstName() + " " + expense.getStaff().getLastName()).trim()
				: "staff";
		String category = expense.getCategory() != null ? expense.getCategory().name().replace('_', ' ') : "expense";
		return "Payment for request #" + expense.getId() + " · " + category + " · " + staffName;
	}

	private BigDecimal normalizeMtnCharges(BigDecimal mtnCharges) {
		if (mtnCharges == null || mtnCharges.compareTo(BigDecimal.ZERO) <= 0) {
			return BigDecimal.ZERO;
		}
		return mtnCharges;
	}

	private PettyCashWallet ensureDefaultWalletEntity() {
		return walletRepository
				.findFirstByActiveTrueOrderByIdAsc()
				.orElseGet(this::createDefaultWallet);
	}

	private PettyCashWallet lockDefaultWallet() {
		PettyCashWallet wallet = ensureDefaultWalletEntity();
		return walletRepository
				.findByIdForUpdate(wallet.getId())
				.orElseThrow(() -> new IllegalStateException("Petty cash wallet not found"));
	}

	private PettyCashWallet createDefaultWallet() {
		PettyCashWallet wallet = new PettyCashWallet();
		wallet.setName(DEFAULT_WALLET_NAME);
		wallet.setBalance(BigDecimal.ZERO);
		wallet.setCurrency(CurrencyCode.RWF);
		wallet.setActive(true);
		return walletRepository.save(wallet);
	}

	private User resolveUser(Long userId) {
		return userRepository.findById(userId).orElseThrow(() -> new IllegalArgumentException("User not found"));
	}

	private void assertFinanceAccess(UserPrincipal current) {
		if (current.role() != UserRole.FINANCE && current.role() != UserRole.ADMIN) {
			throw new AccessDeniedException("Only finance can manage petty cash");
		}
	}

	private static String trimToNull(String value) {
		if (!StringUtils.hasText(value)) {
			return null;
		}
		return value.trim();
	}
}
