package rma.project.rma.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app")
public record AppProperties(Jwt jwt, Otp otp, Mail mail) {

	public record Jwt(String secret, long expirationMs) {}

	public record Otp(int ttlMinutes, int length) {}

	public record Mail(String from) {}
}
