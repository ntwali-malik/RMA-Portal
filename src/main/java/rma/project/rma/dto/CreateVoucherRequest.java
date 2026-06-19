package rma.project.rma.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import java.time.LocalDate;
import java.util.List;
import rma.project.rma.entity.VoucherStatus;

/**
 * Total amount is derived on the server from line items (quantity × unit price). GPS fields are
 * optional and are expected from the device location API.
 */
public record CreateVoucherRequest(
		@NotNull Long memberId,
		@NotNull LocalDate recordingDate,
		VoucherStatus status,
		Long fieldAgentUserId,
		Double gpsLat,
		Double gpsLng,
		@NotEmpty @Valid List<VoucherLineRequest> items,
		@Valid List<VoucherSignatureInput> signatures) {}
