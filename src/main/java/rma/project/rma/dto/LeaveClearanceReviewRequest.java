package rma.project.rma.dto;

import jakarta.validation.constraints.Size;

public record LeaveClearanceReviewRequest(
		boolean approved,
		@Size(max = 500) String rejectionReason
) {}
