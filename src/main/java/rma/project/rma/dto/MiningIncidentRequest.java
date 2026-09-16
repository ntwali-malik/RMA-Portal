package rma.project.rma.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.time.LocalTime;

public record MiningIncidentRequest(
		@NotNull Long memberId,
		@NotNull LocalDate incidentDate,
		LocalTime incidentTime,
		@NotBlank @Size(max = 60) String incidentType,
		@NotBlank @Size(max = 30) String severity,
		@Size(max = 20) String shift,
		@Size(max = 200) String workArea,
		@NotBlank @Size(max = 100) String province,
		@NotBlank @Size(max = 100) String district,
		@NotBlank @Size(max = 100) String sector,
		@NotBlank @Size(max = 100) String cell,
		@NotBlank @Size(max = 100) String village,
		@NotNull @Min(0) Integer personsInjured,
		@NotNull @Min(0) Integer fatalities,
		@Size(max = 2000) String injuredPersonNames,
		@Size(max = 2000) String deceasedPersonNames,
		@Size(max = 300) String equipmentInvolved,
		@Size(max = 2000) String immediateCause,
		@Size(max = 2000) String correctiveActions,
		boolean operationsSuspended,
		@NotBlank @Size(max = 30) String investigationStatus,
		@Size(max = 2000) String notes,
		@Size(max = 255) String pdfFileName,
		@Size(max = 100) String pdfContentType,
		@Size(max = 10_000_000) String pdfBase64
) {}
