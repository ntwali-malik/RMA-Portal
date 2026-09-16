package rma.project.rma.repository;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import rma.project.rma.entity.RecoveryCase;

public interface RecoveryCaseRepository extends JpaRepository<RecoveryCase, Long> {

	@Query("""
			SELECT r FROM RecoveryCase r
			JOIN FETCH r.member
			JOIN FETCH r.staff
			LEFT JOIN FETCH r.reviewer
			WHERE r.staff.id = :staffId
			ORDER BY r.recoveryDate DESC, r.id DESC
			""")
	List<RecoveryCase> findByStaffIdWithRelations(@Param("staffId") Long staffId);

	@Query("""
			SELECT r FROM RecoveryCase r
			JOIN FETCH r.member
			JOIN FETCH r.staff
			LEFT JOIN FETCH r.reviewer
			ORDER BY r.recoveryDate DESC, r.id DESC
			""")
	List<RecoveryCase> findAllWithRelations();

	@Query("""
			SELECT r FROM RecoveryCase r
			JOIN FETCH r.member
			JOIN FETCH r.staff
			LEFT JOIN FETCH r.reviewer
			WHERE r.id = :id
			""")
	Optional<RecoveryCase> findByIdWithRelations(@Param("id") Long id);
}
