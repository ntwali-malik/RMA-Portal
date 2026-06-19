package rma.project.rma.entity;

import com.fasterxml.jackson.annotation.JsonValue;

public enum StaffFunction {

	GEOLOGIST("Geologist"),
	ENVIRONMENTALIST("Environmentalist"),
	MINE_ENGINEER("Mine Engineer"),
	RECOVERY_OFFICER("Recovery Officer"),
	ENVIRONMENTAL_COORDINATOR("Environmental Coordinator");

	private final String displayName;

	StaffFunction(String displayName) {
		this.displayName = displayName;
	}

	@JsonValue
	public String getDisplayName() {
		return displayName;
	}
}
