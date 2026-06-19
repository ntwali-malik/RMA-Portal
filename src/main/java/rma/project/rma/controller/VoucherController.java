package rma.project.rma.controller;

import static rma.project.rma.security.RoleExpressions.OPERATION_ACCESS;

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
import rma.project.rma.dto.CreateVoucherRequest;
import rma.project.rma.dto.MemberOptionResponse;
import rma.project.rma.dto.UpdateVoucherRequest;
import rma.project.rma.dto.UserOptionResponse;
import rma.project.rma.dto.VoucherPageOptionsResponse;
import rma.project.rma.dto.VoucherResponse;
import rma.project.rma.security.UserPrincipal;
import rma.project.rma.service.VoucherCrudService;

@RestController
@RequestMapping("/api/v1/vouchers")
@RequiredArgsConstructor
public class VoucherController {

	private final VoucherCrudService voucherCrudService;

	@GetMapping("/member-options")
	@PreAuthorize(OPERATION_ACCESS)
	public List<MemberOptionResponse> memberOptions() {
		return voucherCrudService.memberOptions();
	}

	@GetMapping("/page-options")
	@PreAuthorize(OPERATION_ACCESS)
	public VoucherPageOptionsResponse pageOptions() {
		return voucherCrudService.pageOptions();
	}

	@GetMapping("/field-agent-options")
	@PreAuthorize(OPERATION_ACCESS)
	public List<UserOptionResponse> fieldAgentOptions() {
		return voucherCrudService.fieldAgentOptions();
	}

	@GetMapping
	@PreAuthorize(OPERATION_ACCESS)
	public List<VoucherResponse> list() {
		return voucherCrudService.listAll();
	}

	/** Numeric id only so paths like {@code /field-agent-options} are never captured as {@code {id}}. */
	@GetMapping("/{id:\\d+}")
	@PreAuthorize(OPERATION_ACCESS)
	public VoucherResponse get(@PathVariable Long id) {
		return voucherCrudService.getById(id);
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	@PreAuthorize(OPERATION_ACCESS)
	public VoucherResponse create(
			@Valid @RequestBody CreateVoucherRequest request, @AuthenticationPrincipal UserPrincipal principal) {
		return voucherCrudService.create(request, principal);
	}

	@PutMapping("/{id:\\d+}")
	@PreAuthorize(OPERATION_ACCESS)
	public VoucherResponse update(@PathVariable Long id, @Valid @RequestBody UpdateVoucherRequest request) {
		return voucherCrudService.update(id, request);
	}

	@DeleteMapping("/{id:\\d+}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	@PreAuthorize(OPERATION_ACCESS)
	public void delete(@PathVariable Long id) {
		voucherCrudService.delete(id);
	}
}
