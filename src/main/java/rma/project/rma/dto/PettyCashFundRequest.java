package rma.project.rma.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;

public record PettyCashFundRequest(
		@NotNull @DecimalMin(value = "0.01", message = "Amount must be greater than zero") BigDecimal amount,
		@Size(max = 500) String notes
) {}
