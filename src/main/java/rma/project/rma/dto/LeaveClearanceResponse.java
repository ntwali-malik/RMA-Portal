package rma.project.rma.dto;

import java.time.Instant;
import java.time.LocalDate;
import rma.project.rma.entity.LeaveClearance;
import rma.project.rma.entity.LeaveClearanceStatus;
import rma.project.rma.entity.LeaveType;
import rma.project.rma.entity.StaffFunction;
import rma.project.rma.entity.User;

public record LeaveClearanceResponse(
		Long id,
		Long staffId,
		String staffName,
		String staffFunction,
		String name,
		String title,
		String department,
		LeaveType leaveType,
		String reason,
		LocalDate startDate,
		LocalDate endDate,
		LocalDate resumptionDate,
		Integer days,
		String relievingOfficer,
		String handoverNotes,
		String contactPhone,
		String contactAddress,
		LocalDate doneAtKigaliOn,
		LeaveClearanceStatus status,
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

	public static LeaveClearanceResponse from(LeaveClearance clearance) {
		User staff = clearance.getStaff();
		User reviewer = clearance.getReviewer();
		return new LeaveClearanceResponse(
				clearance.getId(),
				staff != null ? staff.getId() : null,
				fullName(staff),
				staffFunctionLabel(staff),
				clearance.getName(),
				clearance.getTitle(),
				clearance.getDepartment(),
				clearance.getLeaveType(),
				clearance.getReason(),
				clearance.getStartDate(),
				clearance.getEndDate(),
				clearance.getResumptionDate(),
				clearance.getDays(),
				clearance.getRelievingOfficer(),
				clearance.getHandoverNotes(),
				clearance.getContactPhone(),
				clearance.getContactAddress(),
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
