package rma.project.rma.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.time.LocalDate;

public record RecordInvoicePaymentRequest(
		@NotNull @DecimalMin("0.01") BigDecimal amount,
		LocalDate paymentDate,
		String paymentMethod,
		String referenceNumber,
		String notes
) {}
