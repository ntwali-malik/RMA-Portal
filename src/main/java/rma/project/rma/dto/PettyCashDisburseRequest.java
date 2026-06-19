package rma.project.rma.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;

public record PettyCashDisburseRequest(
		@Size(max = 500) String notes,
		@DecimalMin(value = "0.0", inclusive = true) BigDecimal mtnCharges
) {}
