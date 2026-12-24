package rma.project.rma.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;

public record PettyCashDisburseRequest(
		@Size(max = 500) String notes,
		@DecimalMin(value = "0.0", inclusive = true) BigDecimal mtnCharges,
		@Size(max = 200) String paidTo,
		@Pattern(regexp = FieldFormats.DIGITS, message = FieldFormats.DIGITS_MESSAGE) @Size(max = 64) String momoCode
) {}
