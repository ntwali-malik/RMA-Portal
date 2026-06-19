package rma.project.rma.entity;

import jakarta.persistence.CascadeType;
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
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

@Entity
@Table(name = "expenses")
@Getter
@Setter
public class Expense {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@Column(name = "expense_date", nullable = false)
	private LocalDate expenseDate;

	@Enumerated(EnumType.STRING)
	@Column(name = "category", nullable = false, length = 50)
	private ExpenseCategory category;

	@Column(name = "amount", nullable = false, precision = 19, scale = 2)
	private BigDecimal amount;

	@Enumerated(EnumType.STRING)
	@Column(name = "currency", nullable = false, length = 3)
	private CurrencyCode currency;

	// Legacy column kept for backward DB compatibility.
	@Enumerated(EnumType.STRING)
	@Column(name = "payment_method", nullable = false, length = 20)
	private PaymentMethod paymentMethod = PaymentMethod.CASH;

	@Column(name = "description", length = 500)
	private String description;

	@OneToMany(mappedBy = "expense", cascade = CascadeType.ALL, orphanRemoval = true)
	@OrderBy("lineOrder ASC")
	private List<ExpenseItem> items = new ArrayList<>();

	// Who requested
	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "staff_id", nullable = false)
	private User staff;

	@Enumerated(EnumType.STRING)
	@Column(name = "status", nullable = false, length = 30)
	private ExpenseStatus status = ExpenseStatus.PENDING_FINANCE;

	// Finance approval
	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "finance_approver_id")
	private User financeApprover;

	@Column(name = "finance_approved_at")
	private Instant financeApprovedAt;

	// Executive Secretary approval
	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "exsec_approver_id")
	private User exsecApprover;

	@Column(name = "exsec_approved_at")
	private Instant exsecApprovedAt;

	// Chairman approval (required when amount >= threshold)
	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "chairman_approver_id")
	private User chairmanApprover;

	@Column(name = "chairman_approved_at")
	private Instant chairmanApprovedAt;

	// Rejection reason (if any)
	@Column(name = "rejection_reason", length = 500)
	private String rejectionReason;

	@Column(name = "attachment_file_name", length = 255)
	private String attachmentFileName;

	@Column(name = "attachment_content_type", length = 100)
	private String attachmentContentType;

	@jakarta.persistence.Lob
	@Column(name = "attachment_data")
	private byte[] attachmentData;

	// Payment (after approval)
	@Column(name = "paid")
	private boolean paid = false;

	@Column(name = "paid_at")
	private Instant paidAt;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "paid_by_id")
	private User paidBy;

	@CreationTimestamp
	@Column(name = "created_at", nullable = false, updatable = false)
	private Instant createdAt;

	@UpdateTimestamp
	@Column(name = "updated_at", nullable = false)
	private Instant updatedAt;
}
