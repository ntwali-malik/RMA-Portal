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
import rma.project.rma.dto.MiningIncidentRequest;
import rma.project.rma.dto.MiningIncidentResponse;
import rma.project.rma.dto.StaffReportReviewRequest;
import rma.project.rma.security.UserPrincipal;
import rma.project.rma.service.MiningIncidentCrudService;

@RestController
@RequestMapping("/api/v1/mining-incidents")
@RequiredArgsConstructor
public class MiningIncidentController {

	private final MiningIncidentCrudService incidentCrudService;

	@GetMapping("/member-options")
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'EXSEC', 'CHAIRMAN', 'STAFF')")
	public List<MemberOptionResponse> memberOptions() {
		return incidentCrudService.memberOptions();
	}

	@GetMapping
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'EXSEC', 'CHAIRMAN', 'STAFF')")
	public List<MiningIncidentResponse> list(@AuthenticationPrincipal UserPrincipal principal) {
		return incidentCrudService.listAll(principal);
	}

	@GetMapping("/{id:\\d+}")
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'EXSEC', 'CHAIRMAN', 'STAFF')")
	public MiningIncidentResponse get(@PathVariable Long id, @AuthenticationPrincipal UserPrincipal principal) {
		return incidentCrudService.getById(id, principal);
	}

	@GetMapping("/{id:\\d+}/pdf")
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'EXSEC', 'CHAIRMAN', 'STAFF')")
	public ResponseEntity<byte[]> pdf(@PathVariable Long id, @AuthenticationPrincipal UserPrincipal principal) {
		return incidentCrudService.getPdf(id, principal);
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'STAFF')")
	public MiningIncidentResponse create(
			@Valid @RequestBody MiningIncidentRequest request, @AuthenticationPrincipal UserPrincipal principal) {
		return incidentCrudService.create(request, principal);
	}

	@PutMapping("/{id:\\d+}")
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'STAFF')")
	public MiningIncidentResponse update(
			@PathVariable Long id,
			@Valid @RequestBody MiningIncidentRequest request,
			@AuthenticationPrincipal UserPrincipal principal) {
		return incidentCrudService.update(id, request, principal);
	}

	@PostMapping("/{id:\\d+}/review")
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR')")
	public MiningIncidentResponse review(
			@PathVariable Long id,
			@Valid @RequestBody StaffReportReviewRequest request,
			@AuthenticationPrincipal UserPrincipal principal) {
		return incidentCrudService.review(id, request, principal);
	}

	@DeleteMapping("/{id:\\d+}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'STAFF')")
	public void delete(@PathVariable Long id, @AuthenticationPrincipal UserPrincipal principal) {
		incidentCrudService.delete(id, principal);
	}
}
