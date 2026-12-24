package rma.project.rma.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

public record PettyCashSpendingRequest(
		@NotNull LocalDate spendingDate,
		@Size(max = 500) String description,
		@NotEmpty @Valid List<ExpenseItemRequest> items,
		@DecimalMin(value = "0.0", inclusive = true) BigDecimal mtnCharges,
		@Size(max = 500) String notes,
		@Size(max = 200) String paidTo,
		@Pattern(regexp = FieldFormats.DIGITS, message = FieldFormats.DIGITS_MESSAGE) @Size(max = 64) String momoCode
) {}
