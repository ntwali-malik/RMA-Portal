package rma.project.rma.repository;

import java.util.List;
import java.util.Optional;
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
			LEFT JOIN FETCH e.spendingItems
			WHERE e.id = :id
			""")
	Optional<PettyCashLedgerEntry> findByIdWithDetails(@Param("id") Long id);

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

	@Query("""
			SELECT e FROM PettyCashLedgerEntry e
			WHERE e.wallet.id = :walletId
			ORDER BY e.createdAt ASC, e.id ASC
			""")
	List<PettyCashLedgerEntry> findByWalletIdOrderByCreatedAtAsc(@Param("walletId") Long walletId);
}
