package rma.project.rma.security;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;

class ResetEmailLimitTest {

	private Instant now = Instant.parse("2026-12-29T10:00:00Z");
	private final Clock clock = new Clock() {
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
	};
	private final LoginAttemptLimiter limiter = new LoginAttemptLimiter(clock);

	@Test
	void threeResetEmailsPerQuarterHourPerAddress() {
		assertThat(limiter.allowResetEmail("a@x.rw")).isTrue();
		assertThat(limiter.allowResetEmail("A@x.rw ")).isTrue();
		assertThat(limiter.allowResetEmail("a@x.rw")).isTrue();
		assertThat(limiter.allowResetEmail("a@x.rw")).isFalse();
		assertThat(limiter.allowResetEmail("b@x.rw")).isTrue();

		now = now.plus(Duration.ofMinutes(10));
		assertThat(limiter.allowResetEmail("a@x.rw")).isFalse();
		now = now.plus(Duration.ofMinutes(5));
		assertThat(limiter.allowResetEmail("a@x.rw")).isTrue();
	}
}
