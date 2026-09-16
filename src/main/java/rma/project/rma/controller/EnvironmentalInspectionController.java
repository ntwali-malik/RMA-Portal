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
import rma.project.rma.dto.EnvironmentalInspectionRequest;
import rma.project.rma.dto.EnvironmentalInspectionResponse;
import rma.project.rma.dto.MemberOptionResponse;
import rma.project.rma.dto.StaffReportReviewRequest;
import rma.project.rma.security.UserPrincipal;
import rma.project.rma.service.EnvironmentalInspectionCrudService;

@RestController
@RequestMapping("/api/v1/environmental-inspections")
@RequiredArgsConstructor
public class EnvironmentalInspectionController {

	private final EnvironmentalInspectionCrudService inspectionCrudService;

	@GetMapping("/member-options")
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'EXSEC', 'CHAIRMAN', 'STAFF')")
	public List<MemberOptionResponse> memberOptions() {
		return inspectionCrudService.memberOptions();
	}

	@GetMapping
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'EXSEC', 'CHAIRMAN', 'STAFF')")
	public List<EnvironmentalInspectionResponse> list(@AuthenticationPrincipal UserPrincipal principal) {
		return inspectionCrudService.listAll(principal);
	}

	@GetMapping("/{id:\\d+}")
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'EXSEC', 'CHAIRMAN', 'STAFF')")
	public EnvironmentalInspectionResponse get(@PathVariable Long id, @AuthenticationPrincipal UserPrincipal principal) {
		return inspectionCrudService.getById(id, principal);
	}

	@GetMapping("/{id:\\d+}/pdf")
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'EXSEC', 'CHAIRMAN', 'STAFF')")
	public ResponseEntity<byte[]> pdf(@PathVariable Long id, @AuthenticationPrincipal UserPrincipal principal) {
		return inspectionCrudService.getPdf(id, principal);
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'STAFF')")
	public EnvironmentalInspectionResponse create(
			@Valid @RequestBody EnvironmentalInspectionRequest request, @AuthenticationPrincipal UserPrincipal principal) {
		return inspectionCrudService.create(request, principal);
	}

	@PutMapping("/{id:\\d+}")
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'STAFF')")
	public EnvironmentalInspectionResponse update(
			@PathVariable Long id,
			@Valid @RequestBody EnvironmentalInspectionRequest request,
			@AuthenticationPrincipal UserPrincipal principal) {
		return inspectionCrudService.update(id, request, principal);
	}

	@PostMapping("/{id:\\d+}/review")
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR')")
	public EnvironmentalInspectionResponse review(
			@PathVariable Long id,
			@Valid @RequestBody StaffReportReviewRequest request,
			@AuthenticationPrincipal UserPrincipal principal) {
		return inspectionCrudService.review(id, request, principal);
	}

	@DeleteMapping("/{id:\\d+}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'STAFF')")
	public void delete(@PathVariable Long id, @AuthenticationPrincipal UserPrincipal principal) {
		inspectionCrudService.delete(id, principal);
	}
}
