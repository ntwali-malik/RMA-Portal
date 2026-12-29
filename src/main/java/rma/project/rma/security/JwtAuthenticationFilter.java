package rma.project.rma.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
@RequiredArgsConstructor
@Slf4j
public class JwtAuthenticationFilter extends OncePerRequestFilter {

	private final JwtService jwtService;
	private final SessionValidator sessionValidator;

	@Override
	protected void doFilterInternal(
			HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
			throws ServletException, IOException {
		String header = request.getHeader(HttpHeaders.AUTHORIZATION);
		if (!StringUtils.hasText(header) || !header.startsWith("Bearer ")) {
			filterChain.doFilter(request, response);
			return;
		}
		String token = header.substring(7).trim();
		JwtService.ParsedToken parsed;
		try {
			parsed = jwtService.parse(token);
		} catch (Exception ex) {
			log.warn("Invalid JWT for {} {}: {}", request.getMethod(), request.getRequestURI(), ex.getMessage());
			reject(response, "Invalid or expired token");
			return;
		}
		try {
			UserPrincipal principal = sessionValidator.check(parsed);
			var auth = new UsernamePasswordAuthenticationToken(
					principal, null, jwtService.authorities(principal.role()));
			SecurityContextHolder.getContext().setAuthentication(auth);
		} catch (SessionValidator.SessionRejectedException ex) {
			log.info("Refused session of user {} for {} {}: {}", parsed.principal().id(), request.getMethod(), request.getRequestURI(), ex.getMessage());
			reject(response, ex.getMessage());
			return;
		}
		filterChain.doFilter(request, response);
	}

	private static void reject(HttpServletResponse response, String message) throws IOException {
		SecurityContextHolder.clearContext();
		response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
		response.setContentType(MediaType.APPLICATION_JSON_VALUE);
		String escaped = message.replace("\\", "\\\\").replace("\"", "\\\"");
		response.getWriter().write("{\"error\":\"" + escaped + "\"}");
	}
}
