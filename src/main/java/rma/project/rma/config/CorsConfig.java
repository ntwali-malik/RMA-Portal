package rma.project.rma.config;

import java.util.Arrays;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.util.StringUtils;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

@Configuration
public class CorsConfig {

	@Bean
	public CorsConfigurationSource corsConfigurationSource(
			@Value("${app.cors.allowed-origins:}") String allowedOrigins,
			@Value("${app.cors.allowed-origin-patterns:}") String allowedOriginPatterns) {
		List<String> patterns = splitCsv(allowedOriginPatterns);
		List<String> origins = splitCsv(allowedOrigins);

		CorsConfiguration config = new CorsConfiguration();
		if (!patterns.isEmpty()) {
			config.setAllowedOriginPatterns(patterns);
		} else if (!origins.isEmpty()) {
			config.setAllowedOrigins(origins);
		} else {
			config.setAllowedOriginPatterns(List.of("http://localhost:*", "http://127.0.0.1:*"));
		}
		config.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
		config.setAllowedHeaders(List.of("*"));
		config.setAllowCredentials(true);
		config.setMaxAge(3600L);
		config.setExposedHeaders(List.of("Authorization"));
		UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
		source.registerCorsConfiguration("/**", config);
		return source;
	}

	private static List<String> splitCsv(String raw) {
		if (!StringUtils.hasText(raw)) {
			return List.of();
		}
		return Arrays.stream(raw.split(",")).map(String::trim).filter(s -> !s.isEmpty()).toList();
	}
}
