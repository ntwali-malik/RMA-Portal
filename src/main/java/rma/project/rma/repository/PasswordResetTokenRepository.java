package rma.project.rma.repository;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import rma.project.rma.entity.PasswordResetToken;

public interface PasswordResetTokenRepository extends JpaRepository<PasswordResetToken, UUID> {

	@Query("select t from PasswordResetToken t join fetch t.user where t.id = :id")
	Optional<PasswordResetToken> findByIdFetchUser(@Param("id") UUID id);

	@Modifying
	@Query("update PasswordResetToken t set t.consumed = true where t.user.id = :userId and t.consumed = false")
	int markConsumedForUser(@Param("userId") Long userId);

	@Modifying
	@Query("delete from PasswordResetToken t where t.expiresAt < :before or t.consumed = true")
	int deleteExpiredOrConsumed(@Param("before") Instant before);
}
