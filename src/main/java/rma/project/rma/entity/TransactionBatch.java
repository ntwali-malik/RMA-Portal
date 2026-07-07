package rma.project.rma.entity;

import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import jakarta.persistence.Id;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.Column;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

@Entity
@Table(name = "transaction_batches")
@Getter
@Setter
public class TransactionBatch {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    // Trader (PHILBERT TRADING MINERALS LTD)
    @ManyToOne
    @JoinColumn(name = "buyer_id", nullable = false)
    private Member buyer;

    @Column(name = "purchase_date", nullable = false)
    private LocalDate batchDate;

    // Totals (optional but important)
    @Column(name = "total_amount", precision = 19, scale = 4)
    private BigDecimal totalAmount;

    @ManyToOne
    @JoinColumn(name = "recorded_by_id")
    private User recordedBy;

    @CreationTimestamp
    private Instant createdAt;
}

