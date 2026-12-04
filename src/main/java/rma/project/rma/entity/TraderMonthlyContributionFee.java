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
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

@Entity
@Table(
		name = "trader_monthly_contribution_fees",
		uniqueConstraints = {
				@UniqueConstraint(
						name = "uk_trader_monthly_contribution_trader_month",
						columnNames = {"trader_id", "billing_month"})
		})
@Getter
@Setter
public class TraderMonthlyContributionFee {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "trader_id", nullable = false)
	private Member trader;

	@Column(name = "billing_month", nullable = false, length = 7)
	private String billingMonth;

	@Enumerated(EnumType.STRING)
	@Column(name = "status", nullable = false, length = 20)
	private TraderMonthlyContributionStatus status = TraderMonthlyContributionStatus.UNPAID;

	@Column(name = "amount_due", nullable = false, precision = 19, scale = 2)
	private BigDecimal amountDue;

	@Column(name = "amount_paid", nullable = false, precision = 19, scale = 2)
	private BigDecimal amountPaid = BigDecimal.ZERO;

	@Enumerated(EnumType.STRING)
	@Column(name = "currency", nullable = false, length = 3)
	private CurrencyCode currency = CurrencyCode.RWF;

	@Column(name = "payment_date")
	private LocalDate paymentDate;

	@Column(name = "payment_method", length = 50)
	private String paymentMethod;

	@Column(name = "reference_number", length = 100)
	private String referenceNumber;

	@Column(name = "notes", length = 500)
	private String notes;

	@Column(name = "paid_at")
	private Instant paidAt;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "recorded_by_id")
	private User recordedBy;

	@CreationTimestamp
	@Column(name = "created_at", nullable = false, updatable = false)
	private Instant createdAt;

	@UpdateTimestamp
	@Column(name = "updated_at", nullable = false)
	private Instant updatedAt;
}
