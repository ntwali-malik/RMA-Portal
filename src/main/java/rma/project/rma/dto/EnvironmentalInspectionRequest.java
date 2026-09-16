package rma.project.rma.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;

public record EnvironmentalInspectionRequest(
		@NotNull Long memberId,
		@NotNull LocalDate visitDate,
		@Size(max = 2000) String notes,
		@NotBlank @Size(max = 100) String province,
		@NotBlank @Size(max = 100) String district,
		@NotBlank @Size(max = 100) String sector,
		@NotBlank @Size(max = 100) String cell,
		@NotBlank @Size(max = 100) String village,
		@Size(max = 255) String pdfFileName,
		@Size(max = 100) String pdfContentType,
		@Size(max = 10_000_000) String pdfBase64
) {}
