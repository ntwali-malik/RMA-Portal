package rma.project.rma.entity;

import java.math.BigDecimal;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** One mineral line stored as JSON on {@link Voucher}. */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class VoucherItemLine {

	private Long mineralId;
	private String mineralName;
	private BigDecimal quantityKg;
	private BigDecimal unitPrice;
	private BigDecimal totalPrice;
}
