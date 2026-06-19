package rma.project.rma.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.time.LocalDate;
import rma.project.rma.entity.MineralSaleType;
import rma.project.rma.entity.TransactionStatus;

public record CreateMineralTransactionRequest(
		@NotNull Long sellerId,
		@NotNull Long batchId,
		@NotNull Long mineralId,
		@NotNull @DecimalMin(value = "0.0", inclusive = false) BigDecimal quantity,
		/** Required for PRIMARY sales; omit or null for LOCAL (stored as zero). */
		BigDecimal unitPrice,
		TransactionStatus status,
		MineralSaleType saleType,
		@NotNull LocalDate transactionDate
) {}
