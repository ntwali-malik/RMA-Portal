package rma.project.rma.entity;

/**
 * Application roles stored as strings on {@link User} (no separate roles table).
 */
public enum UserRole {

	ADMIN("Admin", "Full system administration"),
	STAFF("Staff", "Expense request submitters"),
	FINANCE("Finance", "Financial operations and reporting"),
	EXSEC("E.S", "E.S operations and approvals"),
	CHAIRMAN("Chairman", "Executive oversight and final approval for high-value expenses"),
	MTRADER("Mineral Trader", "Mineral trader operations"),
	MCOMPANY("Mining Company", "Mining company: production, contributions and supply tracking"),
	OPMGR("Operation Manager", "Operational oversight without finance access");

	private final String displayName;
	private final String description;

	UserRole(String displayName, String description) {
		this.displayName = displayName;
		this.description = description;
	}

	public String getDisplayName() {
		return displayName;
	}

	public String getDescription() {
		return description;
	}

}
