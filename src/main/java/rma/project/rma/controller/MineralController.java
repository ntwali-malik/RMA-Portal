package rma.project.rma.controller;

import static rma.project.rma.security.RoleExpressions.ADMIN;
import static rma.project.rma.security.RoleExpressions.MINERAL_CATALOG_READ_ACCESS;

import jakarta.validation.Valid;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import rma.project.rma.dto.CreateMineralRequest;
import rma.project.rma.dto.MineralResponse;
import rma.project.rma.dto.UpdateMineralRequest;
import rma.project.rma.service.MineralCrudService;

@RestController
@RequestMapping("/api/v1/minerals")
@RequiredArgsConstructor
public class MineralController {

	private final MineralCrudService mineralCrudService;

	@GetMapping
	@PreAuthorize(MINERAL_CATALOG_READ_ACCESS)
	public List<MineralResponse> list() {
		return mineralCrudService.listAll();
	}

	@GetMapping("/{id}")
	@PreAuthorize(MINERAL_CATALOG_READ_ACCESS)
	public MineralResponse get(@PathVariable Long id) {
		return mineralCrudService.getById(id);
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	@PreAuthorize(ADMIN)
	public MineralResponse create(@Valid @RequestBody CreateMineralRequest request) {
		return mineralCrudService.create(request);
	}

	@PutMapping("/{id}")
	@PreAuthorize(ADMIN)
	public MineralResponse update(@PathVariable Long id, @Valid @RequestBody UpdateMineralRequest request) {
		return mineralCrudService.update(id, request);
	}

	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	@PreAuthorize(ADMIN)
	public void delete(@PathVariable Long id) {
		mineralCrudService.delete(id);
	}
}
