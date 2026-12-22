package rma.project.rma.security;

import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;

@Configuration
@RequiredArgsConstructor
public class SecurityConfig {

	private final JwtAuthenticationFilter jwtAuthenticationFilter;
	private final MustChangePasswordFilter mustChangePasswordFilter;

	@Bean
	public PasswordEncoder passwordEncoder() {
		return new BCryptPasswordEncoder();
	}

	@Bean
	public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
		http.cors(Customizer.withDefaults())
				.csrf(AbstractHttpConfigurer::disable)
				.sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
				.httpBasic(AbstractHttpConfigurer::disable)
				.formLogin(AbstractHttpConfigurer::disable)
				.authorizeHttpRequests(auth -> auth
						.requestMatchers("/api/v1/auth/**")
						.permitAll()
						// Spring forwards unhandled exceptions to /error; without this they reach the client as a misleading 401.
						.requestMatchers("/error")
						.permitAll()
						.requestMatchers(HttpMethod.OPTIONS, "/**")
						.permitAll()
						.requestMatchers(
								HttpMethod.POST,
								"/api/users/signup",
								"/api/users/login",
								"/api/users/login/verify",
								"/api/users/login/resend",
								"/api/users/forgot-password",
								"/api/users/reset-password")
						.permitAll()
						.requestMatchers(HttpMethod.GET, "/api/users/reset-password/validate")
						.permitAll()
						.anyRequest()
						.authenticated())
				.exceptionHandling(e -> e.authenticationEntryPoint((req, res, ex) -> writeJson(res, 401, "Unauthorized"))
						.accessDeniedHandler((req, res, ex) -> writeJson(res, 403, "Forbidden")))
				.addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class)
				.addFilterAfter(mustChangePasswordFilter, JwtAuthenticationFilter.class);
		return http.build();
	}

	private void writeJson(HttpServletResponse response, int status, String message) throws IOException {
		response.setStatus(status);
		response.setContentType(MediaType.APPLICATION_JSON_VALUE);
		String escaped = message.replace("\\", "\\\\").replace("\"", "\\\"");
		response.getWriter().write("{\"error\":\"" + escaped + "\"}");
	}
}
