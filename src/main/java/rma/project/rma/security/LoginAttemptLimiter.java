package rma.project.rma.security;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import rma.project.rma.exception.TooManyAttemptsException;

/**
 * Limits wrong passwords and wrong login codes per email address.
 * Unknown addresses are counted too, so a lock never reveals whether an account exists.
 * Counts live in memory: they reset on restart and are not shared between several server instances.
 */
@Component
public class LoginAttemptLimiter {

	public enum Kind { PASSWORD, CODE, RESET_EMAIL }

	static final int MAX_ATTEMPTS = 5;
	/** Password reset emails per address in one {@link #LOCK} window. */
	static final int MAX_RESET_EMAILS = 3;
	static final Duration LOCK = Duration.ofMinutes(15);

	private record Key(Kind kind, String email) {}

	/** {@code resetsAt} is pushed forward by every counted attempt, not by attempts refused while locked. */
	private record Attempts(int count, Instant resetsAt) {}

	private final ConcurrentMap<Key, Attempts> attempts = new ConcurrentHashMap<>();
	private final Clock clock;

	@Autowired
	public LoginAttemptLimiter() {
		this(Clock.systemUTC());
	}

	LoginAttemptLimiter(Clock clock) {
		this.clock = clock;
	}

	/**
	 * Counts an attempt before the secret is compared, so parallel guesses cannot exceed the limit.
	 * Call {@link #succeeded} when the secret was right.
	 */
	public void begin(Kind kind, String email) {
		attempts.compute(key(kind, email), (k, current) -> {
			Instant now = clock.instant();
			boolean active = current != null && now.isBefore(current.resetsAt());
			if (active && current.count() >= MAX_ATTEMPTS) {
				throw locked(now, current);
			}
			return new Attempts(active ? current.count() + 1 : 1, now.plus(LOCK));
		});
	}

	/** Refuses when the limit is already reached, without counting an attempt. */
	public void assertNotLocked(Kind kind, String email) {
		Attempts current = attempts.get(key(kind, email));
		Instant now = clock.instant();
		if (current != null && current.count() >= MAX_ATTEMPTS && now.isBefore(current.resetsAt())) {
			throw locked(now, current);
		}
	}

	/**
	 * Counts a password reset email for this address and says whether it may be sent.
	 * Never throws, so the forgot-password reply stays the same and does not reveal anything.
	 */
	public boolean allowResetEmail(String email) {
		boolean[] allowed = { true };
		attempts.compute(key(Kind.RESET_EMAIL, email), (k, current) -> {
			Instant now = clock.instant();
			boolean active = current != null && now.isBefore(current.resetsAt());
			if (active && current.count() >= MAX_RESET_EMAILS) {
				allowed[0] = false;
				return current;
			}
			return new Attempts(active ? current.count() + 1 : 1, active ? current.resetsAt() : now.plus(LOCK));
		});
		return allowed[0];
	}

	public void succeeded(Kind kind, String email) {
		attempts.remove(key(kind, email));
	}

	@Scheduled(fixedRate = 300_000)
	public void purgeExpired() {
		Instant now = clock.instant();
		attempts.values().removeIf(a -> !now.isBefore(a.resetsAt()));
	}

	private static Key key(Kind kind, String email) {
		return new Key(kind, email.trim().toLowerCase(Locale.ROOT));
	}

	private static TooManyAttemptsException locked(Instant now, Attempts current) {
		long seconds = Math.max(1, Duration.between(now, current.resetsAt()).toSeconds());
		long minutes = (seconds + 59) / 60;
		return new TooManyAttemptsException(
				"Too many wrong attempts. Please try again in " + minutes + (minutes == 1 ? " minute." : " minutes."),
				seconds);
	}
}
