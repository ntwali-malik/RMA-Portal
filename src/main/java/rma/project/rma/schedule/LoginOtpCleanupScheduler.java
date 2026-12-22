package rma.project.rma.schedule;

import java.time.Duration;
import java.time.Instant;
import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import rma.project.rma.repository.LoginOtpChallengeRepository;

@Component
@RequiredArgsConstructor
public class LoginOtpCleanupScheduler {

	private final LoginOtpChallengeRepository loginOtpChallengeRepository;

	@Scheduled(fixedRate = 3_600_000)
	@Transactional
	public void removeExpiredChallenges() {
		// Keep them for an hour after expiry so "send a new code" still works on an expired code.
		loginOtpChallengeRepository.deleteExpired(Instant.now().minus(Duration.ofHours(1)));
	}
}
