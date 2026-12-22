package rma.project.rma.controller;

import static rma.project.rma.security.RoleExpressions.MINING_COMPANY;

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
import rma.project.rma.dto.MemberResponse;
import rma.project.rma.dto.MineralResponse;
import rma.project.rma.dto.MineralTransactionResponse;
import rma.project.rma.dto.MiningProductionRequest;
import rma.project.rma.dto.MiningProductionResponse;
import rma.project.rma.security.UserPrincipal;
import rma.project.rma.service.MiningCompanyPortalService;

/** Self-service endpoints for Mining Company users; every response is limited to their own company. */
@RestController
@RequestMapping("/api/v1/mining-company")
@RequiredArgsConstructor
@PreAuthorize(MINING_COMPANY)
public class MiningCompanyPortalController {

	private final MiningCompanyPortalService portalService;

	@GetMapping("/me")
	public MemberResponse profile(@AuthenticationPrincipal UserPrincipal principal) {
		return portalService.profile(principal);
	}

	@GetMapping("/minerals")
	public List<MineralResponse> minerals(@AuthenticationPrincipal UserPrincipal principal) {
		return portalService.minerals(principal);
	}

	@GetMapping("/productions")
	public List<MiningProductionResponse> productions(@AuthenticationPrincipal UserPrincipal principal) {
		return portalService.listProductions(principal);
	}

	@PostMapping("/productions")
	@ResponseStatus(HttpStatus.CREATED)
	public MiningProductionResponse createProduction(
			@Valid @RequestBody MiningProductionRequest request, @AuthenticationPrincipal UserPrincipal principal) {
		return portalService.createProduction(request, principal);
	}

	@PutMapping("/productions/{id}")
	public MiningProductionResponse updateProduction(
			@PathVariable Long id,
			@Valid @RequestBody MiningProductionRequest request,
			@AuthenticationPrincipal UserPrincipal principal) {
		return portalService.updateProduction(id, request, principal);
	}

	@DeleteMapping("/productions/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void deleteProduction(@PathVariable Long id, @AuthenticationPrincipal UserPrincipal principal) {
		portalService.deleteProduction(id, principal);
	}

	/** RMA contributions (Imisanzu) from this company's sales, including the trader each lot was supplied to. */
	@GetMapping("/contributions")
	public List<MineralTransactionResponse> contributions(@AuthenticationPrincipal UserPrincipal principal) {
		return portalService.contributions(principal);
	}
}
