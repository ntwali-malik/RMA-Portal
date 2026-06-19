package rma.project.rma.security;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

@Component("userAuth")
public class UserAuthorizationService {

	public boolean isSelf(Long userId) {
		Authentication auth = SecurityContextHolder.getContext().getAuthentication();
		if (auth == null || !(auth.getPrincipal() instanceof UserPrincipal p)) {
			return false;
		}
		return p.id().equals(userId);
	}
}
