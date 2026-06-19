package rma.project.rma.repository;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import rma.project.rma.entity.LoginOtpChallenge;

public interface LoginOtpChallengeRepository extends JpaRepository<LoginOtpChallenge, UUID> {

	@Query("select c from LoginOtpChallenge c join fetch c.user where c.id = :id")
	Optional<LoginOtpChallenge> findByIdFetchUser(@Param("id") UUID id);

	@Modifying
	@Query("update LoginOtpChallenge c set c.consumed = true where c.user.id = :userId and c.consumed = false")
	int markConsumedForUser(@Param("userId") Long userId);

	@Modifying
	@Query("delete from LoginOtpChallenge c where c.expiresAt < :before")
	int deleteExpired(@Param("before") Instant before);

}
