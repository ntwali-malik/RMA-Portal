package rma.project.rma.repository;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import rma.project.rma.entity.Expense;

public interface ExpenseRepository extends JpaRepository<Expense, Long> {

	List<Expense> findByStaffId(Long staffId);

	@Query("""
			SELECT DISTINCT e FROM Expense e
			LEFT JOIN FETCH e.items i
			LEFT JOIN FETCH i.employee
			LEFT JOIN FETCH e.staff
			ORDER BY e.expenseDate DESC, e.id DESC
			""")
	List<Expense> findAllWithItems();

	@Query("""
			SELECT DISTINCT e FROM Expense e
			LEFT JOIN FETCH e.items i
			LEFT JOIN FETCH i.employee
			LEFT JOIN FETCH e.staff
			WHERE e.staff.id = :staffId
			ORDER BY e.expenseDate DESC, e.id DESC
			""")
	List<Expense> findByStaffIdWithItems(@Param("staffId") Long staffId);

	@Query("""
			SELECT e FROM Expense e
			LEFT JOIN FETCH e.items i
			LEFT JOIN FETCH i.employee
			LEFT JOIN FETCH e.staff
			LEFT JOIN FETCH e.financeApprover
			LEFT JOIN FETCH e.exsecApprover
			LEFT JOIN FETCH e.chairmanApprover
			LEFT JOIN FETCH e.paidBy
			WHERE e.id = :id
			""")
	Optional<Expense> findByIdWithItems(@Param("id") Long id);

	@Query("""
			SELECT DISTINCT e FROM Expense e
			LEFT JOIN FETCH e.items i
			LEFT JOIN FETCH i.employee
			LEFT JOIN FETCH e.staff
			LEFT JOIN FETCH e.financeApprover
			LEFT JOIN FETCH e.exsecApprover
			WHERE e.status = rma.project.rma.entity.ExpenseStatus.APPROVED
			  AND e.paid = false
			ORDER BY e.exsecApprovedAt ASC NULLS LAST, e.id ASC
			""")
	List<Expense> findAwaitingDisbursementWithItems();
}
