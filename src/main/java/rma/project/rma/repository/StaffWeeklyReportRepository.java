package rma.project.rma.repository;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import rma.project.rma.entity.StaffWeeklyReport;

public interface StaffWeeklyReportRepository extends JpaRepository<StaffWeeklyReport, Long> {

	boolean existsByStaffIdAndWeekStart(Long staffId, LocalDate weekStart);

	boolean existsByStaffIdAndWeekStartAndIdNot(Long staffId, LocalDate weekStart, Long id);

	@Query("""
			SELECT r FROM StaffWeeklyReport r
			JOIN FETCH r.staff
			LEFT JOIN FETCH r.reviewer
			WHERE r.staff.id = :staffId
			ORDER BY r.weekStart DESC, r.id DESC
			""")
	List<StaffWeeklyReport> findByStaffIdWithRelations(@Param("staffId") Long staffId);

	@Query("""
			SELECT r FROM StaffWeeklyReport r
			JOIN FETCH r.staff
			LEFT JOIN FETCH r.reviewer
			ORDER BY r.weekStart DESC, r.staff.lastName ASC, r.id DESC
			""")
	List<StaffWeeklyReport> findAllWithRelations();

	@Query("""
			SELECT r FROM StaffWeeklyReport r
			JOIN FETCH r.staff
			LEFT JOIN FETCH r.reviewer
			WHERE r.id = :id
			""")
	Optional<StaffWeeklyReport> findByIdWithRelations(@Param("id") Long id);

	Optional<StaffWeeklyReport> findByStaffIdAndWeekStart(Long staffId, LocalDate weekStart);
}
