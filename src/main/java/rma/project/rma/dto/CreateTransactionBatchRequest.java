package rma.project.rma.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.time.LocalDate;

public record CreateTransactionBatchRequest(
		@NotNull Long buyerId,
		@NotNull LocalDate batchDate,
		@DecimalMin(value = "0.0", inclusive = true) BigDecimal totalAmount,
		Long recordedById
) {}
