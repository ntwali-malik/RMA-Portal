package rma.project.rma.controller;

import jakarta.validation.Valid;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import rma.project.rma.dto.ExpenseResponse;
import rma.project.rma.dto.PettyCashDisburseRequest;
import rma.project.rma.dto.PettyCashFundRequest;
import rma.project.rma.dto.PettyCashLedgerEntryResponse;
import rma.project.rma.dto.PettyCashSpendingRequest;
import rma.project.rma.dto.PettyCashWalletResponse;
import rma.project.rma.security.UserPrincipal;
import rma.project.rma.service.PettyCashService;

@RestController
@RequestMapping("/api/v1/petty-cash")
@RequiredArgsConstructor
public class PettyCashController {

	private final PettyCashService pettyCashService;

	@GetMapping("/wallet")
	@PreAuthorize("hasAnyRole('ADMIN', 'FINANCE')")
	public PettyCashWalletResponse wallet() {
		return pettyCashService.getWallet();
	}

	@GetMapping("/ledger")
	@PreAuthorize("hasAnyRole('ADMIN', 'FINANCE')")
	public List<PettyCashLedgerEntryResponse> ledger() {
		return pettyCashService.listLedger();
	}

	@GetMapping("/awaiting-disbursement")
	@PreAuthorize("hasAnyRole('ADMIN', 'FINANCE')")
	public List<ExpenseResponse> awaitingDisbursement() {
		return pettyCashService.listAwaitingDisbursement();
	}

	@PostMapping("/fundings")
	@ResponseStatus(HttpStatus.CREATED)
	@PreAuthorize("hasAnyRole('ADMIN', 'FINANCE')")
	public PettyCashLedgerEntryResponse fund(
			@Valid @RequestBody PettyCashFundRequest request, @AuthenticationPrincipal UserPrincipal principal) {
		return pettyCashService.fund(request, principal);
	}

	@PostMapping("/disburse/{expenseId}")
	@PreAuthorize("hasAnyRole('ADMIN', 'FINANCE')")
	public ExpenseResponse disburse(
			@PathVariable Long expenseId,
			@RequestBody(required = false) @Valid PettyCashDisburseRequest request,
			@AuthenticationPrincipal UserPrincipal principal) {
		return pettyCashService.disburse(
				expenseId, request != null ? request : new PettyCashDisburseRequest(null, null), principal);
	}

	@PostMapping("/spending")
	@ResponseStatus(HttpStatus.CREATED)
	@PreAuthorize("hasAnyRole('ADMIN', 'FINANCE')")
	public PettyCashLedgerEntryResponse recordSpending(
			@Valid @RequestBody PettyCashSpendingRequest request, @AuthenticationPrincipal UserPrincipal principal) {
		return pettyCashService.recordDirectSpending(request, principal);
	}
}
