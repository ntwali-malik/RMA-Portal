package rma.project.rma.notification;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import rma.project.rma.config.AppProperties;
import rma.project.rma.entity.LicenseType;
import rma.project.rma.entity.Member;

@Service
@RequiredArgsConstructor
@Slf4j
public class MemberLicenseNotificationService {

	private static final DateTimeFormatter DATE_FMT = DateTimeFormatter.ofPattern("d MMMM yyyy", Locale.ENGLISH);

	private final AppProperties appProperties;
	private final ObjectProvider<JavaMailSender> javaMailSender;

	/**
	 * Emails the member about an expiring or expired licence.
	 *
	 * @return true when the email was handed to the mail server
	 */
	public boolean sendExpiryReminder(
			Member member, LicenseType type, String licenseNumber, LocalDate expiry, long daysLeft) {
		if (!StringUtils.hasText(member.getEmail())) {
			log.warn("Licence reminder skipped: member {} has no email", member.getId());
			return false;
		}
		JavaMailSender sender = javaMailSender.getIfAvailable();
		if (sender == null || !StringUtils.hasText(appProperties.mail().from())) {
			log.warn("Licence reminder skipped (mail not configured) for member {}", member.getId());
			return false;
		}

		String company = StringUtils.hasText(member.getCompanyName()) ? member.getCompanyName().trim() : "Member";
		String licence = type.getDisplayName();
		String number = StringUtils.hasText(licenseNumber) ? licenseNumber.trim() : "—";
		String expiryText = expiry.format(DATE_FMT);

		String subject;
		String statusLine;
		if (daysLeft < 0) {
			subject = "Your RMA " + licence.toLowerCase(Locale.ENGLISH) + " has expired";
			statusLine = "Your %s expired on %s.".formatted(licence.toLowerCase(Locale.ENGLISH), expiryText);
		} else if (daysLeft == 0) {
			subject = "Your RMA " + licence.toLowerCase(Locale.ENGLISH) + " expires today";
			statusLine = "Your %s expires today, %s.".formatted(licence.toLowerCase(Locale.ENGLISH), expiryText);
		} else {
			String days = daysLeft == 1 ? "1 day" : daysLeft + " days";
			subject = "Your RMA " + licence.toLowerCase(Locale.ENGLISH) + " expires in " + days;
			statusLine = "Your %s expires in %s, on %s.".formatted(licence.toLowerCase(Locale.ENGLISH), days, expiryText);
		}

		String body = """
				Dear %s,

				%s

				Licence: %s
				Licence number: %s
				Expiry date: %s

				Please renew your licence and share the renewed licence with Rwanda Mining Association \
				so we can update your member record.

				You can also see your licence status when you sign in to the RMA portal.

				Rwanda Mining Association
				info@rma.org.rw
				""".formatted(company, statusLine, licence, number, expiryText);

		SimpleMailMessage message = new SimpleMailMessage();
		message.setFrom(appProperties.mail().from());
		message.setTo(member.getEmail().trim());
		message.setSubject(subject);
		message.setText(body);
		try {
			sender.send(message);
		} catch (Exception ex) {
			log.error("Failed to send licence reminder to member {} ({})", member.getId(), member.getEmail(), ex);
			return false;
		}
		log.info("Sent {} reminder to {} (expiry {}, {} days left)", licence, member.getEmail(), expiry, daysLeft);
		return true;
	}
}
