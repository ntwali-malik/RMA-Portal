package rma.project.rma.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import rma.project.rma.dto.UpdateUserRequest;
import rma.project.rma.entity.User;
import rma.project.rma.entity.UserRole;
import rma.project.rma.repository.UserRepository;
import rma.project.rma.security.UserPrincipal;

/** People editing their own profile cannot change the email (company link) or set a password without the old one. */
class UserSelfUpdateTest {

	private final UserRepository users = mock(UserRepository.class);
	private final UserCrudService service = new UserCrudService(users, new BCryptPasswordEncoder(4));
	private final UserPrincipal self = new UserPrincipal(5L, "me@x.rw", UserRole.MTRADER, false);
	private final User user = new User();

	@BeforeEach
	void setUp() {
		user.setId(5L);
		user.setEmail("me@x.rw");
		user.setRole(UserRole.MTRADER);
		user.setPasswordHash("old");
		when(users.findById(5L)).thenReturn(Optional.of(user));
	}

	private static UpdateUserRequest request(String email, String password) {
		return new UpdateUserRequest("New", null, email, null, password, null, null, null, null, null);
	}

	@Test
	void selfCannotChangeEmailOrPassword() {
		assertThatThrownBy(() -> service.update(5L, request("big-trader@x.rw", null), self))
				.isInstanceOf(AccessDeniedException.class);
		assertThatThrownBy(() -> service.update(5L, request(null, "new-password-1"), self))
				.isInstanceOf(AccessDeniedException.class);
		assertThat(user.getEmail()).isEqualTo("me@x.rw");
		assertThat(user.getPasswordHash()).isEqualTo("old");
	}

	@Test
	void selfCanStillEditNameAndResendSameEmail() {
		service.update(5L, request(" ME@x.rw ", null), self);
		assertThat(user.getFirstName()).isEqualTo("New");
		assertThat(user.getEmail()).isEqualTo("me@x.rw");
	}

	@Test
	void adminChangingAPasswordEndsOldSessions() {
		UserPrincipal admin = new UserPrincipal(1L, "a@x.rw", UserRole.ADMIN, false);
		service.update(5L, request(null, "new-password-1"), admin);
		assertThat(user.getPasswordChangedAt()).isNotNull();
		assertThat(user.isMustChangePassword()).isTrue();
	}
}
