package rma.project.rma.dto;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import rma.project.rma.entity.MiningIncident;
import rma.project.rma.entity.User;

public record MiningIncidentResponse(
		Long id,
		Long memberId,
		String memberName,
		Long staffId,
		String staffName,
		LocalDate incidentDate,
		LocalTime incidentTime,
		String incidentType,
		String severity,
		String shift,
		String workArea,
		String province,
		String district,
		String sector,
		String cell,
		String village,
		Integer personsInjured,
		Integer fatalities,
		String injuredPersonNames,
		String deceasedPersonNames,
		String equipmentInvolved,
		String immediateCause,
		String correctiveActions,
		boolean operationsSuspended,
		String investigationStatus,
		String notes,
		Instant createdAt,
		Instant updatedAt
) {

	public static MiningIncidentResponse from(MiningIncident incident) {
		return new MiningIncidentResponse(
				incident.getId(),
				incident.getMember() != null ? incident.getMember().getId() : null,
				incident.getMember() != null ? incident.getMember().getCompanyName() : null,
				incident.getStaff() != null ? incident.getStaff().getId() : null,
				fullName(incident.getStaff()),
				incident.getIncidentDate(),
				incident.getIncidentTime(),
				incident.getIncidentType(),
				incident.getSeverity(),
				incident.getShift(),
				incident.getWorkArea(),
				incident.getProvince(),
				incident.getDistrict(),
				incident.getSector(),
				incident.getCell(),
				incident.getVillage(),
				incident.getPersonsInjured(),
				incident.getFatalities(),
				incident.getInjuredPersonNames(),
				incident.getDeceasedPersonNames(),
				incident.getEquipmentInvolved(),
				incident.getImmediateCause(),
				incident.getCorrectiveActions(),
				incident.isOperationsSuspended(),
				incident.getInvestigationStatus(),
				incident.getNotes(),
				incident.getCreatedAt(),
				incident.getUpdatedAt());
	}

	private static String fullName(User user) {
		if (user == null) {
			return null;
		}
		return (user.getFirstName() + " " + user.getLastName()).trim();
	}
}
