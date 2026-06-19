package rma.project.rma.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import rma.project.rma.entity.InvoicePayment;
import rma.project.rma.entity.InvoicePaymentStatus;

public record InvoicePaymentResponse(
		Long id,
		BigDecimal amount,
		LocalDate paymentDate,
		String paymentMethod,
		String referenceNumber,
		String notes,
		InvoicePaymentStatus status,
		Long recordedById,
		String recordedByName,
		Long verifiedById,
		String verifiedByName,
		Instant verifiedAt,
		String rejectionReason,
		Instant createdAt
) {

	public static InvoicePaymentResponse from(InvoicePayment payment) {
		return new InvoicePaymentResponse(
				payment.getId(),
				payment.getAmount(),
				payment.getPaymentDate(),
				payment.getPaymentMethod(),
				payment.getReferenceNumber(),
				payment.getNotes(),
				payment.getStatus(),
				payment.getRecordedBy().getId(),
				fullName(payment.getRecordedBy()),
				payment.getVerifiedBy() != null ? payment.getVerifiedBy().getId() : null,
				payment.getVerifiedBy() != null ? fullName(payment.getVerifiedBy()) : null,
				payment.getVerifiedAt(),
				payment.getRejectionReason(),
				payment.getCreatedAt());
	}

	private static String fullName(rma.project.rma.entity.User user) {
		String first = user.getFirstName() != null ? user.getFirstName().trim() : "";
		String last = user.getLastName() != null ? user.getLastName().trim() : "";
		String combined = (first + " " + last).trim();
		return combined.isEmpty() ? user.getEmail() : combined;
	}
}
