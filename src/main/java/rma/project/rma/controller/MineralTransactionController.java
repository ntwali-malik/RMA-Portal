package rma.project.rma.controller;

import static rma.project.rma.security.RoleExpressions.MINERAL_TRANSACTION_LIST_ACCESS;
import static rma.project.rma.security.RoleExpressions.MINERAL_TRANSACTION_READ_ACCESS;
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
import rma.project.rma.dto.CreateMineralTransactionRequest;
import rma.project.rma.dto.MineralTransactionResponse;
import rma.project.rma.dto.UpdateMineralTransactionRequest;
import rma.project.rma.security.UserPrincipal;
import rma.project.rma.service.MineralTransactionCrudService;

@RestController
@RequestMapping("/api/v1/mineral-transactions")
@RequiredArgsConstructor
public class MineralTransactionController {

	private final MineralTransactionCrudService mineralTransactionCrudService;

	@GetMapping
	@PreAuthorize(MINERAL_TRANSACTION_LIST_ACCESS)
	public List<MineralTransactionResponse> list(@AuthenticationPrincipal UserPrincipal principal) {
		return mineralTransactionCrudService.listAll(principal);
	}

	@GetMapping("/{id}")
	@PreAuthorize(MINERAL_TRANSACTION_LIST_ACCESS)
	public MineralTransactionResponse get(@PathVariable Long id, @AuthenticationPrincipal UserPrincipal principal) {
		return mineralTransactionCrudService.getById(id, principal);
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	@PreAuthorize(MINERAL_TRANSACTION_WRITE_ACCESS)
	public MineralTransactionResponse create(
			@Valid @RequestBody CreateMineralTransactionRequest request,
			@AuthenticationPrincipal UserPrincipal principal) {
		return mineralTransactionCrudService.create(request, principal);
	}

	@PutMapping("/{id}")
	@PreAuthorize(MINERAL_TRANSACTION_WRITE_ACCESS)
	public MineralTransactionResponse update(
			@PathVariable Long id,
			@Valid @RequestBody UpdateMineralTransactionRequest request,
			@AuthenticationPrincipal UserPrincipal principal) {
		return mineralTransactionCrudService.update(id, request, principal);
	}

	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	@PreAuthorize(MINERAL_TRANSACTION_WRITE_ACCESS)
	public void delete(@PathVariable Long id, @AuthenticationPrincipal UserPrincipal principal) {
		mineralTransactionCrudService.delete(id, principal);
	}
}
