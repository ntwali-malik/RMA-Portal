package rma.project.rma.dto;

import java.math.BigDecimal;
import java.time.Instant;
import rma.project.rma.entity.Mineral;

public record MineralResponse(
		Long id, String name, String unit, BigDecimal price, Instant createdAt, Instant updatedAt) {

	public static MineralResponse from(Mineral m) {
		return new MineralResponse(
				m.getId(),
				m.getName(),
				m.getUnit(),
				m.getPrice(),
				m.getCreatedAt(),
				m.getUpdatedAt());
	}
}
