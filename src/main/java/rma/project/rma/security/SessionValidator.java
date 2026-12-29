package rma.project.rma.security;

import java.time.Instant;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import rma.project.rma.entity.User;
import rma.project.rma.entity.UserStatus;
import rma.project.rma.repository.UserRepository;

/**
 * Checks a signed-in token against the account as it is now, on every request:
 * the account must still exist and be active, keep the same role, and the password
 * must not have changed since the token was issued.
 */
@Component
@RequiredArgsConstructor
public class SessionValidator {

	static final String SESSION_ENDED = "Your session has ended. Please sign in again.";
	static final String NOT_ACTIVE = "Account is not active";

	private final UserRepository userRepository;

	/** Returns the principal built from the current account, or throws {@link SessionRejectedException}. */
	public UserPrincipal check(JwtService.ParsedToken token) {
		UserPrincipal claimed = token.principal();
		User user = userRepository.findById(claimed.id()).orElseThrow(() -> new SessionRejectedException(SESSION_ENDED));
		if (user.getStatus() != UserStatus.ACTIVE) {
			throw new SessionRejectedException(NOT_ACTIVE);
		}
		if (user.getRole() != claimed.role()) {
			throw new SessionRejectedException(SESSION_ENDED);
		}
		Instant changedAt = user.getPasswordChangedAt();
		Instant issuedAt = token.issuedAt();
		if (changedAt != null && (issuedAt == null || issuedAt.isBefore(changedAt))) {
			throw new SessionRejectedException(SESSION_ENDED);
		}
		return new UserPrincipal(user.getId(), user.getEmail(), user.getRole(), user.isMustChangePassword());
	}

	public static class SessionRejectedException extends RuntimeException {
		public SessionRejectedException(String message) {
			super(message);
		}
	}
}
