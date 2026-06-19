package rma.project.rma.dto;

import java.time.Instant;
import rma.project.rma.entity.VoucherSignatureRole;

public record VoucherSignatureResponse(
		VoucherSignatureRole role,
		boolean certified,
		String signedByName,
		String certificationText,
		Instant signedAt) {}
