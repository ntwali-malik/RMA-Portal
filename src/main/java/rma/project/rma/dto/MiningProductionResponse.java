package rma.project.rma.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import rma.project.rma.entity.MiningProduction;

public record MiningProductionResponse(
		Long id,
		Long memberId,
		Long mineralId,
		String mineralName,
		String unit,
		LocalDate productionDate,
		BigDecimal quantity,
		String grade,
		String siteName,
		String notes,
		Instant createdAt,
		Instant updatedAt) {

	public static MiningProductionResponse from(MiningProduction p) {
		return new MiningProductionResponse(
				p.getId(),
				p.getMember() != null ? p.getMember().getId() : null,
				p.getMineral() != null ? p.getMineral().getId() : null,
				p.getMineral() != null ? p.getMineral().getName() : null,
				p.getMineral() != null ? p.getMineral().getUnit() : null,
				p.getProductionDate(),
				p.getQuantity(),
				p.getGrade(),
				p.getSiteName(),
				p.getNotes(),
				p.getCreatedAt(),
				p.getUpdatedAt());
	}
}
