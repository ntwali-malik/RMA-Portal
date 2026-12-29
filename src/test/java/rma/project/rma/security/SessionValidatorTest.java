package rma.project.rma.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import rma.project.rma.entity.User;
import rma.project.rma.entity.UserRole;
import rma.project.rma.entity.UserStatus;
import rma.project.rma.repository.UserRepository;
import rma.project.rma.security.SessionValidator.SessionRejectedException;

/** Every request re-checks the account: status, role and password changes end old sessions. */
class SessionValidatorTest {

	private final UserRepository users = mock(UserRepository.class);
	private final SessionValidator validator = new SessionValidator(users);
	private final User user = new User();
	private final Instant issued = Instant.parse("2026-12-29T10:00:00Z");

	@BeforeEach
	void setUp() {
		user.setId(7L);
		user.setEmail("now@x.rw");
		user.setRole(UserRole.FINANCE);
		user.setStatus(UserStatus.ACTIVE);
		when(users.findById(7L)).thenReturn(Optional.of(user));
	}

	private JwtService.ParsedToken token(UserRole role, Instant at) {
		return new JwtService.ParsedToken(new UserPrincipal(7L, "old@x.rw", role, false), at);
	}

	@Test
	void activeAccountPassesWithCurrentDetails() {
		user.setMustChangePassword(true);
		UserPrincipal p = validator.check(token(UserRole.FINANCE, issued));
		assertThat(p.email()).isEqualTo("now@x.rw");
		assertThat(p.mustChangePassword()).isTrue();
	}

	@Test
	void deactivatedAccountIsRefusedAtOnce() {
		user.setStatus(UserStatus.INACTIVE);
		assertThatThrownBy(() -> validator.check(token(UserRole.FINANCE, issued)))
				.isInstanceOf(SessionRejectedException.class)
				.hasMessage("Account is not active");
	}

	@Test
	void changedRoleOrDeletedAccountIsRefused() {
		assertThatThrownBy(() -> validator.check(token(UserRole.ADMIN, issued)))
				.isInstanceOf(SessionRejectedException.class);
		when(users.findById(7L)).thenReturn(Optional.empty());
		assertThatThrownBy(() -> validator.check(token(UserRole.FINANCE, issued)))
				.isInstanceOf(SessionRejectedException.class);
	}

	@Test
	void tokensFromBeforeAPasswordChangeAreRefused() {
		user.setPasswordChangedAt(issued.plusSeconds(1));
		assertThatThrownBy(() -> validator.check(token(UserRole.FINANCE, issued)))
				.isInstanceOf(SessionRejectedException.class);
		// The token handed out with the new password (same second) still works.
		assertThat(validator.check(token(UserRole.FINANCE, issued.plusSeconds(1)))).isNotNull();
	}

	@Test
	void changePasswordHashRecordsTheTimeInWholeSeconds() {
		user.changePasswordHash("hash");
		assertThat(user.getPasswordHash()).isEqualTo("hash");
		assertThat(user.getPasswordChangedAt().getNano()).isZero();
	}
}
