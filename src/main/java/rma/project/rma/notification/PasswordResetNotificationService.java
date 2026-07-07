package rma.project.rma.notification;

import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import rma.project.rma.config.AppProperties;

@Service
@RequiredArgsConstructor
@Slf4j
public class PasswordResetNotificationService {

	private final AppProperties appProperties;
	private final ObjectProvider<JavaMailSender> javaMailSender;

	public boolean sendResetLink(String email, UUID tokenId, int ttlMinutes) {
		if (!StringUtils.hasText(email)) {
			log.warn("No email address; skipping password reset email");
			return false;
		}
		String resetUrl = buildResetUrl(tokenId);
		String unit = ttlMinutes == 1 ? "minute" : "minutes";
		String body = "You requested a password reset for your RMA account.\n\n"
				+ "Open this link to choose a new password:\n"
				+ resetUrl
				+ "\n\nThe link expires in "
				+ ttlMinutes
				+ " "
				+ unit
				+ ".\n\n"
				+ "If you did not request this, you can ignore this email.";

		JavaMailSender sender = javaMailSender.getIfAvailable();
		if (sender == null) {
			log.warn("Password reset email (no JavaMailSender): {} -> {}", email, resetUrl);
			return false;
		}
		if (!StringUtils.hasText(appProperties.mail().from())) {
			log.warn("Password reset email (app.mail.from not set): {} -> {}", email, resetUrl);
			return false;
		}

		SimpleMailMessage message = new SimpleMailMessage();
		message.setFrom(appProperties.mail().from());
		message.setTo(email);
		message.setSubject("Reset your RMA password");
		message.setText(body);
		sender.send(message);
		return true;
	}

	private String buildResetUrl(UUID tokenId) {
		String base = appProperties.passwordReset().frontendBaseUrl().trim();
		if (base.endsWith("/")) {
			base = base.substring(0, base.length() - 1);
		}
		return base + "/reset-password?token=" + tokenId;
	}
}
