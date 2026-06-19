package rma.project.rma.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import rma.project.rma.entity.InvoiceLineItem;
import rma.project.rma.entity.TransactionStatus;

public record TraderInvoiceLineItemResponse(
		Long transactionId,
		LocalDate transactionDate,
		String miningCompany,
		String mineralName,
		BigDecimal quantityKg,
		BigDecimal unitPriceRwf,
		BigDecimal totalAmountRwf,
		TransactionStatus status
) {

	public static TraderInvoiceLineItemResponse fromEntity(InvoiceLineItem item) {
		return new TraderInvoiceLineItemResponse(
				item.getTransactionId(),
				item.getTransactionDate(),
				item.getMiningCompany(),
				item.getMineralName(),
				item.getQuantityKg(),
				item.getUnitPriceRwf(),
				item.getTotalAmountRwf(),
				item.getTransactionStatus());
	}
}
