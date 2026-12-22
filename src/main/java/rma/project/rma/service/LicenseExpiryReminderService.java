package rma.project.rma.service;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import rma.project.rma.entity.LicenseReminderStage;
import rma.project.rma.entity.LicenseType;
import rma.project.rma.entity.Member;
import rma.project.rma.entity.MemberLicenseReminder;
import rma.project.rma.entity.MemberStatus;
import rma.project.rma.notification.MemberLicenseNotificationService;
import rma.project.rma.repository.MemberLicenseReminderRepository;
import rma.project.rma.repository.MemberRepository;

/**
 * Emails members whose licences expire within 60, 30 or 7 days, or have expired. Each stage is
 * sent once per licence expiry date; a failed email is retried on the next run.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class LicenseExpiryReminderService {

	public record RunResult(int licencesChecked, int remindersSent, int remindersFailed) {}

	private final MemberRepository memberRepository;
	private final MemberLicenseReminderRepository reminderRepository;
	private final MemberLicenseNotificationService notificationService;

	@Value("${app.license-reminders.zone:Africa/Kigali}")
	private String zone;

	public synchronized RunResult sendDueReminders() {
		LocalDate today = LocalDate.now(ZoneId.of(zone));
		int checked = 0;
		int sent = 0;
		int failed = 0;
		for (Member member : memberRepository.findAll()) {
			if (member.getStatus() == MemberStatus.INACTIVE) {
				continue;
			}
			Boolean mining = process(member, LicenseType.MINING,
					member.getMiningLicenseNumber(), member.getMiningLicenseExpiry(), today);
			Boolean trader = process(member, LicenseType.TRADER,
					member.getTraderLicenseNumber(), member.getTraderLicenseExpiry(), today);
			for (Boolean outcome : new Boolean[] {mining, trader}) {
				if (outcome == null) {
					continue;
				}
				checked++;
				if (outcome) {
					sent++;
				} else {
					failed++;
				}
			}
		}
		if (sent > 0 || failed > 0) {
			log.info("Licence reminders: {} sent, {} failed", sent, failed);
		}
		return new RunResult(checked, sent, failed);
	}

	/** @return null when nothing was due, true when an email was sent, false when it failed */
	private Boolean process(Member member, LicenseType type, String number, LocalDate expiry, LocalDate today) {
		if (expiry == null) {
			return null;
		}
		long daysLeft = ChronoUnit.DAYS.between(today, expiry);
		LicenseReminderStage stage = LicenseReminderStage.forDaysLeft(daysLeft);
		if (stage == null
				|| reminderRepository.existsByMemberIdAndLicenseTypeAndExpiryDateAndStage(
						member.getId(), type, expiry, stage)) {
			return null;
		}
		if (!notificationService.sendExpiryReminder(member, type, number, expiry, daysLeft)) {
			return false;
		}
		MemberLicenseReminder reminder = new MemberLicenseReminder();
		reminder.setMember(member);
		reminder.setLicenseType(type);
		reminder.setLicenseNumber(number);
		reminder.setExpiryDate(expiry);
		reminder.setStage(stage);
		reminder.setSentTo(member.getEmail());
		reminder.setSentAt(Instant.now());
		try {
			reminderRepository.save(reminder);
		} catch (DataIntegrityViolationException ex) {
			log.warn("Licence reminder for member {} {} {} was already recorded", member.getId(), type, stage);
		}
		return true;
	}
}
