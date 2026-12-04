package rma.project.rma.config;

import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

@Component
@Slf4j
public class MailStartupLogger {

	private final Environment environment;

	public MailStartupLogger(Environment environment) {
		this.environment = environment;
	}

	@EventListener(ApplicationReadyEvent.class)
	public void logMailConfig() {
		String host = environment.getProperty("spring.mail.host");
		String port = environment.getProperty("spring.mail.port");
		String protocol = environment.getProperty("spring.mail.protocol");
		String username = environment.getProperty("spring.mail.username");
		String password = environment.getProperty("spring.mail.password");
		String from = environment.getProperty("app.mail.from");
		boolean passwordSet = password != null && !password.isBlank();
		log.info(
				"Mail config: host={}, port={}, protocol={}, username={}, from={}, passwordConfigured={}",
				host,
				port,
				protocol,
				username,
				from,
				passwordSet);
		if (!passwordSet) {
			log.warn(
					"Mail password is empty — OTP emails will fail. Set spring.mail.password in application-local.properties (Gmail App Password).");
		}
	}
}
