package rma.project.rma.repository;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import rma.project.rma.entity.Member;
import rma.project.rma.entity.MemberType;

public interface MemberRepository extends JpaRepository<Member, Long> {

	boolean existsByTinNumberIgnoreCase(String tinNumber);

	Optional<Member> findByTinNumberIgnoreCase(String tinNumber);

	@Query("""
			SELECT m FROM Member m
			JOIN m.roles r
			WHERE LOWER(m.email) = LOWER(:email)
			AND r = :traderRole
			""")
	Optional<Member> findByEmailIgnoreCaseAndRole(
			@Param("email") String email, @Param("traderRole") MemberType traderRole);

}
