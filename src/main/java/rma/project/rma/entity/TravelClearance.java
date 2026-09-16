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
@Table(name = "travel_clearances")
@Getter
@Setter
public class TravelClearance {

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

	@Column(name = "authorized_destination", nullable = false, length = 500)
	private String authorizedDestination;

	@Column(nullable = false, length = 2000)
	private String purpose;

	@Column(nullable = false, length = 200)
	private String sponsor;

	@Column(name = "departure_date", nullable = false)
	private LocalDate departureDate;

	@Column(name = "return_date", nullable = false)
	private LocalDate returnDate;

	@Column(nullable = false)
	private Integer days;

	@Column(name = "done_at_kigali_on", nullable = false)
	private LocalDate doneAtKigaliOn;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 20)
	private TravelClearanceStatus status = TravelClearanceStatus.PENDING;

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
