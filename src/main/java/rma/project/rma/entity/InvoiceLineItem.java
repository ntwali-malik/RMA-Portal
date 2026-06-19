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
import java.math.BigDecimal;
import java.time.LocalDate;
import lombok.Getter;
import lombok.Setter;

@Entity
@Table(name = "invoice_line_items")
@Getter
@Setter
public class InvoiceLineItem {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "invoice_id", nullable = false)
	private Invoice invoice;

	@Column(name = "transaction_id")
	private Long transactionId;

	@Column(name = "transaction_date", nullable = false)
	private LocalDate transactionDate;

	@Column(name = "mining_company", nullable = false, length = 200)
	private String miningCompany;

	@Column(name = "mineral_name", nullable = false, length = 100)
	private String mineralName;

	@Column(name = "quantity_kg", nullable = false, precision = 19, scale = 4)
	private BigDecimal quantityKg;

	@Column(name = "unit_price_rwf", nullable = false, precision = 19, scale = 4)
	private BigDecimal unitPriceRwf;

	@Column(name = "total_amount_rwf", nullable = false, precision = 19, scale = 2)
	private BigDecimal totalAmountRwf;

	@Enumerated(EnumType.STRING)
	@Column(name = "transaction_status", nullable = false, length = 20)
	private TransactionStatus transactionStatus;

	@Column(name = "line_order", nullable = false)
	private int lineOrder;
}
