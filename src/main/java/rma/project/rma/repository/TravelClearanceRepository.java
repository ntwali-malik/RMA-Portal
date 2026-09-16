package rma.project.rma.repository;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import rma.project.rma.entity.TravelClearance;

public interface TravelClearanceRepository extends JpaRepository<TravelClearance, Long> {

	@Query("""
			SELECT c FROM TravelClearance c
			JOIN FETCH c.staff
			LEFT JOIN FETCH c.reviewer
			WHERE c.staff.id = :staffId
			ORDER BY c.createdAt DESC, c.id DESC
			""")
	List<TravelClearance> findByStaffIdWithRelations(@Param("staffId") Long staffId);

	@Query("""
			SELECT c FROM TravelClearance c
			JOIN FETCH c.staff
			LEFT JOIN FETCH c.reviewer
			ORDER BY c.createdAt DESC, c.id DESC
			""")
	List<TravelClearance> findAllWithRelations();

	@Query("""
			SELECT c FROM TravelClearance c
			JOIN FETCH c.staff
			LEFT JOIN FETCH c.reviewer
			WHERE c.id = :id
			""")
	Optional<TravelClearance> findByIdWithRelations(@Param("id") Long id);
}
