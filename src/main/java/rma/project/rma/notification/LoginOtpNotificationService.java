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
	private final AfricasTalkingSmsClient africasTalkingSmsClient;
	private final ObjectProvider<JavaMailSender> javaMailSender;

	/**
	 * Sends the same OTP to email and phone independently. Succeeds if at least one channel delivers.
	 */
	public OtpDeliveryResult sendLoginOtps(String email, String phone, String code, int ttlMinutes) {
		boolean emailDelivered = trySendEmailOtp(email, code, ttlMinutes);
		boolean phoneDelivered = trySendPhoneOtp(phone, code, ttlMinutes);

		if (!emailDelivered && !phoneDelivered) {
			throw new IllegalStateException(
					"Could not send login OTP: configure spring.mail for email and africastalking for SMS");
		}
		return new OtpDeliveryResult(emailDelivered, phoneDelivered);
	}

	private boolean trySendEmailOtp(String to, String code, int ttlMinutes) {
		if (!StringUtils.hasText(to)) {
			log.warn("No email address; skipping email OTP");
			return false;
		}
		try {
			return sendEmailOtp(to, code, ttlMinutes);
		} catch (Exception e) {
			log.error("Failed to send email OTP to {}", to, e);
			return false;
		}
	}

	private boolean trySendPhoneOtp(String to, String code, int ttlMinutes) {
		if (!StringUtils.hasText(to)) {
			log.warn("No phone number; skipping SMS OTP");
			return false;
		}
		if (!africasTalkingSmsClient.isConfigured()) {
			log.warn("Africa's Talking is not configured; SMS login OTP skipped");
			return false;
		}
		try {
			sendPhoneOtp(to, code, ttlMinutes);
			return true;
		} catch (Exception e) {
			log.error("Failed to send phone OTP via Africa's Talking to {}", to, e);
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

	private void sendPhoneOtp(String to, String code, int ttlMinutes) {
		String body = "RMA login: " + code + " · " + ttlMinutes + " min";
		String normalized = normalizeE164(to);
		africasTalkingSmsClient.send(normalized, body);
	}

	/**
	 * Africa's Talking expects E.164. Rwanda mobiles are {@code +250} + 9 digits (e.g. {@code 78xxxxxxx}).
	 */
	static String normalizeE164(String raw) {
		if (raw == null || raw.isBlank()) {
			throw new IllegalArgumentException("Phone number is required");
		}
		String s = raw.trim().replaceAll("[\\s\\-\\(\\).]", "");
		String digits = (s.startsWith("+") ? s.substring(1) : s).replaceAll("[^0-9]", "");
		if (digits.isEmpty()) {
			throw new IllegalArgumentException("Invalid phone number");
		}
		while (digits.length() > 1 && digits.startsWith("0")) {
			digits = digits.substring(1);
		}
		if (digits.length() == 12 && digits.startsWith("250")) {
			return "+" + digits;
		}
		if (digits.length() == 10 && digits.startsWith("07")) {
			return "+250" + digits.substring(1);
		}
		if (digits.length() == 9 && digits.charAt(0) == '7') {
			return "+250" + digits;
		}
		if (digits.length() < 8 || digits.length() > 15) {
			throw new IllegalArgumentException("Invalid international phone number length");
		}
		return "+" + digits;
	}
}
