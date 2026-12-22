package rma.project.rma.entity;

/**
 * Reminder milestones for a licence expiry date. Each stage is emailed at most once per
 * licence expiry date, so renewing (a new expiry date) starts the reminders again.
 */
public enum LicenseReminderStage {

	DAYS_60,
	DAYS_30,
	DAYS_7,
	EXPIRED;

	/** The most urgent stage that applies {@code daysLeft} days before expiry, or {@code null} if none yet. */
	public static LicenseReminderStage forDaysLeft(long daysLeft) {
		if (daysLeft < 0) {
			return EXPIRED;
		}
		if (daysLeft <= 7) {
			return DAYS_7;
		}
		if (daysLeft <= 30) {
			return DAYS_30;
		}
		if (daysLeft <= 60) {
			return DAYS_60;
		}
		return null;
	}
}
