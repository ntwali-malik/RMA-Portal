package rma.project.rma.service;

import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import rma.project.rma.dto.CreateEmployeeRequest;
import rma.project.rma.dto.EmployeeResponse;
import rma.project.rma.dto.UpdateEmployeeRequest;
import rma.project.rma.entity.Employee;
import rma.project.rma.repository.EmployeeRepository;

@Service
@RequiredArgsConstructor
public class EmployeeCrudService {

	private final EmployeeRepository employeeRepository;

	@Transactional(readOnly = true)
	public List<EmployeeResponse> listAll() {
		return employeeRepository.findAll().stream()
				.sorted((a, b) -> String.CASE_INSENSITIVE_ORDER.compare(a.getFullName(), b.getFullName()))
				.map(EmployeeResponse::from)
				.toList();
	}

	@Transactional(readOnly = true)
	public List<EmployeeResponse> listActive() {
		return employeeRepository.findByActiveTrueOrderByFullNameAsc().stream().map(EmployeeResponse::from).toList();
	}

	@Transactional(readOnly = true)
	public EmployeeResponse getById(Long id) {
		Employee employee =
				employeeRepository.findById(id).orElseThrow(() -> new IllegalArgumentException("Employee not found"));
		return EmployeeResponse.from(employee);
	}

	@Transactional
	public EmployeeResponse create(CreateEmployeeRequest request) {
		Employee employee = new Employee();
		employee.setFullName(request.fullName().trim());
		employee.setJobTitle(trimToNull(request.jobTitle()));
		employee.setDefaultSalary(request.defaultSalary());
		employee.setDefaultTransport(request.defaultTransport());
		employee.setDefaultCommunication(request.defaultCommunication());
		employee.setActive(request.active() == null || request.active());
		return EmployeeResponse.from(employeeRepository.save(employee));
	}

	@Transactional
	public EmployeeResponse update(Long id, UpdateEmployeeRequest request) {
		Employee employee =
				employeeRepository.findById(id).orElseThrow(() -> new IllegalArgumentException("Employee not found"));
		if (StringUtils.hasText(request.fullName())) {
			employee.setFullName(request.fullName().trim());
		}
		if (request.jobTitle() != null) {
			employee.setJobTitle(trimToNull(request.jobTitle()));
		}
		if (request.defaultSalary() != null) {
			employee.setDefaultSalary(request.defaultSalary());
		}
		if (request.defaultTransport() != null) {
			employee.setDefaultTransport(request.defaultTransport());
		}
		if (request.defaultCommunication() != null) {
			employee.setDefaultCommunication(request.defaultCommunication());
		}
		if (request.active() != null) {
			employee.setActive(request.active());
		}
		return EmployeeResponse.from(employee);
	}

	@Transactional
	public void delete(Long id) {
		if (!employeeRepository.existsById(id)) {
			throw new IllegalArgumentException("Employee not found");
		}
		employeeRepository.deleteById(id);
	}

	private static String trimToNull(String value) {
		if (!StringUtils.hasText(value)) {
			return null;
		}
		return value.trim();
	}
}
