package rma.project.rma.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;

public record CreateMineralRequest(
		@NotBlank @Size(max = 100) String name,
		@Size(max = 32) String unit,
		@NotNull @DecimalMin(value = "0.0", inclusive = false) BigDecimal price
) {}
