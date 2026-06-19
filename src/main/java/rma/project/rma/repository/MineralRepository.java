package rma.project.rma.repository;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import rma.project.rma.entity.Mineral;

public interface MineralRepository extends JpaRepository<Mineral, Long> {

	boolean existsByNameIgnoreCase(String name);

	Optional<Mineral> findByNameIgnoreCase(String name);

}
