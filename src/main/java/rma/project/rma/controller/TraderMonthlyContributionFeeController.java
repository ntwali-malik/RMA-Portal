package rma.project.rma.controller;

import jakarta.validation.Valid;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import rma.project.rma.dto.RecordTraderMonthlyContributionRequest;
import rma.project.rma.dto.TraderMonthlyContributionFeeResponse;
import rma.project.rma.dto.TraderMonthlyContributionSummaryResponse;
import rma.project.rma.security.UserPrincipal;
import rma.project.rma.service.TraderMonthlyContributionFeeService;

@RestController
@RequestMapping("/api/v1/trader-monthly-contribution-fees")
@RequiredArgsConstructor
public class TraderMonthlyContributionFeeController {

	private final TraderMonthlyContributionFeeService feeService;

	@GetMapping
	@PreAuthorize("hasAnyRole('ADMIN', 'FINANCE')")
	public List<TraderMonthlyContributionFeeResponse> list(@RequestParam String month) {
		return feeService.listForMonth(month);
	}

	@GetMapping("/summary")
	@PreAuthorize("hasAnyRole('ADMIN', 'FINANCE')")
	public TraderMonthlyContributionSummaryResponse summary(@RequestParam String month) {
		return feeService.summary(month);
	}

	@PostMapping("/traders/{traderId}/record")
	@PreAuthorize("hasAnyRole('ADMIN', 'FINANCE')")
	public TraderMonthlyContributionFeeResponse recordPayment(
			@PathVariable Long traderId,
			@RequestParam String month,
			@Valid @RequestBody(required = false) RecordTraderMonthlyContributionRequest request,
			@AuthenticationPrincipal UserPrincipal principal) {
		return feeService.recordPayment(
				traderId,
				month,
				request != null ? request : new RecordTraderMonthlyContributionRequest(null, null, null, null, null),
				principal);
	}

	@DeleteMapping("/{id}")
	@PreAuthorize("hasAnyRole('ADMIN', 'FINANCE')")
	public TraderMonthlyContributionFeeResponse clearPayment(
			@PathVariable Long id, @AuthenticationPrincipal UserPrincipal principal) {
		return feeService.clearPayment(id, principal);
	}
}
