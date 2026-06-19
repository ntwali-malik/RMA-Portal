package rma.project.rma.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import rma.project.rma.entity.Member;
import rma.project.rma.entity.TransactionBatch;

public record TransactionBatchResponse(
		Long id,
		Long buyerId,
		String buyerName,
		LocalDate batchDate,
		BigDecimal totalAmount,
		Long recordedById,
		String recordedByName,
		Instant createdAt
) {

	public static TransactionBatchResponse from(TransactionBatch batch) {
		return new TransactionBatchResponse(
				batch.getId(),
				batch.getBuyer() != null ? batch.getBuyer().getId() : null,
				memberName(batch.getBuyer()),
				batch.getBatchDate(),
				batch.getTotalAmount(),
				batch.getRecordedBy() != null ? batch.getRecordedBy().getId() : null,
				memberName(batch.getRecordedBy()),
				batch.getCreatedAt());
	}

	private static String memberName(Member member) {
		return member != null ? member.getCompanyName() : null;
	}
}
