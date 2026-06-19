package rma.project.rma.dto;

import java.math.BigDecimal;
import rma.project.rma.entity.PettyCashSpendingItem;

public record PettyCashSpendingItemResponse(String label, BigDecimal amount, int lineOrder) {

	public static PettyCashSpendingItemResponse from(PettyCashSpendingItem item) {
		return new PettyCashSpendingItemResponse(item.getLabel(), item.getAmount(), item.getLineOrder());
	}
}
