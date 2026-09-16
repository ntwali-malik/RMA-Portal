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
import rma.project.rma.dto.StaffReportReviewRequest;
import rma.project.rma.dto.StaffWeeklyReportRequest;
import rma.project.rma.dto.StaffWeeklyReportResponse;
import rma.project.rma.security.UserPrincipal;
import rma.project.rma.service.StaffWeeklyReportCrudService;

@RestController
@RequestMapping("/api/v1/staff-weekly-reports")
@RequiredArgsConstructor
public class StaffWeeklyReportController {

	private final StaffWeeklyReportCrudService staffWeeklyReportCrudService;

	@GetMapping
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'EXSEC', 'CHAIRMAN', 'STAFF')")
	public List<StaffWeeklyReportResponse> list(@AuthenticationPrincipal UserPrincipal principal) {
		return staffWeeklyReportCrudService.listAll(principal);
	}

	@GetMapping("/{id:\\d+}")
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'EXSEC', 'CHAIRMAN', 'STAFF')")
	public StaffWeeklyReportResponse get(@PathVariable Long id, @AuthenticationPrincipal UserPrincipal principal) {
		return staffWeeklyReportCrudService.getById(id, principal);
	}

	@GetMapping("/{id:\\d+}/pdf")
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'EXSEC', 'CHAIRMAN', 'STAFF')")
	public ResponseEntity<byte[]> pdf(@PathVariable Long id, @AuthenticationPrincipal UserPrincipal principal) {
		return staffWeeklyReportCrudService.getPdf(id, principal);
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'STAFF')")
	public StaffWeeklyReportResponse create(
			@Valid @RequestBody StaffWeeklyReportRequest request, @AuthenticationPrincipal UserPrincipal principal) {
		return staffWeeklyReportCrudService.create(request, principal);
	}

	@PutMapping("/{id:\\d+}")
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'STAFF')")
	public StaffWeeklyReportResponse update(
			@PathVariable Long id,
			@Valid @RequestBody StaffWeeklyReportRequest request,
			@AuthenticationPrincipal UserPrincipal principal) {
		return staffWeeklyReportCrudService.update(id, request, principal);
	}

	@PostMapping("/{id:\\d+}/review")
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR')")
	public StaffWeeklyReportResponse review(
			@PathVariable Long id,
			@Valid @RequestBody StaffReportReviewRequest request,
			@AuthenticationPrincipal UserPrincipal principal) {
		return staffWeeklyReportCrudService.review(id, request, principal);
	}

	@DeleteMapping("/{id:\\d+}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	@PreAuthorize("hasAnyRole('ADMIN', 'OPMGR', 'STAFF')")
	public void delete(@PathVariable Long id, @AuthenticationPrincipal UserPrincipal principal) {
		staffWeeklyReportCrudService.delete(id, principal);
	}
}
