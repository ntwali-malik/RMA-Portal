package rma.project.rma.entity;

/** Kind of mining company member, chosen when the member has the MINING_COMPANY role. */
public enum MiningCategory {

	COOPERATIVE("Cooperative"),
	EXPLORATION("Exploration");

	private final String displayName;

	MiningCategory(String displayName) {
		this.displayName = displayName;
	}

	public String getDisplayName() {
		return displayName;
	}
}
