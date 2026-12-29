package rma.project.rma.controller;

import static rma.project.rma.security.RoleExpressions.ADMIN;
import static rma.project.rma.security.RoleExpressions.MEMBER_CREATE_ACCESS;
import static rma.project.rma.security.RoleExpressions.MEMBER_MUTATE;
import static rma.project.rma.security.RoleExpressions.MEMBER_READ_ACCESS;
import static rma.project.rma.security.RoleExpressions.MEMBER_UPDATE_ACCESS;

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
import rma.project.rma.dto.CreateMemberRequest;
import rma.project.rma.dto.MemberResponse;
import rma.project.rma.dto.UpdateMemberRequest;
import rma.project.rma.security.UserPrincipal;
import rma.project.rma.service.LicenseExpiryReminderService;
import rma.project.rma.service.MemberCrudService;

@RestController
@RequestMapping("/api/v1/members")
@RequiredArgsConstructor
public class MemberController {

	private final MemberCrudService memberCrudService;
	private final LicenseExpiryReminderService licenseExpiryReminderService;

	@GetMapping
	@PreAuthorize(MEMBER_READ_ACCESS)
	public List<MemberResponse> list(@AuthenticationPrincipal UserPrincipal principal) {
		return memberCrudService.listAll(principal);
	}

	@GetMapping("/{id}")
	@PreAuthorize(MEMBER_READ_ACCESS)
	public MemberResponse get(@PathVariable Long id, @AuthenticationPrincipal UserPrincipal principal) {
		return memberCrudService.getById(id, principal);
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	@PreAuthorize(MEMBER_CREATE_ACCESS)
	public MemberResponse create(
			@Valid @RequestBody CreateMemberRequest request,
			@AuthenticationPrincipal UserPrincipal principal) {
		return memberCrudService.create(request, principal);
	}

	@PutMapping("/{id}")
	@PreAuthorize(MEMBER_UPDATE_ACCESS)
	public MemberResponse update(@PathVariable Long id, @Valid @RequestBody UpdateMemberRequest request) {
		return memberCrudService.update(id, request);
	}

	/** Sends any licence expiry reminders that are due now (normally done by the scheduled job). */
	@PostMapping("/license-reminders/run")
	@PreAuthorize(ADMIN)
	public LicenseExpiryReminderService.RunResult runLicenseReminders() {
		return licenseExpiryReminderService.sendDueReminders();
	}

	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	@PreAuthorize(MEMBER_MUTATE)
	public void delete(@PathVariable Long id) {
		memberCrudService.delete(id);
	}
}
