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
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

@Entity
@Table(name = "recovery_cases")
@Getter
@Setter
public class RecoveryCase {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@Column(name = "reference_number", nullable = false, unique = true, length = 30)
	private String referenceNumber;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "member_id", nullable = false)
	private Member member;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "staff_id", nullable = false)
	private User staff;

	@Column(name = "recovery_date", nullable = false)
	private LocalDate recoveryDate;

	@Column(name = "recovery_type", nullable = false, length = 60)
	private String recoveryType;

	@Column(name = "period_under_review", length = 40)
	private String periodUnderReview;

	@Column(name = "expected_amount", nullable = false, precision = 19, scale = 4)
	private BigDecimal expectedAmount = BigDecimal.ZERO;

	@Column(name = "amount_recovered", nullable = false, precision = 19, scale = 4)
	private BigDecimal amountRecovered = BigDecimal.ZERO;

	@Column(name = "outstanding_balance", nullable = false, precision = 19, scale = 4)
	private BigDecimal outstandingBalance = BigDecimal.ZERO;

	@Column(name = "payment_method", length = 40)
	private String paymentMethod;

	@Column(name = "payment_reference", length = 120)
	private String paymentReference;

	@Column(nullable = false, length = 30)
	private String status;

	@Column(nullable = false, length = 20)
	private String priority = "MEDIUM";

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

	@Column(name = "work_area", length = 200)
	private String workArea;

	@Column(name = "company_representative", length = 200)
	private String companyRepresentative;

	@Column(name = "representative_contact", length = 50)
	private String representativeContact;

	@Column(name = "company_response", length = 2000)
	private String companyResponse;

	@Column(name = "commitment_date")
	private LocalDate commitmentDate;

	@Column(name = "follow_up_required", nullable = false)
	private boolean followUpRequired = false;

	@Column(name = "next_follow_up_date")
	private LocalDate nextFollowUpDate;

	@Column(nullable = false, length = 4000)
	private String summary;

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
