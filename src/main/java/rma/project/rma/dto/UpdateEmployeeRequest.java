package rma.project.rma.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;

public record UpdateEmployeeRequest(
		@Size(max = 150) String fullName,
		@Size(max = 100) String jobTitle,
		@DecimalMin(value = "0.0", inclusive = true) BigDecimal defaultSalary,
		Boolean active
) {}
