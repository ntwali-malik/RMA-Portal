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
import jakarta.persistence.Lob;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

@Entity
@Table(name = "mining_incidents")
@Getter
@Setter
public class MiningIncident {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "member_id", nullable = false)
	private Member member;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "staff_id", nullable = false)
	private User staff;

	@Column(name = "incident_date", nullable = false)
	private LocalDate incidentDate;

	@Column(name = "incident_time")
	private LocalTime incidentTime;

	@Column(name = "incident_type", nullable = false, length = 60)
	private String incidentType;

	@Column(nullable = false, length = 30)
	private String severity;

	@Column(length = 20)
	private String shift;

	@Column(name = "work_area", length = 200)
	private String workArea;

	@Column(nullable = false, length = 100)
	private String province;

	@Column(nullable = false, length = 100)
	private String district;

	@Column(nullable = false, length = 100)
	private String sector;

	@Column(nullable = false, length = 100)
	private String cell;

	@Column(nullable = false, length = 100)
	private String village;

	@Column(name = "persons_injured", nullable = false)
	private Integer personsInjured = 0;

	@Column(nullable = false)
	private Integer fatalities = 0;

	@Column(name = "injured_person_names", length = 2000)
	private String injuredPersonNames;

	@Column(name = "deceased_person_names", length = 2000)
	private String deceasedPersonNames;

	@Column(name = "equipment_involved", length = 300)
	private String equipmentInvolved;

	@Column(name = "immediate_cause", length = 2000)
	private String immediateCause;

	@Column(name = "corrective_actions", length = 2000)
	private String correctiveActions;

	@Column(name = "operations_suspended", nullable = false)
	private boolean operationsSuspended = false;

	@Column(name = "investigation_status", nullable = false, length = 30)
	private String investigationStatus;

	@Column(length = 2000)
	private String notes;

	@Column(name = "pdf_file_name", length = 255)
	private String pdfFileName;

	@Column(name = "pdf_content_type", length = 100)
	private String pdfContentType;

	@Lob
	@Column(name = "pdf_data")
	private byte[] pdfData;

	@Enumerated(EnumType.STRING)
	@Column(name = "submission_status", nullable = false, length = 20)
	private StaffReportStatus submissionStatus = StaffReportStatus.PENDING;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "reviewer_id")
	private User reviewer;

	@Column(name = "reviewed_at")
	private Instant reviewedAt;

	@Column(name = "rejection_reason", length = 500)
	private String rejectionReason;

	@Column(name = "created_at", nullable = false, updatable = false)
	@CreationTimestamp
	private Instant createdAt;

	@Column(name = "updated_at", nullable = false)
	@UpdateTimestamp
	private Instant updatedAt;
}
