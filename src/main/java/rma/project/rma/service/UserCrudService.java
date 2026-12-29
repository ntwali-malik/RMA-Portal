package rma.project.rma.service;

import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import rma.project.rma.dto.ChangePasswordRequest;
import rma.project.rma.dto.CreateUserRequest;
import rma.project.rma.dto.UpdateUserRequest;
import rma.project.rma.dto.UserResponse;
import rma.project.rma.entity.User;
import rma.project.rma.entity.UserRole;
import rma.project.rma.entity.UserStatus;
import rma.project.rma.entity.StaffFunction;
import rma.project.rma.repository.UserRepository;
import rma.project.rma.security.UserPrincipal;

@Service
@RequiredArgsConstructor
public class UserCrudService {

	private final UserRepository userRepository;
	private final PasswordEncoder passwordEncoder;

	@Transactional(readOnly = true)
	public List<UserResponse> listAll() {
		return userRepository.findAll().stream().map(UserResponse::from).toList();
	}

	@Transactional(readOnly = true)
	public UserResponse getById(Long id, UserPrincipal current) {
		User user = userRepository.findById(id).orElseThrow(() -> new IllegalArgumentException("User not found"));
		if (current.role() != UserRole.ADMIN && !current.id().equals(id)) {
			throw new AccessDeniedException("Not allowed to view this user");
		}
		return UserResponse.from(user);
	}

	@Transactional
	public UserResponse create(CreateUserRequest request) {
		if (userRepository.existsByEmailIgnoreCase(request.email())) {
			throw new IllegalArgumentException("Email already registered");
		}
		User user = new User();
		user.setFirstName(request.firstName());
		user.setLastName(request.lastName());
		user.setEmail(request.email().trim().toLowerCase());
		if (StringUtils.hasText(request.phone())) {
			user.setPhone(request.phone().trim());
		}
		user.changePasswordHash(passwordEncoder.encode(request.password()));
		user.setRole(request.role());
		user.setStatus(request.status() != null ? request.status() : UserStatus.ACTIVE);
		user.setMustChangePassword(true);
		applyStaffAssignment(user, request.role(), request.staffFunction(), request.assignedProvince(),
				request.assignedDistrict());
		userRepository.save(user);
		return UserResponse.from(user);
	}

	@Transactional
	public UserResponse update(Long id, UpdateUserRequest request, UserPrincipal current) {
		boolean admin = current.role() == UserRole.ADMIN;
		if (!admin && !current.id().equals(id)) {
			throw new AccessDeniedException("Not allowed to update this user");
		}
		if (!admin && (request.role() != null || request.status() != null)) {
			throw new AccessDeniedException("Only administrators can change role or status");
		}
		User user = userRepository.findById(id).orElseThrow(() -> new IllegalArgumentException("User not found"));
		if (!admin && StringUtils.hasText(request.email()) && !request.email().trim().equalsIgnoreCase(user.getEmail())) {
			throw new AccessDeniedException("Only administrators can change an email address");
		}
		if (!admin && StringUtils.hasText(request.password())) {
			throw new AccessDeniedException("Use Change password to set a new password");
		}

		if (StringUtils.hasText(request.firstName())) {
			user.setFirstName(request.firstName());
		}
		if (StringUtils.hasText(request.lastName())) {
			user.setLastName(request.lastName());
		}
		if (StringUtils.hasText(request.email())) {
			String email = request.email().trim().toLowerCase();
			if (!email.equalsIgnoreCase(user.getEmail()) && userRepository.existsByEmailIgnoreCase(email)) {
				throw new IllegalArgumentException("Email already in use");
			}
			user.setEmail(email);
		}
		if (StringUtils.hasText(request.phone())) {
			user.setPhone(request.phone().trim());
		}
		if (StringUtils.hasText(request.password())) {
			user.changePasswordHash(passwordEncoder.encode(request.password()));
			user.setMustChangePassword(true);
		}
		if (admin && request.role() != null) {
			user.setRole(request.role());
		}
		if (admin && request.status() != null) {
			user.setStatus(request.status());
		}
		if (admin && (request.role() != null || request.staffFunction() != null
				|| request.assignedProvince() != null || request.assignedDistrict() != null)) {
			UserRole effectiveRole = user.getRole();
			StaffFunction effectiveFunction = request.staffFunction() != null
					? request.staffFunction()
					: user.getStaffFunction();
			String effectiveProvince = request.assignedProvince() != null
					? request.assignedProvince()
					: user.getAssignedProvince();
			String effectiveDistrict = request.assignedDistrict() != null
					? request.assignedDistrict()
					: user.getAssignedDistrict();
			applyStaffAssignment(user, effectiveRole, effectiveFunction, effectiveProvince, effectiveDistrict);
		}
		return UserResponse.from(user);
	}

	private void applyStaffAssignment(User user, UserRole role, StaffFunction staffFunction, String assignedProvince,
			String assignedDistrict) {
		if (role != UserRole.STAFF) {
			user.setStaffFunction(null);
			user.setAssignedProvince(null);
			user.setAssignedDistrict(null);
			return;
		}
		user.setStaffFunction(staffFunction);
		user.setAssignedProvince(trimOrNull(assignedProvince));
		user.setAssignedDistrict(trimOrNull(assignedDistrict));
	}

	private static String trimOrNull(String value) {
		if (!StringUtils.hasText(value)) {
			return null;
		}
		return value.trim();
	}

	@Transactional
	public User changeOwnPassword(ChangePasswordRequest request, UserPrincipal current) {
		User user = userRepository.findById(current.id()).orElseThrow(() -> new IllegalArgumentException("User not found"));
		if (!passwordEncoder.matches(request.currentPassword(), user.getPasswordHash())) {
			throw new IllegalArgumentException("Current password is incorrect");
		}
		if (passwordEncoder.matches(request.newPassword(), user.getPasswordHash())) {
			throw new IllegalArgumentException("New password must be different from the current password");
		}
		user.changePasswordHash(passwordEncoder.encode(request.newPassword()));
		user.setMustChangePassword(false);
		return userRepository.save(user);
	}

	@Transactional
	public void delete(Long id) {
		if (!userRepository.existsById(id)) {
			throw new IllegalArgumentException("User not found");
		}
		userRepository.deleteById(id);
	}
}
