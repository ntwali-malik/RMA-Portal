package rma.project.rma.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import rma.project.rma.entity.LeaveType;

public record LeaveClearanceRequest(
		@NotBlank @Size(max = 200) String name,
		@NotBlank @Size(max = 200) String title,
		@Size(max = 200) String department,
		@NotNull LeaveType leaveType,
		@NotBlank @Size(max = 2000) String reason,
		@NotNull LocalDate startDate,
		@NotNull LocalDate endDate,
		LocalDate resumptionDate,
		@NotNull Integer days,
		@NotBlank @Size(max = 200) String relievingOfficer,
		@Size(max = 2000) String handoverNotes,
		@Pattern(regexp = FieldFormats.PHONE, message = FieldFormats.PHONE_MESSAGE) String contactPhone,
		@Size(max = 500) String contactAddress,
		@Size(max = 255) String pdfFileName,
		@Size(max = 100) String pdfContentType,
		@Size(max = 10_000_000) String pdfBase64
) {}
