package rma.project.rma.security;

/** SpEL role expressions reused in {@code @PreAuthorize}. */
public final class RoleExpressions {

	public static final String ADMIN = "hasRole('ADMIN')";

	public static final String OPERATION_ACCESS = "hasAnyRole('ADMIN', 'OPMGR')";

	/** Mining company self-service portal (the service also checks the role, since Admin holds every role). */
	public static final String MINING_COMPANY = "hasRole('MCOMPANY')";

	public static final String MEMBER_CREATE = "hasAnyRole('ADMIN', 'OPMGR')";

	public static final String MINERAL_TRANSACTION_READ_ACCESS = "hasAnyRole('ADMIN', 'FINANCE', 'MTRADER', 'EXSEC', 'OPMGR', 'CHAIRMAN')";

	/** Recovery officers assisting finance — read-only staff access. */
	public static final String RECOVERY_OFFICER_ACCESS =
			"(hasRole('STAFF') and @staffFunctionAuth.isRecoveryOfficer(authentication))";

	/** List/get contributions — recovery officers see the full register (same scope as finance). */
	public static final String MINERAL_TRANSACTION_LIST_ACCESS =
			"hasAnyRole('ADMIN', 'FINANCE', 'MTRADER', 'EXSEC', 'OPMGR', 'CHAIRMAN') or " + RECOVERY_OFFICER_ACCESS;

	/** Members/minerals catalog for contribution screens (read-only for recovery officers). */
	public static final String MINERAL_CATALOG_READ_ACCESS = MINERAL_TRANSACTION_LIST_ACCESS;

	public static final String MINERAL_TRANSACTION_WRITE_ACCESS =
			"hasAnyRole('ADMIN', 'MTRADER', 'OPMGR') or " + RECOVERY_OFFICER_ACCESS;

	/** @deprecated use {@link #MINERAL_TRANSACTION_READ_ACCESS} or {@link #MINERAL_TRANSACTION_WRITE_ACCESS} */
	public static final String MINERAL_TRANSACTION_ACCESS = MINERAL_TRANSACTION_READ_ACCESS;

	public static final String MEMBER_MUTATE = "hasRole('ADMIN') or @memberAuth.canMutateMember(#id)";

	/** Mine Engineers and Recovery Officers (STAFF) may add and edit any member, but not delete. */
	public static final String MEMBER_EDITOR_STAFF_ACCESS =
			"(hasRole('STAFF') and @staffFunctionAuth.isMemberEditor(authentication))";

	public static final String MEMBER_READ_ACCESS = MINERAL_CATALOG_READ_ACCESS + " or " + MEMBER_EDITOR_STAFF_ACCESS;

	public static final String MEMBER_CREATE_ACCESS = MEMBER_CREATE + " or " + MEMBER_EDITOR_STAFF_ACCESS;

	public static final String MEMBER_UPDATE_ACCESS = MEMBER_MUTATE + " or " + MEMBER_EDITOR_STAFF_ACCESS;

	public static final String INVOICE_READ_ACCESS = "hasAnyRole('ADMIN', 'FINANCE', 'EXSEC', 'CHAIRMAN')";

	/** Org-wide read on operational registers (field work, incidents, recovery) — no mutations. */
	public static final String EXECUTIVE_OVERVIEW_READ_ACCESS =
			"hasAnyRole('ADMIN', 'OPMGR', 'EXSEC', 'FINANCE', 'CHAIRMAN')";

	private RoleExpressions() {}
}
