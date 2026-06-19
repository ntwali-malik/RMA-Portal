package rma.project.rma.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "africastalking")
public record AfricasTalkingProperties(String username, String apiKey, String senderId, boolean sandbox) {

	public String messagingBaseUrl() {
		return sandbox ? "https://api.sandbox.africastalking.com" : "https://api.africastalking.com";
	}
}
