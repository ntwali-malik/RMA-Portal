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
import rma.project.rma.dto.FieldVisitRequest;
import rma.project.rma.dto.FieldVisitResponse;
import rma.project.rma.dto.MemberOptionResponse;
import rma.project.rma.dto.StaffReportReviewRequest;
import rma.project.rma.security.UserPrincipal;
import rma.project.rma.service.FieldVisitCrudService;

@RestController
@RequestMapping("/api/v1/field-visits")
@RequiredArgsConstructor
public class FieldVisitController {

	private final FieldVisitCrudService fieldVisitCrudService;

	@GetMapping("/member-options")
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'EXSEC', 'CHAIRMAN', 'STAFF')")
	public List<MemberOptionResponse> memberOptions() {
		return fieldVisitCrudService.memberOptions();
	}

	@GetMapping
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'EXSEC', 'CHAIRMAN', 'STAFF')")
	public List<FieldVisitResponse> list(@AuthenticationPrincipal UserPrincipal principal) {
		return fieldVisitCrudService.listAll(principal);
	}

	@GetMapping("/{id:\\d+}")
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'EXSEC', 'CHAIRMAN', 'STAFF')")
	public FieldVisitResponse get(@PathVariable Long id, @AuthenticationPrincipal UserPrincipal principal) {
		return fieldVisitCrudService.getById(id, principal);
	}

	@GetMapping("/{id:\\d+}/pdf")
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'EXSEC', 'CHAIRMAN', 'STAFF')")
	public ResponseEntity<byte[]> pdf(@PathVariable Long id, @AuthenticationPrincipal UserPrincipal principal) {
		return fieldVisitCrudService.getPdf(id, principal);
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'STAFF')")
	public FieldVisitResponse create(
			@Valid @RequestBody FieldVisitRequest request, @AuthenticationPrincipal UserPrincipal principal) {
		return fieldVisitCrudService.create(request, principal);
	}

	@PutMapping("/{id:\\d+}")
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'STAFF')")
	public FieldVisitResponse update(
			@PathVariable Long id,
			@Valid @RequestBody FieldVisitRequest request,
			@AuthenticationPrincipal UserPrincipal principal) {
		return fieldVisitCrudService.update(id, request, principal);
	}

	@PostMapping("/{id:\\d+}/review")
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR')")
	public FieldVisitResponse review(
			@PathVariable Long id,
			@Valid @RequestBody StaffReportReviewRequest request,
			@AuthenticationPrincipal UserPrincipal principal) {
		return fieldVisitCrudService.review(id, request, principal);
	}

	@DeleteMapping("/{id:\\d+}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'STAFF')")
	public void delete(@PathVariable Long id, @AuthenticationPrincipal UserPrincipal principal) {
		fieldVisitCrudService.delete(id, principal);
	}
}
