package rma.project.rma.dto;

import java.time.Instant;
import java.time.LocalDate;
import rma.project.rma.entity.EnvironmentalInspection;
import rma.project.rma.entity.StaffReportStatus;
import rma.project.rma.entity.User;

public record EnvironmentalInspectionResponse(
		Long id,
		Long memberId,
		String memberName,
		Long staffId,
		String staffName,
		LocalDate visitDate,
		String notes,
		String province,
		String district,
		String sector,
		String cell,
		String village,
		boolean hasPdf,
		String pdfFileName,
		String pdfContentType,
		StaffReportStatus submissionStatus,
		Long reviewerId,
		String reviewerName,
		Instant reviewedAt,
		String rejectionReason,
		Instant createdAt,
		Instant updatedAt
) {

	public static EnvironmentalInspectionResponse from(EnvironmentalInspection inspection) {
		User reviewer = inspection.getReviewer();
		return new EnvironmentalInspectionResponse(
				inspection.getId(),
				inspection.getMember() != null ? inspection.getMember().getId() : null,
				inspection.getMember() != null ? inspection.getMember().getCompanyName() : null,
				inspection.getStaff() != null ? inspection.getStaff().getId() : null,
				fullName(inspection.getStaff()),
				inspection.getVisitDate(),
				inspection.getNotes(),
				inspection.getProvince(),
				inspection.getDistrict(),
				inspection.getSector(),
				inspection.getCell(),
				inspection.getVillage(),
				inspection.getPdfData() != null && inspection.getPdfData().length > 0,
				inspection.getPdfFileName(),
				inspection.getPdfContentType(),
				inspection.getSubmissionStatus(),
				reviewer != null ? reviewer.getId() : null,
				fullName(reviewer),
				inspection.getReviewedAt(),
				inspection.getRejectionReason(),
				inspection.getCreatedAt(),
				inspection.getUpdatedAt());
	}

	private static String fullName(User user) {
		if (user == null) {
			return null;
		}
		return (user.getFirstName() + " " + user.getLastName()).trim();
	}
}
