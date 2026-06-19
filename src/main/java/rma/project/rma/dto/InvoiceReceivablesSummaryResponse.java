package rma.project.rma.dto;

import java.math.BigDecimal;

public record InvoiceReceivablesSummaryResponse(
		int issuedCount,
		int paidCount,
		int overdueCount,
		int partiallyPaidCount,
		BigDecimal totalOutstanding,
		BigDecimal totalCollected,
		BigDecimal totalDue
) {}
