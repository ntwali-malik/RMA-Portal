package rma.project.rma.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;
import org.hibernate.annotations.UpdateTimestamp;

/** Mineral production recorded by a mining company member. */
@Entity
@Table(name = "mining_productions")
@Getter
@Setter
public class MiningProduction {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "member_id", nullable = false)
	@OnDelete(action = OnDeleteAction.CASCADE)
	private Member member;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "mineral_id", nullable = false)
	@OnDelete(action = OnDeleteAction.CASCADE)
	private Mineral mineral;

	@Column(name = "production_date", nullable = false)
	private LocalDate productionDate;

	/** Quantity in the mineral's unit (see {@link Mineral#getUnit()}). */
	@Column(nullable = false, precision = 19, scale = 4)
	private BigDecimal quantity;

	@Column(length = 50)
	private String grade;

	@Column(name = "site_name", length = 200)
	private String siteName;

	@Column(length = 1000)
	private String notes;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "recorded_by_id")
	@OnDelete(action = OnDeleteAction.SET_NULL)
	private User recordedBy;

	@CreationTimestamp
	@Column(name = "created_at", nullable = false, updatable = false)
	private Instant createdAt;

	@UpdateTimestamp
	@Column(name = "updated_at")
	private Instant updatedAt;
}
