package rma.project.rma.repository;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import rma.project.rma.entity.MiningIncident;

public interface MiningIncidentRepository extends JpaRepository<MiningIncident, Long> {

	@Query("""
			SELECT i FROM MiningIncident i
			JOIN FETCH i.member
			JOIN FETCH i.staff
			LEFT JOIN FETCH i.reviewer
			WHERE i.staff.id = :staffId
			ORDER BY i.incidentDate DESC, i.id DESC
			""")
	List<MiningIncident> findByStaffIdWithRelations(@Param("staffId") Long staffId);

	@Query("""
			SELECT i FROM MiningIncident i
			JOIN FETCH i.member
			JOIN FETCH i.staff
			LEFT JOIN FETCH i.reviewer
			WHERE LOWER(i.province) = LOWER(:province)
			AND LOWER(i.district) = LOWER(:district)
			ORDER BY i.incidentDate DESC, i.id DESC
			""")
	List<MiningIncident> findByProvinceAndDistrictWithRelations(
			@Param("province") String province,
			@Param("district") String district);

	@Query("""
			SELECT i FROM MiningIncident i
			JOIN FETCH i.member
			JOIN FETCH i.staff
			LEFT JOIN FETCH i.reviewer
			ORDER BY i.incidentDate DESC, i.id DESC
			""")
	List<MiningIncident> findAllWithRelations();

	@Query("""
			SELECT i FROM MiningIncident i
			JOIN FETCH i.member
			JOIN FETCH i.staff
			LEFT JOIN FETCH i.reviewer
			WHERE i.id = :id
			""")
	Optional<MiningIncident> findByIdWithRelations(@Param("id") Long id);
}
