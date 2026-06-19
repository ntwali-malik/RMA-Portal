package rma.project.rma.controller;

import jakarta.validation.Valid;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import rma.project.rma.dto.ExpenseApprovalRequest;
import rma.project.rma.dto.ExpenseCrudRequest;
import rma.project.rma.dto.ExpenseResponse;
import rma.project.rma.security.UserPrincipal;
import rma.project.rma.service.ExpenseCrudService;

@RestController
@RequestMapping("/api/v1/expenses")
@RequiredArgsConstructor
public class ExpenseController {

	private final ExpenseCrudService expenseCrudService;

	@GetMapping
	@PreAuthorize("hasAnyRole('ADMIN', 'FINANCE', 'EXSEC', 'CHAIRMAN', 'STAFF', 'OPMGR')")
	public List<ExpenseResponse> list(@AuthenticationPrincipal UserPrincipal principal) {
		return expenseCrudService.listAll(principal);
	}

	@GetMapping("/{id}")
	@PreAuthorize("hasAnyRole('ADMIN', 'FINANCE', 'EXSEC', 'CHAIRMAN', 'STAFF', 'OPMGR')")
	public ExpenseResponse get(@PathVariable Long id, @AuthenticationPrincipal UserPrincipal principal) {
		return expenseCrudService.getById(id, principal);
	}

	@GetMapping("/{id}/attachment")
	@PreAuthorize("hasAnyRole('ADMIN', 'FINANCE', 'EXSEC', 'CHAIRMAN', 'STAFF', 'OPMGR')")
	public ResponseEntity<byte[]> attachment(@PathVariable Long id, @AuthenticationPrincipal UserPrincipal principal) {
		return expenseCrudService.getAttachment(id, principal);
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	@PreAuthorize("hasAnyRole('ADMIN', 'STAFF', 'FINANCE', 'EXSEC', 'OPMGR')")
	public ExpenseResponse create(
			@Valid @RequestBody ExpenseCrudRequest request, @AuthenticationPrincipal UserPrincipal principal) {
		return expenseCrudService.create(request, principal);
	}

	@PutMapping("/{id}")
	@PreAuthorize("hasAnyRole('ADMIN', 'STAFF', 'FINANCE', 'EXSEC', 'OPMGR')")
	public ExpenseResponse update(
			@PathVariable Long id,
			@Valid @RequestBody ExpenseCrudRequest request,
			@AuthenticationPrincipal UserPrincipal principal) {
		return expenseCrudService.update(id, request, principal);
	}

	@PostMapping("/{id}/finance-review")
	@PreAuthorize("hasAnyRole('ADMIN', 'FINANCE')")
	public ExpenseResponse financeReview(
			@PathVariable Long id,
			@Valid @RequestBody ExpenseApprovalRequest request,
			@AuthenticationPrincipal UserPrincipal principal) {
		return expenseCrudService.financeReview(id, request, principal);
	}

	@PostMapping("/{id}/exsec-review")
	@PreAuthorize("hasAnyRole('ADMIN', 'EXSEC')")
	public ExpenseResponse exsecReview(
			@PathVariable Long id,
			@Valid @RequestBody ExpenseApprovalRequest request,
			@AuthenticationPrincipal UserPrincipal principal) {
		return expenseCrudService.exsecReview(id, request, principal);
	}

	@PostMapping("/{id}/chairman-review")
	@PreAuthorize("hasAnyRole('ADMIN', 'CHAIRMAN')")
	public ExpenseResponse chairmanReview(
			@PathVariable Long id,
			@Valid @RequestBody ExpenseApprovalRequest request,
			@AuthenticationPrincipal UserPrincipal principal) {
		return expenseCrudService.chairmanReview(id, request, principal);
	}

	@PostMapping("/{id}/mark-paid")
	@PreAuthorize("hasAnyRole('ADMIN', 'FINANCE')")
	public ExpenseResponse markPaid(@PathVariable Long id, @AuthenticationPrincipal UserPrincipal principal) {
		return expenseCrudService.markPaid(id, principal);
	}

	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	@PreAuthorize("hasAnyRole('ADMIN', 'STAFF', 'FINANCE', 'EXSEC', 'OPMGR')")
	public void delete(@PathVariable Long id, @AuthenticationPrincipal UserPrincipal principal) {
		expenseCrudService.delete(id, principal);
	}
}
