package rma.project.rma.schedule;

import java.time.Instant;
import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import rma.project.rma.repository.PasswordResetTokenRepository;

@Component
@RequiredArgsConstructor
public class PasswordResetCleanupScheduler {

	private final PasswordResetTokenRepository passwordResetTokenRepository;

	@Scheduled(fixedRate = 3_600_000)
	@Transactional
	public void removeExpiredTokens() {
		passwordResetTokenRepository.deleteExpiredOrConsumed(Instant.now());
	}
}
