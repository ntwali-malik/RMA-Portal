package rma.project.rma.config;

import java.util.Properties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.util.StringUtils;

/**
 * Explicit Gmail-friendly SMTP sender (STARTTLS on 587) with sane timeouts.
 * Strips spaces from app passwords so pasted Google App Passwords still work.
 */
@Configuration
public class MailConfig {

	@Bean
	public JavaMailSender javaMailSender(Environment env) {
		JavaMailSenderImpl sender = new JavaMailSenderImpl();
		sender.setHost(env.getProperty("spring.mail.host", "smtp.gmail.com"));
		sender.setPort(env.getProperty("spring.mail.port", Integer.class, 587));
		sender.setProtocol(env.getProperty("spring.mail.protocol", "smtp"));
		sender.setUsername(env.getProperty("spring.mail.username"));

		String password = env.getProperty("spring.mail.password");
		if (password != null) {
			// Google displays App Passwords with spaces; SMTP expects continuous 16 chars.
			password = password.replace(" ", "");
		}
		sender.setPassword(password);

		Properties props = sender.getJavaMailProperties();
		props.put("mail.smtp.auth", env.getProperty("spring.mail.properties.mail.smtp.auth", "true"));
		props.put(
				"mail.smtp.starttls.enable",
				env.getProperty("spring.mail.properties.mail.smtp.starttls.enable", "true"));
		props.put(
				"mail.smtp.starttls.required",
				env.getProperty("spring.mail.properties.mail.smtp.starttls.required", "true"));
		props.put(
				"mail.smtp.ssl.trust",
				env.getProperty("spring.mail.properties.mail.smtp.ssl.trust", "smtp.gmail.com"));
		props.put(
				"mail.smtp.connectiontimeout",
				env.getProperty("spring.mail.properties.mail.smtp.connectiontimeout", "20000"));
		props.put(
				"mail.smtp.timeout",
				env.getProperty("spring.mail.properties.mail.smtp.timeout", "20000"));
		props.put(
				"mail.smtp.writetimeout",
				env.getProperty("spring.mail.properties.mail.smtp.writetimeout", "20000"));
		String localhost = env.getProperty("spring.mail.properties.mail.smtp.localhost");
		if (StringUtils.hasText(localhost)) {
			props.put("mail.smtp.localhost", localhost);
		}
		return sender;
	}
}
