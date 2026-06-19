package rma.project.rma.repository;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import rma.project.rma.entity.PettyCashLedgerEntry;

public interface PettyCashLedgerEntryRepository extends JpaRepository<PettyCashLedgerEntry, Long> {

	@Query("""
			SELECT e FROM PettyCashLedgerEntry e
			LEFT JOIN FETCH e.wallet
			LEFT JOIN FETCH e.expense exp
			LEFT JOIN FETCH exp.staff
			LEFT JOIN FETCH e.createdBy
			WHERE e.wallet.id = :walletId
			ORDER BY e.createdAt DESC, e.id DESC
			""")
	List<PettyCashLedgerEntry> findByWalletIdOrderByCreatedAtDesc(@Param("walletId") Long walletId);
}
