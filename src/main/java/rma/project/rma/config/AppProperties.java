package rma.project.rma.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

@ConfigurationProperties(prefix = "app")
public record AppProperties(Jwt jwt, Otp otp, Mail mail, PasswordReset passwordReset) {

	public record Jwt(String secret, long expirationMs) {}

	public record Otp(int ttlMinutes, int length, boolean consoleFallback, @DefaultValue("60") int resendCooldownSeconds) {}

	public record Mail(String from) {}

	public record PasswordReset(int ttlMinutes, String frontendBaseUrl) {}
}
