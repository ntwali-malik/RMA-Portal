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
import rma.project.rma.dto.MemberOptionResponse;
import rma.project.rma.dto.RecoveryCaseRequest;
import rma.project.rma.dto.RecoveryCaseResponse;
import rma.project.rma.dto.StaffReportReviewRequest;
import rma.project.rma.security.UserPrincipal;
import rma.project.rma.service.RecoveryCaseCrudService;

@RestController
@RequestMapping("/api/v1/recovery-cases")
@RequiredArgsConstructor
public class RecoveryCaseController {

	private final RecoveryCaseCrudService recoveryCaseCrudService;

	@GetMapping("/member-options")
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'EXSEC', 'FINANCE', 'CHAIRMAN', 'STAFF')")
	public List<MemberOptionResponse> memberOptions(@AuthenticationPrincipal UserPrincipal principal) {
		return recoveryCaseCrudService.memberOptions(principal);
	}

	@GetMapping
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'EXSEC', 'FINANCE', 'CHAIRMAN', 'STAFF')")
	public List<RecoveryCaseResponse> list(@AuthenticationPrincipal UserPrincipal principal) {
		return recoveryCaseCrudService.listAll(principal);
	}

	@GetMapping("/{id:\\d+}")
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'EXSEC', 'FINANCE', 'CHAIRMAN', 'STAFF')")
	public RecoveryCaseResponse get(@PathVariable Long id, @AuthenticationPrincipal UserPrincipal principal) {
		return recoveryCaseCrudService.getById(id, principal);
	}

	@GetMapping("/{id:\\d+}/pdf")
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'EXSEC', 'FINANCE', 'CHAIRMAN', 'STAFF')")
	public ResponseEntity<byte[]> pdf(@PathVariable Long id, @AuthenticationPrincipal UserPrincipal principal) {
		return recoveryCaseCrudService.getPdf(id, principal);
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'STAFF')")
	public RecoveryCaseResponse create(
			@Valid @RequestBody RecoveryCaseRequest request, @AuthenticationPrincipal UserPrincipal principal) {
		return recoveryCaseCrudService.create(request, principal);
	}

	@PutMapping("/{id:\\d+}")
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'STAFF')")
	public RecoveryCaseResponse update(
			@PathVariable Long id,
			@Valid @RequestBody RecoveryCaseRequest request,
			@AuthenticationPrincipal UserPrincipal principal) {
		return recoveryCaseCrudService.update(id, request, principal);
	}

	@PostMapping("/{id:\\d+}/review")
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR')")
	public RecoveryCaseResponse review(
			@PathVariable Long id,
			@Valid @RequestBody StaffReportReviewRequest request,
			@AuthenticationPrincipal UserPrincipal principal) {
		return recoveryCaseCrudService.review(id, request, principal);
	}

	@DeleteMapping("/{id:\\d+}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'STAFF')")
	public void delete(@PathVariable Long id, @AuthenticationPrincipal UserPrincipal principal) {
		recoveryCaseCrudService.delete(id, principal);
	}
}
