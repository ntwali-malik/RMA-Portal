package rma.project.rma.service;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import rma.project.rma.config.AppProperties;
import rma.project.rma.controller.UsersAuthCompatController;
import rma.project.rma.entity.LoginOtpChallenge;
import rma.project.rma.entity.User;
import rma.project.rma.entity.UserRole;
import rma.project.rma.entity.UserStatus;
import rma.project.rma.exception.GlobalExceptionHandler;
import rma.project.rma.notification.LoginOtpNotificationService;
import rma.project.rma.notification.OtpDeliveryResult;
import rma.project.rma.repository.LoginOtpChallengeRepository;
import rma.project.rma.repository.UserRepository;
import rma.project.rma.security.JwtService;
import rma.project.rma.security.LoginAttemptLimiter;

/** Sign-in rules over HTTP, without a database or real email. */
class AuthServiceLoginTest {

	private final PasswordEncoder encoder = new BCryptPasswordEncoder(4);
	private final UserRepository users = mock(UserRepository.class);
	private final LoginOtpChallengeRepository challenges = mock(LoginOtpChallengeRepository.class);
	private final LoginOtpNotificationService mail = mock(LoginOtpNotificationService.class);
	private final JwtService jwt = mock(JwtService.class);
	private final LoginOtpChallenge challenge = new LoginOtpChallenge();
	private MockMvc mvc;

	@BeforeEach
	void setUp() {
		User user = new User();
		user.setId(1L);
		user.setEmail("a@x.rw");
		user.setRole(UserRole.ADMIN);
		user.setPasswordHash(encoder.encode("right-password"));
		challenge.setId(UUID.randomUUID());
		challenge.setUser(user);
		challenge.setEmailOtpHash(encoder.encode("123456"));
		challenge.setExpiresAt(Instant.now().plusSeconds(600));
		when(users.findByEmailIgnoreCase("a@x.rw")).thenReturn(Optional.of(user));
		when(challenges.findByIdFetchUser(challenge.getId())).thenReturn(Optional.of(challenge));
		when(mail.sendLoginOtp(anyString(), anyString(), anyInt())).thenReturn(new OtpDeliveryResult(true, false));
		when(jwt.createAccessToken(any())).thenReturn("token");
		AppProperties props = new AppProperties(null, new AppProperties.Otp(10, 6, false, 60), null, null);
		AuthService auth = new AuthService(users, challenges, encoder, jwt, props, mail, new LoginAttemptLimiter());
		mvc = MockMvcBuilders.standaloneSetup(new UsersAuthCompatController(auth, null, null, null))
				.setControllerAdvice(new GlobalExceptionHandler())
				.build();
	}

	@Test
	void wrongPasswordsLockTheEmailEvenForTheRightPassword() throws Exception {
		for (int i = 0; i < 4; i++) {
			login("a@x.rw", "wrong").andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("Invalid credentials"));
		}
		login("a@x.rw", "wrong").andExpect(status().isTooManyRequests()).andExpect(header().exists("Retry-After"));
		login("a@x.rw", "right-password").andExpect(status().isTooManyRequests());
		verify(mail, never()).sendLoginOtp(anyString(), anyString(), anyInt());
	}

	@Test
	void unknownEmailBehavesTheSame() throws Exception {
		for (int i = 0; i < 4; i++) {
			login("nobody@x.rw", "wrong").andExpect(status().isBadRequest());
		}
		login("nobody@x.rw", "wrong").andExpect(status().isTooManyRequests());
	}

	@Test
	void rightPasswordResetsTheCount() throws Exception {
		for (int round = 0; round < 3; round++) {
			for (int i = 0; i < 4; i++) {
				login("a@x.rw", "wrong").andExpect(status().isBadRequest());
			}
			login("a@x.rw", "right-password").andExpect(status().isOk()).andExpect(jsonPath("$.resendAfterSeconds").value(60));
		}
	}

	@Test
	void wrongCodesLockVerifyResendAndNewLogins() throws Exception {
		for (int i = 0; i < 4; i++) {
			verifyCode("000000").andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("Invalid OTP"));
		}
		verifyCode("000000").andExpect(status().isTooManyRequests());
		verifyCode("123456").andExpect(status().isTooManyRequests());
		resend().andExpect(status().isTooManyRequests());
		login("a@x.rw", "right-password").andExpect(status().isTooManyRequests());
	}

	@Test
	void rightCodeSignsIn() throws Exception {
		verifyCode("000000").andExpect(status().isBadRequest());
		verifyCode("123456").andExpect(status().isOk()).andExpect(jsonPath("$.accessToken").value("token"));
	}

	@Test
	void resendIsRefusedForAMinuteThenAllowed() throws Exception {
		resend().andExpect(status().isTooManyRequests());
		challenge.setExpiresAt(Instant.now().plusSeconds(600 - 61));
		resend().andExpect(status().isOk());
		resend().andExpect(status().isTooManyRequests());
		challenge.setExpiresAt(Instant.now().minusSeconds(5));
		resend().andExpect(status().isOk());
		verify(mail, times(2)).sendLoginOtp(eq("a@x.rw"), anyString(), eq(10));
	}

	@Test
	void inactiveAccountsGetAccountIsNotActive() throws Exception {
		for (UserStatus status : new UserStatus[] {UserStatus.INACTIVE, UserStatus.PENDING_APPROVAL, UserStatus.REJECTED}) {
			challenge.getUser().setStatus(status);
			login("a@x.rw", "right-password")
					.andExpect(status().isBadRequest())
					.andExpect(jsonPath("$.error").value("Account is not active"));
			// A wrong password must not reveal the account state
			login("a@x.rw", "wrong").andExpect(jsonPath("$.error").value("Invalid credentials"));
			login("a@x.rw", "right-password");
		}
		verify(mail, never()).sendLoginOtp(anyString(), anyString(), anyInt());
	}

	private ResultActions login(String email, String password) throws Exception {
		return send("login", "{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}");
	}

	private ResultActions verifyCode(String code) throws Exception {
		return send("login/verify", "{\"challengeId\":\"" + challenge.getId() + "\",\"otp\":\"" + code + "\"}");
	}

	private ResultActions resend() throws Exception {
		return send("login/resend", "{\"challengeId\":\"" + challenge.getId() + "\"}");
	}

	private ResultActions send(String path, String json) throws Exception {
		return mvc.perform(post("/api/users/" + path).contentType(MediaType.APPLICATION_JSON).content(json));
	}
}
