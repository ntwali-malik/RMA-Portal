package rma.project.rma.dto;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Set;
import rma.project.rma.entity.Member;
import rma.project.rma.entity.MemberStatus;
import rma.project.rma.entity.MemberType;
import rma.project.rma.entity.MiningCategory;

public record MemberResponse(
		Long id,
		String companyName,
		String tinNumber,
		String miningLicenseNumber,
		LocalDate miningLicenseExpiry,
		MiningCategory miningCategory,
		String traderLicenseNumber,
		LocalDate traderLicenseExpiry,
		String district,
		String province,
		String sector,
		String cell,
		String village,
		String representativeName,
		String mineManager,
		String mineManagerPhone,
		String mineEngineer,
		String mineEngineerPhone,
		String environmentalist,
		String environmentalistPhone,
		String geologist,
		String geologistPhone,
		String operationsManager,
		String operationsManagerContact,
		String chiefFinanceOfficer,
		String chiefFinanceOfficerContact,
		String phone,
		String email,
		Set<MemberType> roles,
		MemberStatus status,
		Instant createdAt,
		Instant updatedAt
) {

	/** Directory view for other companies: name, type and area only, no contacts, TIN or licences. */
	public static MemberResponse directory(Member m) {
		return new MemberResponse(
				m.getId(),
				m.getCompanyName(),
				null, null, null,
				m.getMiningCategory(),
				null, null,
				m.getDistrict(),
				m.getProvince(),
				null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null,
				null, null,
				m.getRoles() != null ? Set.copyOf(m.getRoles()) : Set.of(),
				m.getStatus(),
				null, null);
	}

	public static MemberResponse from(Member m) {
		return new MemberResponse(
				m.getId(),
				m.getCompanyName(),
				m.getTinNumber(),
				m.getMiningLicenseNumber(),
				m.getMiningLicenseExpiry(),
				m.getMiningCategory(),
				m.getTraderLicenseNumber(),
				m.getTraderLicenseExpiry(),
				m.getDistrict(),
				m.getProvince(),
				m.getSector(),
				m.getCell(),
				m.getVillage(),
				m.getRepresentativeName(),
				m.getMineManager(),
				m.getMineManagerPhone(),
				m.getMineEngineer(),
				m.getMineEngineerPhone(),
				m.getEnvironmentalist(),
				m.getEnvironmentalistPhone(),
				m.getGeologist(),
				m.getGeologistPhone(),
				m.getOperationsManager(),
				m.getOperationsManagerContact(),
				m.getChiefFinanceOfficer(),
				m.getChiefFinanceOfficerContact(),
				m.getPhone(),
				m.getEmail(),
				m.getRoles() != null ? Set.copyOf(m.getRoles()) : Set.of(),
				m.getStatus(),
				m.getCreatedAt(),
				m.getUpdatedAt());
	}
}
