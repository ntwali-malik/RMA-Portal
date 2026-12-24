package rma.project.rma.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.Set;
import rma.project.rma.entity.MemberStatus;
import rma.project.rma.entity.MemberType;
import rma.project.rma.entity.MiningCategory;

public record CreateMemberRequest(
		@NotBlank @Size(max = 200) String companyName,
		@NotBlank @Pattern(regexp = FieldFormats.TIN, message = FieldFormats.TIN_MESSAGE) String tinNumber,
		@Size(max = 64) String miningLicenseNumber,
		LocalDate miningLicenseExpiry,
		MiningCategory miningCategory,
		@Size(max = 64) String traderLicenseNumber,
		LocalDate traderLicenseExpiry,
		@NotBlank @Size(max = 100) String district,
		@Size(max = 100) String province,
		@Size(max = 100) String sector,
		@Size(max = 100) String cell,
		@Size(max = 100) String village,
		@NotBlank @Size(max = 150) String representativeName,
		@Size(max = 150) String mineManager,
		@Pattern(regexp = FieldFormats.PHONE, message = FieldFormats.PHONE_MESSAGE) @Size(max = 50) String mineManagerPhone,
		@Size(max = 150) String mineEngineer,
		@Pattern(regexp = FieldFormats.PHONE, message = FieldFormats.PHONE_MESSAGE) @Size(max = 50) String mineEngineerPhone,
		@Size(max = 150) String environmentalist,
		@Pattern(regexp = FieldFormats.PHONE, message = FieldFormats.PHONE_MESSAGE) @Size(max = 50) String environmentalistPhone,
		@Size(max = 150) String geologist,
		@Pattern(regexp = FieldFormats.PHONE, message = FieldFormats.PHONE_MESSAGE) @Size(max = 50) String geologistPhone,
		@Size(max = 150) String operationsManager,
		@Pattern(regexp = FieldFormats.PHONE, message = FieldFormats.PHONE_MESSAGE) @Size(max = 50) String operationsManagerContact,
		@Size(max = 150) String chiefFinanceOfficer,
		@Pattern(regexp = FieldFormats.PHONE, message = FieldFormats.PHONE_MESSAGE) @Size(max = 50) String chiefFinanceOfficerContact,
		@NotBlank @Pattern(regexp = FieldFormats.PHONE, message = FieldFormats.PHONE_MESSAGE) String phone,
		@NotBlank @Email @Size(max = 255) String email,
		@NotEmpty Set<MemberType> roles,
		MemberStatus status
) {}
