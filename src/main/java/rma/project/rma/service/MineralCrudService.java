package rma.project.rma.service;

import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import rma.project.rma.dto.CreateMineralRequest;
import rma.project.rma.dto.MineralResponse;
import rma.project.rma.dto.UpdateMineralRequest;
import rma.project.rma.entity.Mineral;
import rma.project.rma.repository.MineralRepository;

@Service
@RequiredArgsConstructor
public class MineralCrudService {

	private final MineralRepository mineralRepository;

	@Transactional(readOnly = true)
	public List<MineralResponse> listAll() {
		return mineralRepository.findAll().stream().map(MineralResponse::from).toList();
	}

	@Transactional(readOnly = true)
	public MineralResponse getById(Long id) {
		Mineral m = mineralRepository.findById(id).orElseThrow(() -> new IllegalArgumentException("Mineral not found"));
		return MineralResponse.from(m);
	}

	@Transactional
	public MineralResponse create(CreateMineralRequest request) {
		String name = request.name().trim();
		if (mineralRepository.existsByNameIgnoreCase(name)) {
			throw new IllegalArgumentException("A mineral with this name already exists");
		}
		Mineral m = new Mineral();
		m.setName(name);
		m.setUnit(StringUtils.hasText(request.unit()) ? request.unit().trim() : "kg");
		m.setPrice(request.price());
		mineralRepository.save(m);
		return MineralResponse.from(m);
	}

	@Transactional
	public MineralResponse update(Long id, UpdateMineralRequest request) {
		Mineral m = mineralRepository.findById(id).orElseThrow(() -> new IllegalArgumentException("Mineral not found"));
		if (StringUtils.hasText(request.name())) {
			String name = request.name().trim();
			if (!name.equalsIgnoreCase(m.getName()) && mineralRepository.existsByNameIgnoreCase(name)) {
				throw new IllegalArgumentException("A mineral with this name already exists");
			}
			m.setName(name);
		}
		if (StringUtils.hasText(request.unit())) {
			m.setUnit(request.unit().trim());
		}
		if (request.price() != null) {
			m.setPrice(request.price());
		}
		return MineralResponse.from(m);
	}

	@Transactional
	public void delete(Long id) {
		if (!mineralRepository.existsById(id)) {
			throw new IllegalArgumentException("Mineral not found");
		}
		mineralRepository.deleteById(id);
	}
}
