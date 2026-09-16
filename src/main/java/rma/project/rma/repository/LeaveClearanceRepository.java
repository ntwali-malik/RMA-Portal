package rma.project.rma.repository;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import rma.project.rma.entity.LeaveClearance;

public interface LeaveClearanceRepository extends JpaRepository<LeaveClearance, Long> {

	@Query("""
			SELECT c FROM LeaveClearance c
			JOIN FETCH c.staff
			LEFT JOIN FETCH c.reviewer
			WHERE c.staff.id = :staffId
			ORDER BY c.createdAt DESC, c.id DESC
			""")
	List<LeaveClearance> findByStaffIdWithRelations(@Param("staffId") Long staffId);

	@Query("""
			SELECT c FROM LeaveClearance c
			JOIN FETCH c.staff
			LEFT JOIN FETCH c.reviewer
			ORDER BY c.createdAt DESC, c.id DESC
			""")
	List<LeaveClearance> findAllWithRelations();

	@Query("""
			SELECT c FROM LeaveClearance c
			JOIN FETCH c.staff
			LEFT JOIN FETCH c.reviewer
			WHERE c.id = :id
			""")
	Optional<LeaveClearance> findByIdWithRelations(@Param("id") Long id);
}
