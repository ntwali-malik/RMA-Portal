package rma.project.rma.service;

import java.time.Instant;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import rma.project.rma.config.AppProperties;
import rma.project.rma.dto.ForgotPasswordRequest;
import rma.project.rma.dto.MessageResponse;
import rma.project.rma.dto.PasswordResetTokenStatusResponse;
import rma.project.rma.dto.ResetPasswordRequest;
import rma.project.rma.entity.PasswordResetToken;
import rma.project.rma.entity.User;
import rma.project.rma.entity.UserStatus;
import rma.project.rma.notification.PasswordResetNotificationService;
import rma.project.rma.repository.PasswordResetTokenRepository;
import rma.project.rma.repository.UserRepository;
import rma.project.rma.security.LoginAttemptLimiter;

@Service
@RequiredArgsConstructor
public class PasswordResetService {

	private static final String REQUEST_ACK_MESSAGE =
			"If an account exists with that email, we sent password reset instructions.";

	private final UserRepository userRepository;
	private final PasswordResetTokenRepository passwordResetTokenRepository;
	private final PasswordEncoder passwordEncoder;
	private final AppProperties appProperties;
	private final PasswordResetNotificationService passwordResetNotificationService;
	private final LoginAttemptLimiter loginAttemptLimiter;

	@Transactional
	public MessageResponse requestReset(ForgotPasswordRequest request) {
		String email = request.email().trim().toLowerCase();
		if (loginAttemptLimiter.allowResetEmail(email)) {
			userRepository.findByEmailIgnoreCase(email).ifPresent(this::issueResetTokenIfActive);
		}
		return new MessageResponse(REQUEST_ACK_MESSAGE);
	}

	@Transactional(readOnly = true)
	public PasswordResetTokenStatusResponse validateToken(UUID token) {
		return passwordResetTokenRepository
				.findByIdFetchUser(token)
				.map(t -> new PasswordResetTokenStatusResponse(isTokenUsable(t)))
				.orElseGet(() -> new PasswordResetTokenStatusResponse(false));
	}

	@Transactional
	public MessageResponse resetPassword(ResetPasswordRequest request) {
		PasswordResetToken token = loadToken(request.token());
		if (!isTokenUsable(token)) {
			throw new IllegalArgumentException("Invalid or expired password reset link");
		}

		User user = token.getUser();
		if (user.getStatus() != UserStatus.ACTIVE) {
			throw new IllegalArgumentException("Account is not active");
		}
		if (passwordEncoder.matches(request.newPassword(), user.getPasswordHash())) {
			throw new IllegalArgumentException("New password must be different from the current password");
		}

		user.changePasswordHash(passwordEncoder.encode(request.newPassword()));
		user.setMustChangePassword(false);
		userRepository.save(user);

		token.setConsumed(true);
		passwordResetTokenRepository.save(token);
		loginAttemptLimiter.succeeded(LoginAttemptLimiter.Kind.PASSWORD, user.getEmail());

		return new MessageResponse("Your password has been updated. You can sign in now.");
	}

	private void issueResetTokenIfActive(User user) {
		if (user.getStatus() != UserStatus.ACTIVE) {
			return;
		}

		passwordResetTokenRepository.markConsumedForUser(user.getId());

		int ttlMinutes = Math.max(5, appProperties.passwordReset().ttlMinutes());
		PasswordResetToken token = new PasswordResetToken();
		token.setId(UUID.randomUUID());
		token.setUser(user);
		token.setExpiresAt(Instant.now().plusSeconds(ttlMinutes * 60L));
		token.setConsumed(false);
		passwordResetTokenRepository.save(token);

		passwordResetNotificationService.sendResetLink(user.getEmail(), token.getId(), ttlMinutes);
	}

	private PasswordResetToken loadToken(UUID tokenId) {
		return passwordResetTokenRepository
				.findByIdFetchUser(tokenId)
				.orElseThrow(() -> new IllegalArgumentException("Invalid or expired password reset link"));
	}

	private static boolean isTokenUsable(PasswordResetToken token) {
		return token != null && !token.isConsumed() && Instant.now().isBefore(token.getExpiresAt());
	}
}
