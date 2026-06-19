package rma.project.rma.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import rma.project.rma.entity.InvoiceStatus;

public record TraderInvoiceResponse(
		Long invoiceId,
		InvoiceStatus status,
		BigDecimal amountPaid,
		BigDecimal balanceDue,
		Long traderId,
		String traderName,
		String traderTin,
		String traderPhone,
		String traderEmail,
		String month,
		String invoiceReference,
		Instant generatedAt,
		String organizationName,
		String accountName,
		String accountNumber,
		String bankName,
		int paymentTermsDays,
		String executiveSecretary,
		String executiveTitle,
		String contactAddress,
		String contactPhone,
		String contactEmail,
		String contactWebsite,
		BigDecimal grandTotalRwf,
		String amountInWords,
		List<TraderInvoiceLineItemResponse> lineItems
) {}
