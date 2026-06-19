package rma.project.rma.entity;

import java.math.BigDecimal;

public final class ExpenseApprovalRules {

	public static final BigDecimal CHAIRMAN_APPROVAL_THRESHOLD = new BigDecimal("2500000");

	private ExpenseApprovalRules() {
	}

	public static boolean requiresChairmanApproval(BigDecimal amount) {
		return amount != null && amount.compareTo(CHAIRMAN_APPROVAL_THRESHOLD) >= 0;
	}
}
