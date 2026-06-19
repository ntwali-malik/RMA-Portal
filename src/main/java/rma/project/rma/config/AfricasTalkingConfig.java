package rma.project.rma.config;

import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.annotation.Configuration;
import org.springframework.util.StringUtils;

@Configuration
@RequiredArgsConstructor
@Slf4j
public class AfricasTalkingConfig {

	private final AfricasTalkingProperties properties;

	@PostConstruct
	void logConfiguration() {
		boolean hasKey = StringUtils.hasText(properties.apiKey());
		log.info(
				"Africa's Talking SMS: username={}, sandbox={}, senderId={}, apiKeyConfigured={}",
				properties.username(),
				properties.sandbox(),
				properties.senderId(),
				hasKey);
		if (!hasKey) {
			log.warn(
					"Set africastalking.api-key in application-local.properties (must load after spring.config.import at end of application.properties)");
		}
	}
}
