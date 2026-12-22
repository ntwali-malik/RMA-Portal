package rma.project.rma.repository;

import java.time.LocalDate;
import org.springframework.data.jpa.repository.JpaRepository;
import rma.project.rma.entity.LicenseReminderStage;
import rma.project.rma.entity.LicenseType;
import rma.project.rma.entity.MemberLicenseReminder;

public interface MemberLicenseReminderRepository extends JpaRepository<MemberLicenseReminder, Long> {

	boolean existsByMemberIdAndLicenseTypeAndExpiryDateAndStage(
			Long memberId, LicenseType licenseType, LocalDate expiryDate, LicenseReminderStage stage);
}
