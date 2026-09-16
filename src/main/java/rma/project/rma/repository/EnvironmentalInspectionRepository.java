package rma.project.rma.repository;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import rma.project.rma.entity.EnvironmentalInspection;

public interface EnvironmentalInspectionRepository extends JpaRepository<EnvironmentalInspection, Long> {

	@Query("""
			SELECT i FROM EnvironmentalInspection i
			JOIN FETCH i.member
			JOIN FETCH i.staff
			LEFT JOIN FETCH i.reviewer
			WHERE i.staff.id = :staffId
			ORDER BY i.visitDate DESC, i.id DESC
			""")
	List<EnvironmentalInspection> findByStaffIdWithRelations(@Param("staffId") Long staffId);

	@Query("""
			SELECT i FROM EnvironmentalInspection i
			JOIN FETCH i.member
			JOIN FETCH i.staff
			LEFT JOIN FETCH i.reviewer
			ORDER BY i.visitDate DESC, i.id DESC
			""")
	List<EnvironmentalInspection> findAllWithRelations();

	@Query("""
			SELECT i FROM EnvironmentalInspection i
			JOIN FETCH i.member
			JOIN FETCH i.staff
			LEFT JOIN FETCH i.reviewer
			WHERE LOWER(i.province) = LOWER(:province)
			AND LOWER(i.district) = LOWER(:district)
			ORDER BY i.visitDate DESC, i.id DESC
			""")
	List<EnvironmentalInspection> findByProvinceAndDistrictWithRelations(
			@Param("province") String province,
			@Param("district") String district);

	@Query("""
			SELECT i FROM EnvironmentalInspection i
			JOIN FETCH i.member
			JOIN FETCH i.staff
			LEFT JOIN FETCH i.reviewer
			WHERE i.id = :id
			""")
	Optional<EnvironmentalInspection> findByIdWithRelations(@Param("id") Long id);
}
