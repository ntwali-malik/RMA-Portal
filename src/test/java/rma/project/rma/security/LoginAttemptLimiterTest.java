package rma.project.rma.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import rma.project.rma.exception.TooManyAttemptsException;
import rma.project.rma.security.LoginAttemptLimiter.Kind;

class LoginAttemptLimiterTest {

	private final MovingClock clock = new MovingClock();
	private final LoginAttemptLimiter limiter = new LoginAttemptLimiter(clock);

	@Test
	void locksAfterFiveAttemptsAndOpensAgainAfterFifteenMinutes() {
		for (int i = 0; i < 5; i++) {
			limiter.begin(Kind.PASSWORD, "a@x.rw");
		}
		assertThatThrownBy(() -> limiter.begin(Kind.PASSWORD, " A@X.rw "))
				.isInstanceOf(TooManyAttemptsException.class)
				.hasMessageContaining("15 minutes");

		clock.now = clock.now.plus(Duration.ofMinutes(14));
		assertThatThrownBy(() -> limiter.assertNotLocked(Kind.PASSWORD, "a@x.rw")).hasMessageContaining("1 minute.");

		clock.now = clock.now.plus(Duration.ofMinutes(1));
		assertThatCode(() -> limiter.begin(Kind.PASSWORD, "a@x.rw")).doesNotThrowAnyException();
	}

	@Test
	void successClearsTheCountAndOthersAreUnaffected() {
		for (int i = 0; i < 5; i++) {
			limiter.begin(Kind.PASSWORD, "a@x.rw");
		}
		assertThatCode(() -> limiter.begin(Kind.CODE, "a@x.rw")).doesNotThrowAnyException();
		assertThatCode(() -> limiter.begin(Kind.PASSWORD, "b@x.rw")).doesNotThrowAnyException();
		limiter.succeeded(Kind.PASSWORD, "a@x.rw");
		assertThatCode(() -> limiter.begin(Kind.PASSWORD, "a@x.rw")).doesNotThrowAnyException();
	}

	@Test
	void parallelGuessesCannotExceedTheLimit() {
		AtomicInteger allowed = new AtomicInteger();
		try (var pool = Executors.newFixedThreadPool(16)) {
			for (int i = 0; i < 200; i++) {
				pool.submit(() -> {
					limiter.begin(Kind.CODE, "a@x.rw");
					allowed.incrementAndGet();
				});
			}
		}
		assertThat(allowed).hasValue(5);
	}

	@Test
	void purgeKeepsActiveLocks() {
		for (int i = 0; i < 5; i++) {
			limiter.begin(Kind.CODE, "a@x.rw");
		}
		limiter.purgeExpired();
		assertThatThrownBy(() -> limiter.begin(Kind.CODE, "a@x.rw")).isInstanceOf(TooManyAttemptsException.class);
	}

	private static final class MovingClock extends Clock {
		private Instant now = Instant.parse("2026-01-01T00:00:00Z");

		@Override
		public ZoneId getZone() {
			return ZoneOffset.UTC;
		}

		@Override
		public Clock withZone(ZoneId zone) {
			return this;
		}

		@Override
		public Instant instant() {
			return now;
		}
	}
}
