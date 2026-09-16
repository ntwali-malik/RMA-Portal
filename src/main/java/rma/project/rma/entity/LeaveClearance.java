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
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

@Entity
@Table(name = "leave_clearances")
@Getter
@Setter
public class LeaveClearance {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "staff_id", nullable = false)
	private User staff;

	@Column(nullable = false, length = 200)
	private String name;

	@Column(nullable = false, length = 200)
	private String title;

	@Column(length = 200)
	private String department;

	@Enumerated(EnumType.STRING)
	@Column(name = "leave_type", nullable = false, length = 30)
	private LeaveType leaveType;

	@Column(nullable = false, length = 2000)
	private String reason;

	@Column(name = "start_date", nullable = false)
	private LocalDate startDate;

	@Column(name = "end_date", nullable = false)
	private LocalDate endDate;

	@Column(name = "resumption_date")
	private LocalDate resumptionDate;

	@Column(nullable = false)
	private Integer days;

	@Column(name = "relieving_officer", nullable = false, length = 200)
	private String relievingOfficer;

	@Column(name = "handover_notes", length = 2000)
	private String handoverNotes;

	@Column(name = "contact_phone", length = 50)
	private String contactPhone;

	@Column(name = "contact_address", length = 500)
	private String contactAddress;

	@Column(name = "done_at_kigali_on", nullable = false)
	private LocalDate doneAtKigaliOn;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 20)
	private LeaveClearanceStatus status = LeaveClearanceStatus.PENDING;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "reviewer_id")
	private User reviewer;

	@Column(name = "reviewed_at")
	private Instant reviewedAt;

	@Column(name = "rejection_reason", length = 500)
	private String rejectionReason;

	@Column(name = "pdf_file_name", length = 255)
	private String pdfFileName;

	@Column(name = "pdf_content_type", length = 100)
	private String pdfContentType;

	@Lob
	@Column(name = "pdf_data")
	private byte[] pdfData;

	@Column(name = "created_at", nullable = false, updatable = false)
	@CreationTimestamp
	private Instant createdAt;

	@Column(name = "updated_at", nullable = false)
	@UpdateTimestamp
	private Instant updatedAt;
}
