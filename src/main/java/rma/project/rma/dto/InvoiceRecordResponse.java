package rma.project.rma.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import rma.project.rma.entity.Invoice;
import rma.project.rma.entity.InvoiceStatus;

public record InvoiceRecordResponse(
		Long id,
		String invoiceReference,
		Long traderId,
		String traderName,
		String traderTin,
		String billingMonth,
		InvoiceStatus status,
		BigDecimal amountDue,
		BigDecimal amountPaid,
		BigDecimal balanceDue,
		int transactionCount,
		LocalDate dueDate,
		Instant issuedAt,
		Long issuedById,
		String issuedByName,
		Instant paidAt,
		String notes,
		List<TraderInvoiceLineItemResponse> lineItems,
		List<InvoicePaymentResponse> payments
) {

	public static InvoiceRecordResponse from(Invoice invoice) {
		BigDecimal balance = invoice.getAmountDue().subtract(invoice.getAmountPaid());
		List<TraderInvoiceLineItemResponse> lines = invoice.getLineItems() == null
				? List.of()
				: invoice.getLineItems().stream().map(TraderInvoiceLineItemResponse::fromEntity).toList();
		List<InvoicePaymentResponse> paymentRows = invoice.getPayments() == null
				? List.of()
				: invoice.getPayments().stream().map(InvoicePaymentResponse::from).toList();
		return new InvoiceRecordResponse(
				invoice.getId(),
				invoice.getInvoiceReference(),
				invoice.getTrader().getId(),
				invoice.getTrader().getCompanyName(),
				invoice.getTrader().getTinNumber(),
				invoice.getBillingMonth(),
				invoice.getStatus(),
				invoice.getAmountDue(),
				invoice.getAmountPaid(),
				balance.max(BigDecimal.ZERO),
				invoice.getTransactionCount(),
				invoice.getDueDate(),
				invoice.getIssuedAt(),
				invoice.getIssuedBy().getId(),
				fullName(invoice.getIssuedBy()),
				invoice.getPaidAt(),
				invoice.getNotes(),
				lines,
				paymentRows);
	}

	public static InvoiceRecordResponse summary(Invoice invoice) {
		BigDecimal balance = invoice.getAmountDue().subtract(invoice.getAmountPaid());
		return new InvoiceRecordResponse(
				invoice.getId(),
				invoice.getInvoiceReference(),
				invoice.getTrader().getId(),
				invoice.getTrader().getCompanyName(),
				invoice.getTrader().getTinNumber(),
				invoice.getBillingMonth(),
				invoice.getStatus(),
				invoice.getAmountDue(),
				invoice.getAmountPaid(),
				balance.max(BigDecimal.ZERO),
				invoice.getTransactionCount(),
				invoice.getDueDate(),
				invoice.getIssuedAt(),
				invoice.getIssuedBy().getId(),
				fullName(invoice.getIssuedBy()),
				invoice.getPaidAt(),
				invoice.getNotes(),
				List.of(),
				List.of());
	}

	private static String fullName(rma.project.rma.entity.User user) {
		String first = user.getFirstName() != null ? user.getFirstName().trim() : "";
		String last = user.getLastName() != null ? user.getLastName().trim() : "";
		String combined = (first + " " + last).trim();
		return combined.isEmpty() ? user.getEmail() : combined;
	}
}
