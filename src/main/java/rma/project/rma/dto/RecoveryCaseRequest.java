package rma.project.rma.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;

public record RecoveryCaseRequest(
		@NotNull Long memberId,
		@NotNull LocalDate recoveryDate,
		@NotBlank @Size(max = 60) String recoveryType,
		@Size(max = 40) String periodUnderReview,
		@NotNull @DecimalMin("0") BigDecimal expectedAmount,
		@NotNull @DecimalMin("0") BigDecimal amountRecovered,
		@NotNull @DecimalMin("0") BigDecimal outstandingBalance,
		@Size(max = 40) String paymentMethod,
		@Size(max = 120) String paymentReference,
		@NotBlank @Size(max = 30) String status,
		@NotBlank @Size(max = 20) String priority,
		@NotBlank @Size(max = 100) String province,
		@NotBlank @Size(max = 100) String district,
		@NotBlank @Size(max = 100) String sector,
		@NotBlank @Size(max = 100) String cell,
		@NotBlank @Size(max = 100) String village,
		@Size(max = 200) String workArea,
		@Size(max = 200) String companyRepresentative,
		@Pattern(regexp = FieldFormats.PHONE, message = FieldFormats.PHONE_MESSAGE) String representativeContact,
		@Size(max = 2000) String companyResponse,
		LocalDate commitmentDate,
		boolean followUpRequired,
		LocalDate nextFollowUpDate,
		@NotBlank @Size(max = 4000) String summary,
		@Size(max = 2000) String notes,
		@Size(max = 255) String pdfFileName,
		@Size(max = 100) String pdfContentType,
		@Size(max = 10_000_000) String pdfBase64
) {}
