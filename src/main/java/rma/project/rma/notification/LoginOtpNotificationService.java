package rma.project.rma.notification;

import jakarta.mail.internet.InternetAddress;
import jakarta.mail.internet.MimeMessage;
import java.nio.charset.StandardCharsets;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import rma.project.rma.config.AppProperties;

@Service
@RequiredArgsConstructor
@Slf4j
public class LoginOtpNotificationService {

	private final AppProperties appProperties;
	private final ObjectProvider<JavaMailSender> javaMailSender;

	/** Sends the login OTP by email only. */
	public OtpDeliveryResult sendLoginOtp(String email, String code, int ttlMinutes) {
		if (!StringUtils.hasText(email)) {
			throw new IllegalStateException("User email is required to send login OTP");
		}

		boolean emailDelivered = trySendEmailOtp(email, code, ttlMinutes);
		if (emailDelivered) {
			return new OtpDeliveryResult(true, false);
		}

		if (appProperties.otp().consoleFallback()) {
			log.warn(
					"LOGIN OTP console fallback for {} — code: {} (valid {} min). Email delivery failed.",
					email,
					code,
					ttlMinutes);
			return new OtpDeliveryResult(false, true);
		}

		throw new IllegalStateException(
				"Could not send login OTP email. Check SMTP settings (spring.mail) on the server.");
	}

	private boolean trySendEmailOtp(String to, String code, int ttlMinutes) {
		try {
			return sendEmailOtp(to, code, ttlMinutes);
		} catch (Exception e) {
			log.error("Failed to send email OTP to {}", to, e);
			return false;
		}
	}

	private boolean sendEmailOtp(String to, String code, int ttlMinutes) throws Exception {
		String unit = ttlMinutes == 1 ? "minute" : "minutes";
		String body = "Your RMA login code is: " + code + ".\n\n"
				+ "It expires in " + ttlMinutes + " " + unit + ".\n\n"
				+ "If you did not request this code, you can ignore this email.";
		JavaMailSender sender = javaMailSender.getIfAvailable();
		if (sender == null) {
			log.warn("Email OTP (no JavaMailSender — configure spring.mail): {}", to);
			return false;
		}
		String from = appProperties.mail().from();
		if (!StringUtils.hasText(from)) {
			log.warn("Email OTP (app.mail.from not set)");
			return false;
		}
		MimeMessage message = sender.createMimeMessage();
		MimeMessageHelper helper = new MimeMessageHelper(message, false, StandardCharsets.UTF_8.name());
		helper.setFrom(new InternetAddress(from, "RMA Portal", StandardCharsets.UTF_8.name()));
		helper.setTo(to);
		helper.setSubject("RMA login code");
		helper.setText(body, false);
		sender.send(message);
		log.info("Login OTP email sent to {}", to);
		return true;
	}
}
