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
import java.util.ArrayList;
import java.util.List;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.annotations.UpdateTimestamp;
import org.hibernate.type.SqlTypes;

@Entity
@Table(
		name = "vouchers",
		uniqueConstraints = @UniqueConstraint(name = "uk_vouchers_voucher_number", columnNames = "voucher_number")
)
@Getter
@Setter
public class Voucher {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@Column(name = "voucher_number", nullable = false, length = 64)
	private String voucherNumber;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "member_id", nullable = false)
	private Member member;

	@Column(name = "recording_date", nullable = false)
	private LocalDate recordingDate;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "field_agent_id", nullable = false)
	private User fieldAgent;

	@Column(name = "total_amount", nullable = false, precision = 19, scale = 4)
	private BigDecimal totalAmount;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 16)
	private VoucherStatus status = VoucherStatus.DRAFT;

	@Column(name = "gps_lat")
	private Double gpsLat;

	@Column(name = "gps_lng")
	private Double gpsLng;

	@JdbcTypeCode(SqlTypes.JSON)
	@Column(name = "items", columnDefinition = "jsonb")
	private List<VoucherItemLine> items = new ArrayList<>();

	@JdbcTypeCode(SqlTypes.JSON)
	@Column(name = "signatures", columnDefinition = "jsonb")
	private List<VoucherSignatureEntry> signatures = new ArrayList<>();

	@Column(name = "created_at", nullable = false, updatable = false)
	@CreationTimestamp
	private Instant createdAt;

	@Column(name = "updated_at", nullable = false)
	@UpdateTimestamp
	private Instant updatedAt;
}
