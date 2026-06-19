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
import jakarta.persistence.UniqueConstraint;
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
@Table(
		name = "invoices",
		uniqueConstraints = {
				@UniqueConstraint(name = "uk_invoices_reference", columnNames = "invoice_reference"),
				@UniqueConstraint(name = "uk_invoices_trader_month", columnNames = {"trader_id", "billing_month"})
		})
@Getter
@Setter
public class Invoice {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@Column(name = "invoice_reference", nullable = false, length = 64)
	private String invoiceReference;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "trader_id", nullable = false)
	private Member trader;

	@Column(name = "billing_month", nullable = false, length = 7)
	private String billingMonth;

	@Enumerated(EnumType.STRING)
	@Column(name = "status", nullable = false, length = 20)
	private InvoiceStatus status = InvoiceStatus.ISSUED;

	@Column(name = "amount_due", nullable = false, precision = 19, scale = 2)
	private BigDecimal amountDue;

	@Column(name = "amount_paid", nullable = false, precision = 19, scale = 2)
	private BigDecimal amountPaid = BigDecimal.ZERO;

	@Enumerated(EnumType.STRING)
	@Column(name = "currency", nullable = false, length = 3)
	private CurrencyCode currency = CurrencyCode.RWF;

	@Column(name = "transaction_count", nullable = false)
	private int transactionCount;

	@Column(name = "issued_at", nullable = false)
	private Instant issuedAt;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "issued_by_id", nullable = false)
	private User issuedBy;

	@Column(name = "due_date", nullable = false)
	private LocalDate dueDate;

	@Column(name = "paid_at")
	private Instant paidAt;

	@Column(name = "notes", length = 500)
	private String notes;

	@OneToMany(mappedBy = "invoice", cascade = CascadeType.ALL, orphanRemoval = true)
	@OrderBy("lineOrder ASC")
	private List<InvoiceLineItem> lineItems = new ArrayList<>();

	@OneToMany(mappedBy = "invoice", cascade = CascadeType.ALL, orphanRemoval = true)
	@OrderBy("paymentDate DESC, id DESC")
	private List<InvoicePayment> payments = new ArrayList<>();

	@CreationTimestamp
	@Column(name = "created_at", nullable = false, updatable = false)
	private Instant createdAt;

	@UpdateTimestamp
	@Column(name = "updated_at", nullable = false)
	private Instant updatedAt;
}
