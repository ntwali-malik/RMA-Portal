package rma.project.rma.entity;

import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.Set;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

@Entity
@Table(
		name = "members",
		uniqueConstraints = {
				@UniqueConstraint(name = "uk_members_tin_number", columnNames = "tin_number"),
				@UniqueConstraint(name = "uk_members_mining_license", columnNames = "mining_license_number"),
				@UniqueConstraint(name = "uk_members_trader_license", columnNames = "trader_license_number")
		}
)
@Getter
@Setter
public class Member {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@Column(name = "company_name", nullable = false, length = 200)
	private String companyName;

	@Column(name = "tin_number", nullable = false, length = 64)
	private String tinNumber;

	@Column(name = "mining_license_number", length = 64)
	private String miningLicenseNumber;

	@Column(name = "mining_license_expiry")
	private LocalDate miningLicenseExpiry;

	/** Company, cooperative or exploration; only set for mining company members. */
	@Enumerated(EnumType.STRING)
	@Column(name = "mining_category", length = 16)
	private MiningCategory miningCategory;

	@Column(name = "trader_license_number", length = 64)
	private String traderLicenseNumber;

	@Column(name = "trader_license_expiry")
	private LocalDate traderLicenseExpiry;

	@Column(nullable = false, length = 100)
	private String district;

	@Column(length = 100)
	private String province;

	@Column(length = 100)
	private String sector;

	@Column(length = 100)
	private String cell;

	@Column(length = 100)
	private String village;

	@Column(name = "representative_name", nullable = false, length = 150)
	private String representativeName;

	@Column(name = "mine_manager", length = 150)
	private String mineManager;

	@Column(name = "mine_manager_phone", length = 50)
	private String mineManagerPhone;

	@Column(name = "mine_engineer", length = 150)
	private String mineEngineer;

	@Column(name = "mine_engineer_phone", length = 50)
	private String mineEngineerPhone;

	@Column(name = "environmentalist", length = 150)
	private String environmentalist;

	@Column(name = "environmentalist_phone", length = 50)
	private String environmentalistPhone;

	@Column(name = "geologist", length = 150)
	private String geologist;

	@Column(name = "geologist_phone", length = 50)
	private String geologistPhone;

	@Column(name = "operations_manager", length = 150)
	private String operationsManager;

	@Column(name = "operations_manager_contact", length = 50)
	private String operationsManagerContact;

	@Column(name = "chief_finance_officer", length = 150)
	private String chiefFinanceOfficer;

	@Column(name = "chief_finance_officer_contact", length = 50)
	private String chiefFinanceOfficerContact;

	@Column(nullable = false, length = 50)
	private String phone;

	@Column(nullable = false, length = 255)
	private String email;

	@ElementCollection(fetch = FetchType.EAGER)
	@CollectionTable(name = "member_roles", joinColumns = @JoinColumn(name = "member_id"))
	@Enumerated(EnumType.STRING)
	@Column(name = "role", length = 32)
	private Set<MemberType> roles = new HashSet<>();

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 16)
	private MemberStatus status = MemberStatus.ACTIVE;

	@Column(name = "created_at", nullable = false, updatable = false)
	@CreationTimestamp
	private Instant createdAt;

	@Column(name = "updated_at", nullable = false)
	@UpdateTimestamp
	private Instant updatedAt;

	public boolean isMiningCompany() {
		return roles != null && roles.contains(MemberType.MINING_COMPANY);
	}

	public boolean isMineralTrader() {
		return roles != null && roles.contains(MemberType.MINERAL_TRADER);
	}
}
