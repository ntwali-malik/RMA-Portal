package rma.project.rma.dto;

import jakarta.validation.constraints.NotNull;
import rma.project.rma.entity.VoucherSignatureRole;

public record VoucherSignatureInput(
		@NotNull VoucherSignatureRole role,
		@NotNull Boolean certified,
		String signedByName) {}
