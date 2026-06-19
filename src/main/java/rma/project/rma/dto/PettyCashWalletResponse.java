package rma.project.rma.dto;

import java.math.BigDecimal;
import java.time.Instant;
import rma.project.rma.entity.CurrencyCode;
import rma.project.rma.entity.PettyCashWallet;

public record PettyCashWalletResponse(
		Long id,
		String name,
		BigDecimal balance,
		CurrencyCode currency,
		boolean active,
		Instant updatedAt
) {

	public static PettyCashWalletResponse from(PettyCashWallet wallet) {
		return new PettyCashWalletResponse(
				wallet.getId(),
				wallet.getName(),
				wallet.getBalance(),
				wallet.getCurrency(),
				wallet.isActive(),
				wallet.getUpdatedAt());
	}
}
