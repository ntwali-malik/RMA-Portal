package rma.project.rma.dto;

import jakarta.validation.constraints.Size;

public record TravelClearanceReviewRequest(
		boolean approved,
		@Size(max = 500) String rejectionReason
) {}
