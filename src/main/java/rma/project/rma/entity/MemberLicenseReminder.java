package rma.project.rma.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.time.Instant;
import java.time.LocalDate;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

/** Log of licence expiry reminder emails already sent, so each one goes out only once. */
@Entity
@Table(
		name = "member_license_reminders",
		uniqueConstraints = @UniqueConstraint(
				name = "uk_member_license_reminder",
				columnNames = {"member_id", "license_type", "expiry_date", "stage"}))
@Getter
@Setter
public class MemberLicenseReminder {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "member_id", nullable = false)
	@OnDelete(action = OnDeleteAction.CASCADE)
	private Member member;

	@Enumerated(EnumType.STRING)
	@Column(name = "license_type", nullable = false, length = 16)
	private LicenseType licenseType;

	@Column(name = "license_number", length = 64)
	private String licenseNumber;

	@Column(name = "expiry_date", nullable = false)
	private LocalDate expiryDate;

	@Enumerated(EnumType.STRING)
	@Column(name = "stage", nullable = false, length = 16)
	private LicenseReminderStage stage;

	@Column(name = "sent_to", length = 255)
	private String sentTo;

	@Column(name = "sent_at", nullable = false)
	private Instant sentAt;
}
