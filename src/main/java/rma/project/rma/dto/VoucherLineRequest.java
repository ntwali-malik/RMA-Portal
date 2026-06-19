package rma.project.rma.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import java.math.BigDecimal;

public record VoucherLineRequest(
		@NotNull Long mineralId,
		@NotNull @Positive BigDecimal quantityKg,
		@NotNull @Positive BigDecimal unitPrice) {}
