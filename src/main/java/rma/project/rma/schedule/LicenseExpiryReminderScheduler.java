package rma.project.rma.schedule;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import rma.project.rma.service.LicenseExpiryReminderService;

/**
 * Checks licence expiry dates shortly after startup and then every few hours. Already-sent
 * reminders are skipped, so frequent runs never send duplicates and a server that was off
 * catches up on its next run.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class LicenseExpiryReminderScheduler {

	private final LicenseExpiryReminderService reminderService;

	@Value("${app.license-reminders.enabled:true}")
	private boolean enabled;

	@Scheduled(
			initialDelayString = "${app.license-reminders.initial-delay-ms:60000}",
			fixedDelayString = "${app.license-reminders.interval-ms:21600000}")
	public void sendDueReminders() {
		if (!enabled) {
			return;
		}
		try {
			reminderService.sendDueReminders();
		} catch (Exception ex) {
			log.error("Licence expiry reminder run failed", ex);
		}
	}
}
