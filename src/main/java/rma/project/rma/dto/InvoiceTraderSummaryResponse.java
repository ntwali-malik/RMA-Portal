package rma.project.rma.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import rma.project.rma.entity.InvoiceStatus;

public record InvoiceTraderSummaryResponse(
		Long traderId,
		String companyName,
		String tinNumber,
		String representativeName,
		int transactionCount,
		BigDecimal totalAmountRwf,
		BigDecimal totalQuantityKg,
		List<String> mineralTypes,
		Long invoiceId,
		String invoiceReference,
		InvoiceStatus status,
		BigDecimal amountDue,
		BigDecimal amountPaid,
		BigDecimal balanceDue,
		LocalDate dueDate
) {}
