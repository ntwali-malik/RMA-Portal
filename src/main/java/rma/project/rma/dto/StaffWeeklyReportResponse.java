package rma.project.rma.dto;

import java.time.Instant;
import java.time.LocalDate;
import rma.project.rma.entity.StaffFunction;
import rma.project.rma.entity.StaffWeeklyReport;
import rma.project.rma.entity.User;

public record StaffWeeklyReportResponse(
		Long id,
		Long staffId,
		String staffName,
		String staffFunction,
		LocalDate weekStart,
		LocalDate weekEnd,
		String summary,
		boolean hasPdf,
		String pdfFileName,
		String pdfContentType,
		Instant createdAt,
		Instant updatedAt
) {

	public static StaffWeeklyReportResponse from(StaffWeeklyReport report) {
		User staff = report.getStaff();
		return new StaffWeeklyReportResponse(
				report.getId(),
				staff != null ? staff.getId() : null,
				fullName(staff),
				staffFunctionLabel(staff),
				report.getWeekStart(),
				report.getWeekEnd(),
				report.getSummary(),
				report.getPdfData() != null && report.getPdfData().length > 0,
				report.getPdfFileName(),
				report.getPdfContentType(),
				report.getCreatedAt(),
				report.getUpdatedAt());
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
