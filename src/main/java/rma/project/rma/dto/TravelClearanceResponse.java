package rma.project.rma.dto;

import java.time.Instant;
import java.time.LocalDate;
import rma.project.rma.entity.StaffFunction;
import rma.project.rma.entity.TravelClearance;
import rma.project.rma.entity.TravelClearanceStatus;
import rma.project.rma.entity.User;

public record TravelClearanceResponse(
		Long id,
		Long staffId,
		String staffName,
		String staffFunction,
		String name,
		String title,
		String authorizedDestination,
		String purpose,
		String sponsor,
		LocalDate departureDate,
		LocalDate returnDate,
		Integer days,
		LocalDate doneAtKigaliOn,
		TravelClearanceStatus status,
		Long reviewerId,
		String reviewerName,
		Instant reviewedAt,
		String rejectionReason,
		boolean hasPdf,
		String pdfFileName,
		String pdfContentType,
		Instant createdAt,
		Instant updatedAt
) {

	public static TravelClearanceResponse from(TravelClearance clearance) {
		User staff = clearance.getStaff();
		User reviewer = clearance.getReviewer();
		return new TravelClearanceResponse(
				clearance.getId(),
				staff != null ? staff.getId() : null,
				fullName(staff),
				staffFunctionLabel(staff),
				clearance.getName(),
				clearance.getTitle(),
				clearance.getAuthorizedDestination(),
				clearance.getPurpose(),
				clearance.getSponsor(),
				clearance.getDepartureDate(),
				clearance.getReturnDate(),
				clearance.getDays(),
				clearance.getDoneAtKigaliOn(),
				clearance.getStatus(),
				reviewer != null ? reviewer.getId() : null,
				fullName(reviewer),
				clearance.getReviewedAt(),
				clearance.getRejectionReason(),
				clearance.getPdfData() != null && clearance.getPdfData().length > 0,
				clearance.getPdfFileName(),
				clearance.getPdfContentType(),
				clearance.getCreatedAt(),
				clearance.getUpdatedAt());
	}

	private static String fullName(User user) {
		if (user == null) {
			return null;
		}
		return (user.getFirstName() + " " + user.getLastName()).trim();
	}

	private static String staffFunctionLabel(User user) {
		if (user == null) {
			return null;
		}
		StaffFunction fn = user.getStaffFunction();
		return fn != null ? fn.getDisplayName() : null;
	}
}
