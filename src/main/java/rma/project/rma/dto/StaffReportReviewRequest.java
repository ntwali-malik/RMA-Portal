package rma.project.rma.dto;

import jakarta.validation.constraints.Size;

public record StaffReportReviewRequest(
		boolean approved,
		@Size(max = 500) String rejectionReason
) {}
