package rma.project.rma.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import rma.project.rma.entity.RecoveryCase;
import rma.project.rma.entity.User;

public record RecoveryCaseResponse(
		Long id,
		String referenceNumber,
		Long memberId,
		String memberName,
		Long staffId,
		String staffName,
		LocalDate recoveryDate,
		String recoveryType,
		String periodUnderReview,
		BigDecimal expectedAmount,
		BigDecimal amountRecovered,
		BigDecimal outstandingBalance,
		String paymentMethod,
		String paymentReference,
		String status,
		String priority,
		String province,
		String district,
		String sector,
		String cell,
		String village,
		String workArea,
		String companyRepresentative,
		String representativeContact,
		String companyResponse,
		LocalDate commitmentDate,
		boolean followUpRequired,
		LocalDate nextFollowUpDate,
		String summary,
		String notes,
		Instant createdAt,
		Instant updatedAt
) {

	public static RecoveryCaseResponse from(RecoveryCase recoveryCase) {
		return new RecoveryCaseResponse(
				recoveryCase.getId(),
				recoveryCase.getReferenceNumber(),
				recoveryCase.getMember() != null ? recoveryCase.getMember().getId() : null,
				recoveryCase.getMember() != null ? recoveryCase.getMember().getCompanyName() : null,
				recoveryCase.getStaff() != null ? recoveryCase.getStaff().getId() : null,
				fullName(recoveryCase.getStaff()),
				recoveryCase.getRecoveryDate(),
				recoveryCase.getRecoveryType(),
				recoveryCase.getPeriodUnderReview(),
				recoveryCase.getExpectedAmount(),
				recoveryCase.getAmountRecovered(),
				recoveryCase.getOutstandingBalance(),
				recoveryCase.getPaymentMethod(),
				recoveryCase.getPaymentReference(),
				recoveryCase.getStatus(),
				recoveryCase.getPriority(),
				recoveryCase.getProvince(),
				recoveryCase.getDistrict(),
				recoveryCase.getSector(),
				recoveryCase.getCell(),
				recoveryCase.getVillage(),
				recoveryCase.getWorkArea(),
				recoveryCase.getCompanyRepresentative(),
				recoveryCase.getRepresentativeContact(),
				recoveryCase.getCompanyResponse(),
				recoveryCase.getCommitmentDate(),
				recoveryCase.isFollowUpRequired(),
				recoveryCase.getNextFollowUpDate(),
				recoveryCase.getSummary(),
				recoveryCase.getNotes(),
				recoveryCase.getCreatedAt(),
				recoveryCase.getUpdatedAt());
	}

	private static String fullName(User user) {
		if (user == null) {
			return null;
		}
		return (user.getFirstName() + " " + user.getLastName()).trim();
	}
}
