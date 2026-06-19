package rma.project.rma.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.List;
import rma.project.rma.entity.ExpenseCategory;

public record ExpenseCrudRequest(
		@NotNull LocalDate expenseDate,
		@NotNull ExpenseCategory category,
		@NotBlank @Size(max = 500) String description,
		@NotEmpty @Valid List<ExpenseItemRequest> items,
		Long staffId,
		@Size(max = 255) String attachmentFileName,
		@Size(max = 100) String attachmentContentType,
		@Size(max = 10_000_000) String attachmentBase64
) {}
