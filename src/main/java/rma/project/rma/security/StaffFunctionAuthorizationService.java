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
		return staffFunctionOf(authentication) == StaffFunction.RECOVERY_OFFICER;
	}

	/** Staff who may add and edit members: Mine Engineers and Recovery Officers. */
	public boolean isMemberEditor(Authentication authentication) {
		return isMemberEditorFunction(staffFunctionOf(authentication));
	}

	public boolean isMemberEditor(UserPrincipal principal) {
		return isMemberEditorFunction(staffFunctionOf(principal));
	}

	private static boolean isMemberEditorFunction(StaffFunction function) {
		return function == StaffFunction.MINE_ENGINEER || function == StaffFunction.RECOVERY_OFFICER;
	}

	private StaffFunction staffFunctionOf(Authentication authentication) {
		if (authentication == null || !(authentication.getPrincipal() instanceof UserPrincipal principal)) {
			return null;
		}
		return staffFunctionOf(principal);
	}

	private StaffFunction staffFunctionOf(UserPrincipal principal) {
		if (principal == null || principal.role() != UserRole.STAFF) {
			return null;
		}
		User user = userRepository.findById(principal.id()).orElse(null);
		return user != null ? user.getStaffFunction() : null;
	}
}
