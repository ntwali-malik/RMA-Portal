package rma.project.rma.repository;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import rma.project.rma.entity.User;

public interface UserRepository extends JpaRepository<User, Long> {

	Optional<User> findByEmailIgnoreCase(String email);

	boolean existsByEmailIgnoreCase(String email);

}
