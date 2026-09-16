package rma.project.rma.dto;

import java.math.BigDecimal;
import rma.project.rma.entity.ExpenseItem;

public record ExpenseItemResponse(
		Long id,
		String label,
		BigDecimal amount,
		Long employeeId,
		String employeeName,
		BigDecimal communicationAmount,
		BigDecimal transportAmount
) {

	public static ExpenseItemResponse from(ExpenseItem item) {
		return new ExpenseItemResponse(
				item.getId(),
				item.getLabel(),
				item.getAmount(),
				item.getEmployee() != null ? item.getEmployee().getId() : null,
				item.getEmployee() != null ? item.getEmployee().getFullName() : null,
				item.getCommunicationAmount() != null ? item.getCommunicationAmount() : BigDecimal.ZERO,
				item.getTransportAmount() != null ? item.getTransportAmount() : BigDecimal.ZERO);
	}
}
