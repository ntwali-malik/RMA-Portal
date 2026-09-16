package rma.project.rma.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;

public record TravelClearanceRequest(
		@NotBlank @Size(max = 200) String name,
		@NotBlank @Size(max = 200) String title,
		@NotBlank @Size(max = 500) String authorizedDestination,
		@NotBlank @Size(max = 2000) String purpose,
		@NotBlank @Size(max = 200) String sponsor,
		@NotNull LocalDate departureDate,
		@NotNull LocalDate returnDate,
		@NotNull Integer days,
		@Size(max = 255) String pdfFileName,
		@Size(max = 100) String pdfContentType,
		@Size(max = 10_000_000) String pdfBase64
) {}
