package rma.project.rma.entity;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import org.junit.jupiter.api.Test;

class LicenseReminderStageTest {

	@Test
	void noReminderMoreThan60DaysAhead() {
		assertNull(LicenseReminderStage.forDaysLeft(61));
		assertNull(LicenseReminderStage.forDaysLeft(365));
	}

	@Test
	void picksMostUrgentStage() {
		assertEquals(LicenseReminderStage.DAYS_60, LicenseReminderStage.forDaysLeft(60));
		assertEquals(LicenseReminderStage.DAYS_60, LicenseReminderStage.forDaysLeft(31));
		assertEquals(LicenseReminderStage.DAYS_30, LicenseReminderStage.forDaysLeft(30));
		assertEquals(LicenseReminderStage.DAYS_30, LicenseReminderStage.forDaysLeft(8));
		assertEquals(LicenseReminderStage.DAYS_7, LicenseReminderStage.forDaysLeft(7));
		assertEquals(LicenseReminderStage.DAYS_7, LicenseReminderStage.forDaysLeft(0));
		assertEquals(LicenseReminderStage.EXPIRED, LicenseReminderStage.forDaysLeft(-1));
		assertEquals(LicenseReminderStage.EXPIRED, LicenseReminderStage.forDaysLeft(-400));
	}
}
