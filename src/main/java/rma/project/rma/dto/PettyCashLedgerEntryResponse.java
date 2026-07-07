package rma.project.rma.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import rma.project.rma.entity.Expense;
import rma.project.rma.entity.ExpenseCategory;
import rma.project.rma.entity.PettyCashEntryType;
import rma.project.rma.entity.PettyCashLedgerEntry;
import rma.project.rma.entity.User;

public record PettyCashLedgerEntryResponse(
		Long id,
		PettyCashEntryType entryType,
		BigDecimal amount,
		BigDecimal mtnCharges,
		BigDecimal balanceAfter,
		Long expenseId,
		String expenseStaffName,
		String description,
		String paidTo,
		String momoCode,
		LocalDate spendingDate,
		ExpenseCategory category,
		List<PettyCashSpendingItemResponse> items,
		Long createdById,
		String createdByName,
		Instant createdAt
) {

	public static PettyCashLedgerEntryResponse from(PettyCashLedgerEntry entry) {
		Expense expense = entry.getExpense();
		List<PettyCashSpendingItemResponse> items = entry.getSpendingItems() == null
				? List.of()
				: entry.getSpendingItems().stream().map(PettyCashSpendingItemResponse::from).toList();
		return new PettyCashLedgerEntryResponse(
				entry.getId(),
				entry.getEntryType(),
				entry.getAmount(),
				entry.getMtnCharges() != null ? entry.getMtnCharges() : BigDecimal.ZERO,
				entry.getBalanceAfter(),
				expense != null ? expense.getId() : null,
				expense != null && expense.getStaff() != null ? fullName(expense.getStaff()) : null,
				entry.getDescription(),
				entry.getPaidTo(),
				entry.getMomoCode(),
				entry.getSpendingDate(),
				entry.getCategory(),
				items,
				entry.getCreatedBy() != null ? entry.getCreatedBy().getId() : null,
				fullName(entry.getCreatedBy()),
				entry.getCreatedAt());
	}

	private static String fullName(User user) {
		if (user == null) {
			return null;
		}
		return (user.getFirstName() + " " + user.getLastName()).trim();
	}
}
