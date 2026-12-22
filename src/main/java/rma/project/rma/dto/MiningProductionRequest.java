package rma.project.rma.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PastOrPresent;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;

public record MiningProductionRequest(
		@NotNull(message = "Select a mineral") Long mineralId,
		@NotNull(message = "Production date is required")
		@PastOrPresent(message = "Production date cannot be in the future") LocalDate productionDate,
		@NotNull(message = "Quantity is required") @Positive(message = "Quantity must be greater than zero") BigDecimal quantity,
		@Size(max = 50) String grade,
		@Size(max = 200) String siteName,
		@Size(max = 1000) String notes) {}
