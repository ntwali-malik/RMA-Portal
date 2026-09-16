package rma.project.rma.repository;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import rma.project.rma.entity.FieldVisit;

public interface FieldVisitRepository extends JpaRepository<FieldVisit, Long> {

	@Query("""
			SELECT v FROM FieldVisit v
			JOIN FETCH v.member
			JOIN FETCH v.geologist
			LEFT JOIN FETCH v.reviewer
			WHERE v.geologist.id = :geologistId
			ORDER BY v.visitDate DESC, v.id DESC
			""")
	List<FieldVisit> findByGeologistIdWithRelations(@Param("geologistId") Long geologistId);

	@Query("""
			SELECT v FROM FieldVisit v
			JOIN FETCH v.member
			JOIN FETCH v.geologist
			LEFT JOIN FETCH v.reviewer
			ORDER BY v.visitDate DESC, v.id DESC
			""")
	List<FieldVisit> findAllWithRelations();

	@Query("""
			SELECT v FROM FieldVisit v
			JOIN FETCH v.member
			JOIN FETCH v.geologist
			LEFT JOIN FETCH v.reviewer
			WHERE v.id = :id
			""")
	Optional<FieldVisit> findByIdWithRelations(@Param("id") Long id);
}
