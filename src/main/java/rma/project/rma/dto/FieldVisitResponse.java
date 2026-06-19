package rma.project.rma.dto;

import java.time.Instant;
import java.time.LocalDate;
import rma.project.rma.entity.FieldVisit;
import rma.project.rma.entity.User;

public record FieldVisitResponse(
		Long id,
		Long memberId,
		String memberName,
		Long geologistId,
		String geologistName,
		LocalDate visitDate,
		String notes,
		Double gpsLat,
		Double gpsLng,
		boolean hasPdf,
		String pdfFileName,
		String pdfContentType,
		Instant createdAt,
		Instant updatedAt
) {

	public static FieldVisitResponse from(FieldVisit visit) {
		return new FieldVisitResponse(
				visit.getId(),
				visit.getMember() != null ? visit.getMember().getId() : null,
				visit.getMember() != null ? visit.getMember().getCompanyName() : null,
				visit.getGeologist() != null ? visit.getGeologist().getId() : null,
				fullName(visit.getGeologist()),
				visit.getVisitDate(),
				visit.getNotes(),
				visit.getGpsLat(),
				visit.getGpsLng(),
				visit.getPdfData() != null && visit.getPdfData().length > 0,
				visit.getPdfFileName(),
				visit.getPdfContentType(),
				visit.getCreatedAt(),
				visit.getUpdatedAt());
	}

	private static String fullName(User user) {
		if (user == null) {
			return null;
		}
		return (user.getFirstName() + " " + user.getLastName()).trim();
	}
}
