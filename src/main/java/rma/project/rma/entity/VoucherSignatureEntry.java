package rma.project.rma.entity;

import java.time.Instant;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** Checkbox attestation stored as JSON on {@link Voucher}. */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class VoucherSignatureEntry {

	private VoucherSignatureRole role;
	private boolean certified;
	private String signedByName;
	private String certificationText;
	private Instant signedAt;
}
