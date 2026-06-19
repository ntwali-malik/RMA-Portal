package rma.project.rma.dto;

import java.time.Instant;
import rma.project.rma.entity.StaffFunction;
import rma.project.rma.entity.User;
import rma.project.rma.entity.UserRole;
import rma.project.rma.entity.UserStatus;

public record UserResponse(
		Long id,
		String firstName,
		String lastName,
		String email,
		String phone,
		UserRole role,
		UserStatus status,
		StaffFunction staffFunction,
		String assignedProvince,
		String assignedDistrict,
		boolean mustChangePassword,
		Instant createdAt,
		Instant updatedAt
) {

	public static UserResponse from(User user) {
		return new UserResponse(
				user.getId(),
				user.getFirstName(),
				user.getLastName(),
				user.getEmail(),
				user.getPhone(),
				user.getRole(),
				user.getStatus(),
				user.getStaffFunction(),
				user.getAssignedProvince(),
				user.getAssignedDistrict(),
				user.isMustChangePassword(),
				user.getCreatedAt(),
				user.getUpdatedAt());
	}
}
