package rma.project.rma.dto;

import java.math.BigDecimal;
import java.time.Instant;
import rma.project.rma.entity.Employee;

public record EmployeeResponse(
		Long id,
		String fullName,
		String jobTitle,
		BigDecimal defaultSalary,
		BigDecimal defaultTransport,
		BigDecimal defaultCommunication,
		boolean active,
		Instant createdAt,
		Instant updatedAt
) {

	public static EmployeeResponse from(Employee employee) {
		return new EmployeeResponse(
				employee.getId(),
				employee.getFullName(),
				employee.getJobTitle(),
				employee.getDefaultSalary(),
				employee.getDefaultTransport(),
				employee.getDefaultCommunication(),
				employee.isActive(),
				employee.getCreatedAt(),
				employee.getUpdatedAt());
	}
}
