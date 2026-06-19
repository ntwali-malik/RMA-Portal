package rma.project.rma.dto;

import jakarta.validation.constraints.DecimalMin;
import java.math.BigDecimal;
import java.time.LocalDate;
import rma.project.rma.entity.MineralSaleType;
import rma.project.rma.entity.TransactionStatus;

public record UpdateMineralTransactionRequest(
		Long sellerId,
		Long batchId,
		Long buyerId,
		Long mineralId,
		@DecimalMin(value = "0.0", inclusive = false) BigDecimal quantity,
		/** Required for PRIMARY sales; ignored for LOCAL (stored as zero). */
		@DecimalMin(value = "0.0", inclusive = true) BigDecimal unitPrice,
		TransactionStatus status,
		MineralSaleType saleType,
		LocalDate transactionDate
) {}
