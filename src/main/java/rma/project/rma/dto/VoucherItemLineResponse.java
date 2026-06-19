package rma.project.rma.dto;

import java.math.BigDecimal;

public record VoucherItemLineResponse(
		Long mineralId, String mineralName, BigDecimal quantityKg, BigDecimal unitPrice, BigDecimal totalPrice) {}
