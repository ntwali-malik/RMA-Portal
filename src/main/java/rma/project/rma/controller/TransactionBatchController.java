package rma.project.rma.controller;

import static rma.project.rma.security.RoleExpressions.MINERAL_TRANSACTION_LIST_ACCESS;
import static rma.project.rma.security.RoleExpressions.MINERAL_TRANSACTION_WRITE_ACCESS;

import jakarta.validation.Valid;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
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
import rma.project.rma.dto.CreateTransactionBatchRequest;
import rma.project.rma.dto.TransactionBatchResponse;
import rma.project.rma.dto.UpdateTransactionBatchRequest;
import rma.project.rma.security.UserPrincipal;
import rma.project.rma.service.TransactionBatchCrudService;

@RestController
@RequestMapping("/api/v1/transaction-batches")
@RequiredArgsConstructor
public class TransactionBatchController {

	private final TransactionBatchCrudService transactionBatchCrudService;

	@GetMapping
	@PreAuthorize(MINERAL_TRANSACTION_LIST_ACCESS)
	public List<TransactionBatchResponse> list(@AuthenticationPrincipal UserPrincipal principal) {
		return transactionBatchCrudService.listAll(principal);
	}

	@GetMapping("/{id}")
	@PreAuthorize(MINERAL_TRANSACTION_LIST_ACCESS)
	public TransactionBatchResponse get(@PathVariable Long id, @AuthenticationPrincipal UserPrincipal principal) {
		return transactionBatchCrudService.getById(id, principal);
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	@PreAuthorize(MINERAL_TRANSACTION_WRITE_ACCESS)
	public TransactionBatchResponse create(
			@Valid @RequestBody CreateTransactionBatchRequest request,
			@AuthenticationPrincipal UserPrincipal principal) {
		return transactionBatchCrudService.create(request, principal);
	}

	@PutMapping("/{id}")
	@PreAuthorize(MINERAL_TRANSACTION_WRITE_ACCESS)
	public TransactionBatchResponse update(
			@PathVariable Long id,
			@Valid @RequestBody UpdateTransactionBatchRequest request,
			@AuthenticationPrincipal UserPrincipal principal) {
		return transactionBatchCrudService.update(id, request, principal);
	}

	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	@PreAuthorize(MINERAL_TRANSACTION_WRITE_ACCESS)
	public void delete(@PathVariable Long id, @AuthenticationPrincipal UserPrincipal principal) {
		transactionBatchCrudService.delete(id, principal);
	}
}
