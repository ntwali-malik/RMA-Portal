package rma.project.rma.dto;

import jakarta.validation.constraints.DecimalMin;
import java.math.BigDecimal;
import java.time.LocalDate;

public record UpdateTransactionBatchRequest(
		Long buyerId,
		LocalDate batchDate,
		@DecimalMin(value = "0.0", inclusive = true) BigDecimal totalAmount,
		Long recordedById
) {}
