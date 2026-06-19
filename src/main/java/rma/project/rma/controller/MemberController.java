package rma.project.rma.controller;

import static rma.project.rma.security.RoleExpressions.MEMBER_CREATE;
import static rma.project.rma.security.RoleExpressions.MEMBER_MUTATE;
import static rma.project.rma.security.RoleExpressions.MINERAL_CATALOG_READ_ACCESS;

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
import rma.project.rma.service.MemberCrudService;

@RestController
@RequestMapping("/api/v1/members")
@RequiredArgsConstructor
public class MemberController {

	private final MemberCrudService memberCrudService;

	@GetMapping
	@PreAuthorize(MINERAL_CATALOG_READ_ACCESS)
	public List<MemberResponse> list() {
		return memberCrudService.listAll();
	}

	@GetMapping("/{id}")
	@PreAuthorize(MINERAL_CATALOG_READ_ACCESS)
	public MemberResponse get(@PathVariable Long id) {
		return memberCrudService.getById(id);
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	@PreAuthorize(MEMBER_CREATE)
	public MemberResponse create(
			@Valid @RequestBody CreateMemberRequest request,
			@AuthenticationPrincipal UserPrincipal principal) {
		return memberCrudService.create(request, principal);
	}

	@PutMapping("/{id}")
	@PreAuthorize(MEMBER_MUTATE)
	public MemberResponse update(@PathVariable Long id, @Valid @RequestBody UpdateMemberRequest request) {
		return memberCrudService.update(id, request);
	}

	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	@PreAuthorize(MEMBER_MUTATE)
	public void delete(@PathVariable Long id) {
		memberCrudService.delete(id);
	}
}
