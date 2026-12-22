package rma.project.rma.entity;

public enum LicenseType {

	MINING("Mining licence"),
	TRADER("Trader licence");

	private final String displayName;

	LicenseType(String displayName) {
		this.displayName = displayName;
	}

	public String getDisplayName() {
		return displayName;
	}
}
