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
import rma.project.rma.dto.TravelClearanceRequest;
import rma.project.rma.dto.TravelClearanceResponse;
import rma.project.rma.dto.TravelClearanceReviewRequest;
import rma.project.rma.security.UserPrincipal;
import rma.project.rma.service.TravelClearanceCrudService;

@RestController
@RequestMapping("/api/v1/travel-clearances")
@RequiredArgsConstructor
public class TravelClearanceController {

	private final TravelClearanceCrudService travelClearanceCrudService;

	@GetMapping
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'EXSEC', 'CHAIRMAN', 'STAFF')")
	public List<TravelClearanceResponse> list(@AuthenticationPrincipal UserPrincipal principal) {
		return travelClearanceCrudService.listAll(principal);
	}

	@GetMapping("/{id:\\d+}")
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'EXSEC', 'CHAIRMAN', 'STAFF')")
	public TravelClearanceResponse get(@PathVariable Long id, @AuthenticationPrincipal UserPrincipal principal) {
		return travelClearanceCrudService.getById(id, principal);
	}

	@GetMapping("/{id:\\d+}/pdf")
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'EXSEC', 'CHAIRMAN', 'STAFF')")
	public ResponseEntity<byte[]> pdf(@PathVariable Long id, @AuthenticationPrincipal UserPrincipal principal) {
		return travelClearanceCrudService.getPdf(id, principal);
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'STAFF')")
	public TravelClearanceResponse create(
			@Valid @RequestBody TravelClearanceRequest request, @AuthenticationPrincipal UserPrincipal principal) {
		return travelClearanceCrudService.create(request, principal);
	}

	@PutMapping("/{id:\\d+}")
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'STAFF')")
	public TravelClearanceResponse update(
			@PathVariable Long id,
			@Valid @RequestBody TravelClearanceRequest request,
			@AuthenticationPrincipal UserPrincipal principal) {
		return travelClearanceCrudService.update(id, request, principal);
	}

	@PostMapping("/{id:\\d+}/review")
	@PreAuthorize("hasAnyRole('ADMIN', 'EXSEC')")
	public TravelClearanceResponse review(
			@PathVariable Long id,
			@Valid @RequestBody TravelClearanceReviewRequest request,
			@AuthenticationPrincipal UserPrincipal principal) {
		return travelClearanceCrudService.review(id, request, principal);
	}

	@DeleteMapping("/{id:\\d+}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'STAFF')")
	public void delete(@PathVariable Long id, @AuthenticationPrincipal UserPrincipal principal) {
		travelClearanceCrudService.delete(id, principal);
	}
}
