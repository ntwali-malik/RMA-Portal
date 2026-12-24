package rma.project.rma.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import rma.project.rma.entity.StaffFunction;
import rma.project.rma.entity.UserRole;
import rma.project.rma.entity.UserStatus;

public record CreateUserRequest(
		@NotBlank @Size(max = 100) String firstName,
		@NotBlank @Size(max = 100) String lastName,
		@NotBlank @Email @Size(max = 255) String email,
		@Pattern(regexp = FieldFormats.PHONE, message = FieldFormats.PHONE_MESSAGE) String phone,
		@NotBlank @Size(min = 8, max = 128) String password,
		@NotNull UserRole role,
		UserStatus status,
		StaffFunction staffFunction,
		@Size(max = 100) String assignedProvince,
		@Size(max = 100) String assignedDistrict
) {}
