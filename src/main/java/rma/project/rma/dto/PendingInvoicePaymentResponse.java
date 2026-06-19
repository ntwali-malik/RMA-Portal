package rma.project.rma.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import rma.project.rma.entity.InvoicePayment;

public record PendingInvoicePaymentResponse(
		Long paymentId,
		Long invoiceId,
		String invoiceReference,
		String traderName,
		String billingMonth,
		BigDecimal amount,
		LocalDate paymentDate,
		String paymentMethod,
		String referenceNumber,
		String notes,
		Long submittedById,
		String submittedByName,
		Instant submittedAt
) {

	public static PendingInvoicePaymentResponse from(InvoicePayment payment) {
		return new PendingInvoicePaymentResponse(
				payment.getId(),
				payment.getInvoice().getId(),
				payment.getInvoice().getInvoiceReference(),
				payment.getInvoice().getTrader().getCompanyName(),
				payment.getInvoice().getBillingMonth(),
				payment.getAmount(),
				payment.getPaymentDate(),
				payment.getPaymentMethod(),
				payment.getReferenceNumber(),
				payment.getNotes(),
				payment.getRecordedBy().getId(),
				fullName(payment.getRecordedBy()),
				payment.getCreatedAt());
	}

	private static String fullName(rma.project.rma.entity.User user) {
		String first = user.getFirstName() != null ? user.getFirstName().trim() : "";
		String last = user.getLastName() != null ? user.getLastName().trim() : "";
		String combined = (first + " " + last).trim();
		return combined.isEmpty() ? user.getEmail() : combined;
	}
}
