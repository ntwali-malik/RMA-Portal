package rma.project.rma.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import rma.project.rma.entity.Member;
import rma.project.rma.entity.Mineral;
import rma.project.rma.entity.MineralSaleType;
import rma.project.rma.entity.MineralTransaction;
import rma.project.rma.entity.TransactionBatch;
import rma.project.rma.entity.TransactionStatus;
import rma.project.rma.entity.User;

public record MineralTransactionResponse(
		Long id,
		Long batchId,
		LocalDate batchDate,
		Long sellerId,
		String sellerName,
		Long buyerId,
		String buyerName,
		Long mineralId,
		String mineralName,
		BigDecimal quantity,
		BigDecimal unitPrice,
		BigDecimal totalAmount,
		TransactionStatus status,
		MineralSaleType saleType,
		Long recordedById,
		String recordedByName,
		LocalDate transactionDate,
		Instant createdAt
) {

	public static MineralTransactionResponse from(MineralTransaction tx) {
		return new MineralTransactionResponse(
				tx.getId(),
				tx.getBatch() != null ? tx.getBatch().getId() : null,
				tx.getBatch() != null ? tx.getBatch().getBatchDate() : null,
				tx.getSeller() != null ? tx.getSeller().getId() : null,
				memberName(tx.getSeller()),
				buyerId(tx.getBatch()),
				buyerName(tx.getBatch()),
				tx.getMineral() != null ? tx.getMineral().getId() : null,
				mineralName(tx.getMineral()),
				tx.getQuantity(),
				tx.getUnitPrice(),
				tx.getTotalAmount(),
				tx.getStatus(),
				tx.getSaleType() != null ? tx.getSaleType() : MineralSaleType.PRIMARY,
				tx.getBatch() != null && tx.getBatch().getRecordedBy() != null ? tx.getBatch().getRecordedBy().getId() : null,
				tx.getBatch() != null ? userName(tx.getBatch().getRecordedBy()) : null,
				tx.getTransactionDate(),
				tx.getCreatedAt());
	}

	private static Long buyerId(TransactionBatch batch) {
		return batch != null && batch.getBuyer() != null ? batch.getBuyer().getId() : null;
	}

	private static String buyerName(TransactionBatch batch) {
		return batch != null ? memberName(batch.getBuyer()) : null;
	}

	private static String memberName(Member member) {
		return member != null ? member.getCompanyName() : null;
	}

	private static String mineralName(Mineral mineral) {
		return mineral != null ? mineral.getName() : null;
	}

	private static String userName(User user) {
		if (user == null) {
			return null;
		}
		String first = user.getFirstName() != null ? user.getFirstName().trim() : "";
		String last = user.getLastName() != null ? user.getLastName().trim() : "";
		String combined = (first + " " + last).trim();
		return combined.isEmpty() ? user.getEmail() : combined;
	}
}
