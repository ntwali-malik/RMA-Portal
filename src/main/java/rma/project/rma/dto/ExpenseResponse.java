package rma.project.rma.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import rma.project.rma.entity.CurrencyCode;
import rma.project.rma.entity.Expense;
import rma.project.rma.entity.ExpenseApprovalRules;
import rma.project.rma.entity.ExpenseCategory;
import rma.project.rma.entity.ExpenseStatus;
import rma.project.rma.entity.User;

public record ExpenseResponse(
		Long id,
		LocalDate expenseDate,
		ExpenseCategory category,
		BigDecimal amount,
		CurrencyCode currency,
		Long staffId,
		String staffName,
		ExpenseStatus status,
		String description,
		int itemCount,
		List<ExpenseItemResponse> items,
		Long financeApproverId,
		String financeApproverName,
		Instant financeApprovedAt,
		Long exsecApproverId,
		String exsecApproverName,
		Instant exsecApprovedAt,
		Long chairmanApproverId,
		String chairmanApproverName,
		Instant chairmanApprovedAt,
		boolean requiresChairmanApproval,
		String rejectionReason,
		boolean hasAttachment,
		String attachmentFileName,
		String attachmentContentType,
		boolean paid,
		Instant paidAt,
		Long paidById,
		String paidByName,
		Instant createdAt,
		Instant updatedAt
) {

	public static ExpenseResponse from(Expense expense) {
		List<ExpenseItemResponse> itemResponses = expense.getItems() == null
				? List.of()
				: expense.getItems().stream().map(ExpenseItemResponse::from).toList();
		return new ExpenseResponse(
				expense.getId(),
				expense.getExpenseDate(),
				expense.getCategory(),
				expense.getAmount(),
				expense.getCurrency(),
				expense.getStaff() != null ? expense.getStaff().getId() : null,
				fullName(expense.getStaff()),
				expense.getStatus(),
				expense.getDescription(),
				itemResponses.size(),
				itemResponses,
				expense.getFinanceApprover() != null ? expense.getFinanceApprover().getId() : null,
				fullName(expense.getFinanceApprover()),
				expense.getFinanceApprovedAt(),
				expense.getExsecApprover() != null ? expense.getExsecApprover().getId() : null,
				fullName(expense.getExsecApprover()),
				expense.getExsecApprovedAt(),
				expense.getChairmanApprover() != null ? expense.getChairmanApprover().getId() : null,
				fullName(expense.getChairmanApprover()),
				expense.getChairmanApprovedAt(),
				ExpenseApprovalRules.requiresChairmanApproval(expense.getAmount()),
				expense.getRejectionReason(),
				expense.getAttachmentData() != null && expense.getAttachmentData().length > 0,
				expense.getAttachmentFileName(),
				expense.getAttachmentContentType(),
				expense.isPaid(),
				expense.getPaidAt(),
				expense.getPaidBy() != null ? expense.getPaidBy().getId() : null,
				fullName(expense.getPaidBy()),
				expense.getCreatedAt(),
				expense.getUpdatedAt());
	}

	private static String fullName(User user) {
		if (user == null) {
			return null;
		}
		return (user.getFirstName() + " " + user.getLastName()).trim();
	}
}
