package rma.project.rma.dto;

import jakarta.validation.constraints.DecimalMin;
import java.math.BigDecimal;
import java.time.LocalDate;

public record RecordTraderMonthlyContributionRequest(
		@DecimalMin("0.01") BigDecimal amount,
		LocalDate paymentDate,
		String paymentMethod,
		String referenceNumber,
		String notes
) {}
