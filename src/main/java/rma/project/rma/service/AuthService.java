package rma.project.rma.service;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import rma.project.rma.config.AppProperties;
import rma.project.rma.dto.AuthResponse;
import rma.project.rma.dto.LoginChallengeResponse;
import rma.project.rma.dto.LoginRequest;
import rma.project.rma.dto.LoginVerifyRequest;
import rma.project.rma.dto.SignupRequest;
import rma.project.rma.dto.UserResponse;
import rma.project.rma.entity.LoginOtpChallenge;
import rma.project.rma.entity.User;
import rma.project.rma.entity.UserRole;
import rma.project.rma.entity.UserStatus;
import rma.project.rma.exception.TooManyAttemptsException;
import rma.project.rma.notification.LoginOtpNotificationService;
import rma.project.rma.notification.OtpDeliveryResult;
import rma.project.rma.repository.LoginOtpChallengeRepository;
import rma.project.rma.repository.UserRepository;
import rma.project.rma.security.JwtService;
import rma.project.rma.security.LoginAttemptLimiter;
import rma.project.rma.security.LoginAttemptLimiter.Kind;

@Service
@RequiredArgsConstructor
public class AuthService {

	private static final SecureRandom RANDOM = new SecureRandom();

	private final UserRepository userRepository;
	private final LoginOtpChallengeRepository loginOtpChallengeRepository;
	private final PasswordEncoder passwordEncoder;
	private final JwtService jwtService;
	private final AppProperties appProperties;
	private final LoginOtpNotificationService loginOtpNotificationService;
	private final LoginAttemptLimiter loginAttemptLimiter;

	@Transactional
	public AuthResponse signup(SignupRequest request) {
		if (userRepository.existsByEmailIgnoreCase(request.email())) {
			throw new IllegalArgumentException("Email already registered");
		}
		User user = new User();
		user.setFirstName(request.firstName());
		user.setLastName(request.lastName());
		user.setEmail(request.email().trim().toLowerCase());
		user.setPhone(request.phone().trim());
		user.setPasswordHash(passwordEncoder.encode(request.password()));
		user.setRole(UserRole.MTRADER);
		user.setStatus(UserStatus.ACTIVE);
		user.setMustChangePassword(false);
		userRepository.save(user);
		String token = jwtService.createAccessToken(user);
		return new AuthResponse(token, UserResponse.from(user));
	}

	@Transactional
	public LoginChallengeResponse initiateLogin(LoginRequest request) {
		String email = request.email().trim().toLowerCase();
		loginAttemptLimiter.begin(Kind.PASSWORD, email);
		User user = userRepository.findByEmailIgnoreCase(email).orElse(null);
		if (user == null || !passwordEncoder.matches(request.password(), user.getPasswordHash())) {
			loginAttemptLimiter.assertNotLocked(Kind.PASSWORD, email);
			throw new IllegalArgumentException("Invalid credentials");
		}
		loginAttemptLimiter.succeeded(Kind.PASSWORD, email);
		loginAttemptLimiter.assertNotLocked(Kind.CODE, email);
		if (user.getStatus() != UserStatus.ACTIVE) {
			throw new IllegalArgumentException("Account is not active");
		}

		loginOtpChallengeRepository.markConsumedForUser(user.getId());

		int ttlMinutes = appProperties.otp().ttlMinutes();
		int length = Math.max(4, Math.min(12, appProperties.otp().length()));
		String otp = randomDigits(length);
		String otpHash = passwordEncoder.encode(otp);

		LoginOtpChallenge challenge = new LoginOtpChallenge();
		challenge.setId(UUID.randomUUID());
		challenge.setUser(user);
		challenge.setEmailOtpHash(otpHash);
		challenge.setPhoneOtpHash(otpHash);
		challenge.setExpiresAt(Instant.now().plusSeconds(ttlMinutes * 60L));
		challenge.setConsumed(false);
		loginOtpChallengeRepository.save(challenge);

		OtpDeliveryResult delivery = loginOtpNotificationService.sendLoginOtp(user.getEmail(), otp, ttlMinutes);

		int expiresInSeconds = ttlMinutes * 60;
		String message = delivery.userMessage();
		return new LoginChallengeResponse(
				challenge.getId(),
				expiresInSeconds,
				appProperties.otp().resendCooldownSeconds(),
				message);
	}

	@Transactional
	public LoginChallengeResponse resendLoginOtp(UUID challengeId) {
		LoginOtpChallenge challenge = loginOtpChallengeRepository
				.findByIdFetchUser(challengeId)
				.orElseThrow(() -> new IllegalArgumentException(
						"Login session expired. Please go back and sign in again to receive a new code."));
		if (challenge.isConsumed()) {
			throw new IllegalArgumentException(
					"This verification session is no longer valid. Please sign in again to receive a new code.");
		}
		User user = challenge.getUser();
		if (user.getStatus() != UserStatus.ACTIVE) {
			throw new IllegalArgumentException("Account is not active");
		}
		loginAttemptLimiter.assertNotLocked(Kind.CODE, user.getEmail());

		int ttlMinutes = appProperties.otp().ttlMinutes();
		assertResendCooldownPassed(challenge, ttlMinutes);
		int length = Math.max(4, Math.min(12, appProperties.otp().length()));
		String otp = randomDigits(length);
		String otpHash = passwordEncoder.encode(otp);

		challenge.setEmailOtpHash(otpHash);
		challenge.setPhoneOtpHash(otpHash);
		challenge.setExpiresAt(Instant.now().plusSeconds(ttlMinutes * 60L));
		loginOtpChallengeRepository.save(challenge);

		OtpDeliveryResult delivery = loginOtpNotificationService.sendLoginOtp(user.getEmail(), otp, ttlMinutes);

		int expiresInSeconds = ttlMinutes * 60;
		return new LoginChallengeResponse(
				challenge.getId(),
				expiresInSeconds,
				appProperties.otp().resendCooldownSeconds(),
				delivery.userMessage());
	}

	@Transactional
	public AuthResponse verifyLogin(LoginVerifyRequest request) {
		LoginOtpChallenge challenge = loginOtpChallengeRepository
				.findByIdFetchUser(request.challengeId())
				.orElseThrow(() -> new IllegalArgumentException("Invalid or expired login challenge"));
		if (challenge.isConsumed()) {
			throw new IllegalArgumentException("This login challenge was already used");
		}
		if (Instant.now().isAfter(challenge.getExpiresAt())) {
			throw new IllegalArgumentException("Login challenge has expired");
		}
		String email = challenge.getUser().getEmail();
		loginAttemptLimiter.begin(Kind.CODE, email);
		String otp = request.otp().trim();
		if (!passwordEncoder.matches(otp, challenge.getEmailOtpHash())) {
			loginAttemptLimiter.assertNotLocked(Kind.CODE, email);
			throw new IllegalArgumentException("Invalid OTP");
		}
		loginAttemptLimiter.succeeded(Kind.CODE, email);
		challenge.setConsumed(true);
		User user = challenge.getUser();
		if (user.getStatus() != UserStatus.ACTIVE) {
			throw new IllegalArgumentException("Account is not active");
		}
		String token = jwtService.createAccessToken(user);
		return new AuthResponse(token, UserResponse.from(user));
	}

	/** Every send sets the expiry to {@code now + ttl}, so the last send time is the expiry minus the ttl. */
	private void assertResendCooldownPassed(LoginOtpChallenge challenge, int ttlMinutes) {
		Instant allowedAt = challenge.getExpiresAt()
				.minusSeconds(ttlMinutes * 60L)
				.plusSeconds(appProperties.otp().resendCooldownSeconds());
		long waitSeconds = Duration.between(Instant.now(), allowedAt).toSeconds() + 1;
		if (Instant.now().isBefore(allowedAt)) {
			throw new TooManyAttemptsException(
					"Please wait " + waitSeconds + " seconds before requesting a new code.", waitSeconds);
		}
	}

	private static String randomDigits(int length) {
		StringBuilder sb = new StringBuilder(length);
		for (int i = 0; i < length; i++) {
			sb.append(RANDOM.nextInt(10));
		}
		return sb.toString();
	}
}
