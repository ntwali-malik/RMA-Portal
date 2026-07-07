package rma.project.rma.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import rma.project.rma.entity.Member;
import rma.project.rma.entity.TransactionBatch;
import rma.project.rma.entity.User;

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
				userName(batch.getRecordedBy()),
				batch.getCreatedAt());
	}

	private static String memberName(Member member) {
		return member != null ? member.getCompanyName() : null;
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
