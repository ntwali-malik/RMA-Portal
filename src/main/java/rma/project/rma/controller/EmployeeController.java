package rma.project.rma.controller;

import jakarta.validation.Valid;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import rma.project.rma.dto.CreateEmployeeRequest;
import rma.project.rma.dto.EmployeeResponse;
import rma.project.rma.dto.UpdateEmployeeRequest;
import rma.project.rma.service.EmployeeCrudService;

@RestController
@RequestMapping("/api/v1/employees")
@RequiredArgsConstructor
public class EmployeeController {

	private final EmployeeCrudService employeeCrudService;

	@GetMapping
	@PreAuthorize("hasAnyRole('ADMIN', 'FINANCE', 'STAFF', 'EXSEC', 'OPMGR')")
	public List<EmployeeResponse> list() {
		return employeeCrudService.listAll();
	}

	@GetMapping("/active")
	@PreAuthorize("hasAnyRole('ADMIN', 'FINANCE', 'STAFF', 'EXSEC', 'OPMGR')")
	public List<EmployeeResponse> listActive() {
		return employeeCrudService.listActive();
	}

	@GetMapping("/{id}")
	@PreAuthorize("hasAnyRole('ADMIN', 'FINANCE')")
	public EmployeeResponse get(@PathVariable Long id) {
		return employeeCrudService.getById(id);
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	@PreAuthorize("hasAnyRole('ADMIN', 'FINANCE')")
	public EmployeeResponse create(@Valid @RequestBody CreateEmployeeRequest request) {
		return employeeCrudService.create(request);
	}

	@PutMapping("/{id}")
	@PreAuthorize("hasAnyRole('ADMIN', 'FINANCE')")
	public EmployeeResponse update(@PathVariable Long id, @Valid @RequestBody UpdateEmployeeRequest request) {
		return employeeCrudService.update(id, request);
	}

	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	@PreAuthorize("hasAnyRole('ADMIN', 'FINANCE')")
	public void delete(@PathVariable Long id) {
		employeeCrudService.delete(id);
	}
}
