package rma.project.rma.repository;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import rma.project.rma.entity.Employee;

public interface EmployeeRepository extends JpaRepository<Employee, Long> {

	List<Employee> findByActiveTrueOrderByFullNameAsc();
}
