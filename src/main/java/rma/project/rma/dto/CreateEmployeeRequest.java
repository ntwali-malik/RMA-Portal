package rma.project.rma.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;

public record CreateEmployeeRequest(
		@NotBlank @Size(max = 150) String fullName,
		@Size(max = 100) String jobTitle,
		@DecimalMin(value = "0.0", inclusive = true) BigDecimal defaultSalary,
		@DecimalMin(value = "0.0", inclusive = true) BigDecimal defaultTransport,
		@DecimalMin(value = "0.0", inclusive = true) BigDecimal defaultCommunication,
		Boolean active
) {}
