package rma.project.rma.dto;

import jakarta.validation.Valid;
import java.time.LocalDate;
import java.util.List;
import rma.project.rma.entity.VoucherStatus;

public record UpdateVoucherRequest(
		LocalDate recordingDate,
		VoucherStatus status,
		Double gpsLat,
		Double gpsLng,
		@Valid List<VoucherLineRequest> items,
		@Valid List<VoucherSignatureInput> signatures) {}
