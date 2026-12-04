package rma.project.rma.dto;

import java.math.BigDecimal;

public record TraderMonthlyContributionSummaryResponse(
		String billingMonth,
		BigDecimal feeAmount,
		int traderCount,
		int paidCount,
		int unpaidCount,
		int partiallyPaidCount,
		BigDecimal totalDue,
		BigDecimal totalPaid,
		BigDecimal totalOutstanding
) {}
