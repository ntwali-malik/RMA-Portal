package rma.project.rma.security;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.stream.Stream;
import javax.crypto.SecretKey;
import org.springframework.stereotype.Service;
import rma.project.rma.config.AppProperties;
import rma.project.rma.entity.User;
import rma.project.rma.entity.UserRole;

@Service
public class JwtService {

	private final AppProperties appProperties;
	private final SecretKey signingKey;

	public JwtService(AppProperties appProperties) {
		this.appProperties = appProperties;
		String secret = appProperties.jwt().secret();
		byte[] keyBytes = secret.getBytes(StandardCharsets.UTF_8);
		if (keyBytes.length < 32) {
			throw new IllegalStateException("app.jwt.secret must be at least 32 bytes (UTF-8)");
		}
		this.signingKey = Keys.hmacShaKeyFor(keyBytes);
	}

	public String createAccessToken(User user) {
		long now = System.currentTimeMillis();
		long exp = now + appProperties.jwt().expirationMs();
		return Jwts.builder()
				.subject(String.valueOf(user.getId()))
				.claim("email", user.getEmail())
				.claim("role", user.getRole().name())
				.claim("mustChangePassword", user.isMustChangePassword())
				.claim("staffFunction", user.getStaffFunction() != null ? user.getStaffFunction().getDisplayName() : null)
				.issuedAt(new Date(now))
				.expiration(new Date(exp))
				.signWith(signingKey)
				.compact();
	}

	/** A checked token: who it was issued to and when. */
	public record ParsedToken(UserPrincipal principal, Instant issuedAt) {}

	public ParsedToken parse(String token) {
		Claims claims = Jwts.parser()
				.verifyWith(signingKey)
				.build()
				.parseSignedClaims(token)
				.getPayload();
		Date issuedAt = claims.getIssuedAt();
		return new ParsedToken(principalFrom(claims), issuedAt != null ? issuedAt.toInstant() : null);
	}

	public UserPrincipal parseToken(String token) {
		return parse(token).principal();
	}

	private static UserPrincipal principalFrom(Claims claims) {
		Long id = Long.parseLong(claims.getSubject());
		String email = claims.get("email", String.class);
		UserRole role = UserRole.valueOf(claims.get("role", String.class));
		Boolean mustChangePassword = claims.get("mustChangePassword", Boolean.class);
		return new UserPrincipal(id, email, role, Boolean.TRUE.equals(mustChangePassword));
	}

	public List<org.springframework.security.core.authority.SimpleGrantedAuthority> authorities(UserRole role) {
		if (role == UserRole.ADMIN) {
			return Stream.of(UserRole.values())
					.map(r -> new org.springframework.security.core.authority.SimpleGrantedAuthority("ROLE_" + r.name()))
					.toList();
		}
		return List.of(new org.springframework.security.core.authority.SimpleGrantedAuthority("ROLE_" + role.name()));
	}
}
