package rma.project.rma.service;

import java.security.SecureRandom;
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
import rma.project.rma.notification.LoginOtpNotificationService;
import rma.project.rma.notification.OtpDeliveryResult;
import rma.project.rma.repository.LoginOtpChallengeRepository;
import rma.project.rma.repository.UserRepository;
import rma.project.rma.security.JwtService;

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
		User user = userRepository
				.findByEmailIgnoreCase(request.email().trim().toLowerCase())
				.orElseThrow(() -> new IllegalArgumentException("Invalid credentials"));
		if (!passwordEncoder.matches(request.password(), user.getPasswordHash())) {
			throw new IllegalArgumentException("Invalid credentials");
		}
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

		OtpDeliveryResult delivery = loginOtpNotificationService.sendLoginOtps(
				user.getEmail(), user.getPhone(), otp, ttlMinutes);

		int expiresInSeconds = ttlMinutes * 60;
		String message = delivery.userMessage();
		return new LoginChallengeResponse(
				challenge.getId(),
				expiresInSeconds,
				message);
	}

	@Transactional
	public LoginChallengeResponse resendLoginOtp(UUID challengeId) {
		LoginOtpChallenge challenge = loginOtpChallengeRepository
				.findByIdFetchUser(challengeId)
				.orElseThrow(() -> new IllegalArgumentException("Invalid or expired login challenge"));
		if (challenge.isConsumed()) {
			throw new IllegalArgumentException("This login challenge was already used");
		}
		User user = challenge.getUser();
		if (user.getStatus() != UserStatus.ACTIVE) {
			throw new IllegalArgumentException("Account is not active");
		}

		int ttlMinutes = appProperties.otp().ttlMinutes();
		int length = Math.max(4, Math.min(12, appProperties.otp().length()));
		String otp = randomDigits(length);
		String otpHash = passwordEncoder.encode(otp);

		challenge.setEmailOtpHash(otpHash);
		challenge.setPhoneOtpHash(otpHash);
		challenge.setExpiresAt(Instant.now().plusSeconds(ttlMinutes * 60L));
		loginOtpChallengeRepository.save(challenge);

		OtpDeliveryResult delivery = loginOtpNotificationService.sendLoginOtps(
				user.getEmail(), user.getPhone(), otp, ttlMinutes);

		int expiresInSeconds = ttlMinutes * 60;
		return new LoginChallengeResponse(
				challenge.getId(),
				expiresInSeconds,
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
		String otp = request.otp().trim();
		boolean matchesEmail = passwordEncoder.matches(otp, challenge.getEmailOtpHash());
		boolean matchesPhone = passwordEncoder.matches(otp, challenge.getPhoneOtpHash());
		if (!matchesEmail && !matchesPhone) {
			throw new IllegalArgumentException("Invalid OTP");
		}
		challenge.setConsumed(true);
		User user = challenge.getUser();
		if (user.getStatus() != UserStatus.ACTIVE) {
			throw new IllegalArgumentException("Account is not active");
		}
		String token = jwtService.createAccessToken(user);
		return new AuthResponse(token, UserResponse.from(user));
	}

	private static String randomDigits(int length) {
		StringBuilder sb = new StringBuilder(length);
		for (int i = 0; i < length; i++) {
			sb.append(RANDOM.nextInt(10));
		}
		return sb.toString();
	}
}
