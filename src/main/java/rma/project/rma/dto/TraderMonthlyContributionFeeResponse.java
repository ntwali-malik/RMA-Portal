package rma.project.rma.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import rma.project.rma.entity.TraderMonthlyContributionFee;
import rma.project.rma.entity.TraderMonthlyContributionStatus;

public record TraderMonthlyContributionFeeResponse(
		Long id,
		Long traderId,
		String traderName,
		String traderTin,
		String traderLicenseNumber,
		String district,
		String billingMonth,
		TraderMonthlyContributionStatus status,
		BigDecimal amountDue,
		BigDecimal amountPaid,
		BigDecimal balanceDue,
		String currency,
		LocalDate paymentDate,
		String paymentMethod,
		String referenceNumber,
		String notes,
		Instant paidAt,
		Long recordedById,
		String recordedByName,
		Instant createdAt,
		Instant updatedAt
) {
	public static TraderMonthlyContributionFeeResponse from(TraderMonthlyContributionFee fee) {
		BigDecimal due = fee.getAmountDue() != null ? fee.getAmountDue() : BigDecimal.ZERO;
		BigDecimal paid = fee.getAmountPaid() != null ? fee.getAmountPaid() : BigDecimal.ZERO;
		BigDecimal balance = due.subtract(paid);
		if (balance.signum() < 0) {
			balance = BigDecimal.ZERO;
		}
		String recorderName = null;
		Long recorderId = null;
		if (fee.getRecordedBy() != null) {
			recorderId = fee.getRecordedBy().getId();
			String first = fee.getRecordedBy().getFirstName() != null ? fee.getRecordedBy().getFirstName() : "";
			String last = fee.getRecordedBy().getLastName() != null ? fee.getRecordedBy().getLastName() : "";
			recorderName = (first + " " + last).trim();
			if (recorderName.isBlank()) {
				recorderName = fee.getRecordedBy().getEmail();
			}
		}
		return new TraderMonthlyContributionFeeResponse(
				fee.getId(),
				fee.getTrader().getId(),
				fee.getTrader().getCompanyName(),
				fee.getTrader().getTinNumber(),
				fee.getTrader().getTraderLicenseNumber(),
				fee.getTrader().getDistrict(),
				fee.getBillingMonth(),
				fee.getStatus(),
				due,
				paid,
				balance,
				fee.getCurrency() != null ? fee.getCurrency().name() : "RWF",
				fee.getPaymentDate(),
				fee.getPaymentMethod(),
				fee.getReferenceNumber(),
				fee.getNotes(),
				fee.getPaidAt(),
				recorderId,
				recorderName,
				fee.getCreatedAt(),
				fee.getUpdatedAt());
	}

	public static TraderMonthlyContributionFeeResponse unpaidPlaceholder(
			Long traderId,
			String traderName,
			String traderTin,
			String traderLicenseNumber,
			String district,
			String billingMonth,
			BigDecimal amountDue) {
		return new TraderMonthlyContributionFeeResponse(
				null,
				traderId,
				traderName,
				traderTin,
				traderLicenseNumber,
				district,
				billingMonth,
				TraderMonthlyContributionStatus.UNPAID,
				amountDue,
				BigDecimal.ZERO,
				amountDue,
				"RWF",
				null,
				null,
				null,
				null,
				null,
				null,
				null,
				null,
				null);
	}
}
