package rma.project.rma.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import rma.project.rma.entity.Voucher;
import rma.project.rma.entity.VoucherItemLine;
import rma.project.rma.entity.VoucherSignatureEntry;
import rma.project.rma.entity.VoucherStatus;

public record VoucherResponse(
		Long id,
		String voucherNumber,
		Long memberId,
		String memberCompanyName,
		LocalDate recordingDate,
		Long fieldAgentId,
		String fieldAgentEmail,
		BigDecimal totalAmount,
		VoucherStatus status,
		Double gpsLat,
		Double gpsLng,
		List<VoucherItemLineResponse> items,
		List<VoucherSignatureResponse> signatures,
		Instant createdAt,
		Instant updatedAt) {

	public static VoucherResponse from(Voucher v) {
		return new VoucherResponse(
				v.getId(),
				v.getVoucherNumber(),
				v.getMember().getId(),
				v.getMember().getCompanyName(),
				v.getRecordingDate(),
				v.getFieldAgent().getId(),
				v.getFieldAgent().getEmail(),
				v.getTotalAmount(),
				v.getStatus(),
				v.getGpsLat(),
				v.getGpsLng(),
				mapItems(v.getItems()),
				mapSignatures(v.getSignatures()),
				v.getCreatedAt(),
				v.getUpdatedAt());
	}

	private static List<VoucherItemLineResponse> mapItems(List<VoucherItemLine> items) {
		if (items == null || items.isEmpty()) {
			return List.of();
		}
		return items.stream()
				.map(
						i -> new VoucherItemLineResponse(
								i.getMineralId(),
								i.getMineralName(),
								i.getQuantityKg(),
								i.getUnitPrice(),
								i.getTotalPrice()))
				.toList();
	}

	private static List<VoucherSignatureResponse> mapSignatures(List<VoucherSignatureEntry> sigs) {
		if (sigs == null || sigs.isEmpty()) {
			return List.of();
		}
		return sigs.stream()
				.map(
						s -> new VoucherSignatureResponse(
								s.getRole(),
								s.isCertified(),
								s.getSignedByName(),
								s.getCertificationText(),
								s.getSignedAt()))
				.toList();
	}
}
