package rma.project.rma.security;

import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Component;
import rma.project.rma.entity.StaffFunction;
import rma.project.rma.entity.User;
import rma.project.rma.entity.UserRole;
import rma.project.rma.repository.UserRepository;

@Component("staffFunctionAuth")
@RequiredArgsConstructor
public class StaffFunctionAuthorizationService {

	private final UserRepository userRepository;

	public boolean isRecoveryOfficer(Authentication authentication) {
		if (authentication == null || !(authentication.getPrincipal() instanceof UserPrincipal principal)) {
			return false;
		}
		if (principal.role() != UserRole.STAFF) {
			return false;
		}
		User user = userRepository.findById(principal.id()).orElse(null);
		return user != null && user.getStaffFunction() == StaffFunction.RECOVERY_OFFICER;
	}
}
