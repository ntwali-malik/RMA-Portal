package rma.project.rma.repository;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import rma.project.rma.entity.MiningProduction;

public interface MiningProductionRepository extends JpaRepository<MiningProduction, Long> {

	@Query("""
			SELECT p FROM MiningProduction p
			JOIN FETCH p.mineral
			WHERE p.member.id = :memberId
			ORDER BY p.productionDate DESC, p.id DESC
			""")
	List<MiningProduction> findByMemberIdWithMineral(@Param("memberId") Long memberId);

	@Query("""
			SELECT p FROM MiningProduction p
			JOIN FETCH p.mineral
			WHERE p.id = :id AND p.member.id = :memberId
			""")
	Optional<MiningProduction> findByIdAndMemberId(@Param("id") Long id, @Param("memberId") Long memberId);
}
