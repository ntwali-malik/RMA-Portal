package rma.project.rma.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
public class MustChangePasswordFilter extends OncePerRequestFilter {

	@Override
	protected void doFilterInternal(
			HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
			throws ServletException, IOException {
		var authentication = SecurityContextHolder.getContext().getAuthentication();
		if (authentication == null || !(authentication.getPrincipal() instanceof UserPrincipal principal)) {
			filterChain.doFilter(request, response);
			return;
		}
		if (!principal.mustChangePassword() || isAllowedWhilePasswordChangeRequired(request)) {
			filterChain.doFilter(request, response);
			return;
		}
		response.setStatus(HttpServletResponse.SC_FORBIDDEN);
		response.setContentType(MediaType.APPLICATION_JSON_VALUE);
		response.getWriter().write("{\"message\":\"You must change your password before continuing.\"}");
	}

	private boolean isAllowedWhilePasswordChangeRequired(HttpServletRequest request) {
		if (HttpMethod.OPTIONS.matches(request.getMethod())) {
			return true;
		}
		String uri = request.getRequestURI();
		String method = request.getMethod();
		return (HttpMethod.GET.matches(method) && ("/api/users/me".equals(uri) || "/api/v1/users/me".equals(uri)))
				|| (HttpMethod.POST.matches(method)
						&& ("/api/users/me/change-password".equals(uri)
								|| "/api/v1/users/me/change-password".equals(uri)));
	}
}
