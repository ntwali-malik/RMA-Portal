package rma.project.rma.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;

public record FieldVisitRequest(
		@NotNull Long memberId,
		@NotNull LocalDate visitDate,
		@Size(max = 2000) String notes,
		Double gpsLat,
		Double gpsLng,
		@Size(max = 255) String pdfFileName,
		@Size(max = 100) String pdfContentType,
		@Size(max = 10_000_000) String pdfBase64
) {}
