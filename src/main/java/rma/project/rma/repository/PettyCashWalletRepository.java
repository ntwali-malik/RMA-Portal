package rma.project.rma.repository;

import jakarta.persistence.LockModeType;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import rma.project.rma.entity.PettyCashWallet;

public interface PettyCashWalletRepository extends JpaRepository<PettyCashWallet, Long> {

	Optional<PettyCashWallet> findFirstByActiveTrueOrderByIdAsc();

	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("SELECT w FROM PettyCashWallet w WHERE w.id = :id")
	Optional<PettyCashWallet> findByIdForUpdate(@Param("id") Long id);
}
