package rma.project.rma.notification;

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

	private boolean sendEmailOtp(String to, String code, int ttlMinutes) {
		String unit = ttlMinutes == 1 ? "minute" : "minutes";
		String body = "Your RMA login code is: " + code + ". It expires in " + ttlMinutes + " " + unit + ".";
		JavaMailSender sender = javaMailSender.getIfAvailable();
		if (sender == null) {
			log.warn("Email OTP (no JavaMailSender — configure spring.mail): {}", to);
			return false;
		}
		if (!StringUtils.hasText(appProperties.mail().from())) {
			log.warn("Email OTP (app.mail.from not set)");
			return false;
		}
		SimpleMailMessage message = new SimpleMailMessage();
		message.setFrom(appProperties.mail().from());
		message.setTo(to);
		message.setSubject("RMA login code");
		message.setText(body);
		sender.send(message);
		return true;
	}
}
