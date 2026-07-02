package rma.project.rma.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;

public record StaffWeeklyReportRequest(
		@NotNull LocalDate weekStart,
		@Size(max = 2000) String summary,
		@Size(max = 255) String pdfFileName,
		@Size(max = 100) String pdfContentType,
		@Size(max = 10_000_000) String pdfBase64
) {}
