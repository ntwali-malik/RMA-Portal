package rma.project.rma.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;

public record ExpenseItemRequest(
		@NotBlank @Size(max = 200) String label,
		@NotNull @DecimalMin(value = "0.01", inclusive = true) BigDecimal amount,
		Long employeeId,
		@DecimalMin(value = "0.0", inclusive = true) BigDecimal communicationAmount,
		@DecimalMin(value = "0.0", inclusive = true) BigDecimal transportAmount
) {}
