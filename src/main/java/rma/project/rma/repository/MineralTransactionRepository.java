package rma.project.rma.repository;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import rma.project.rma.entity.MineralSaleType;
import rma.project.rma.entity.MineralTransaction;
import rma.project.rma.entity.TransactionStatus;

public interface MineralTransactionRepository extends JpaRepository<MineralTransaction, Long> {

	@Query("""
			SELECT tx FROM MineralTransaction tx
			JOIN FETCH tx.batch b
			JOIN FETCH b.buyer buyer
			LEFT JOIN FETCH b.recordedBy recordedBy
			JOIN FETCH tx.seller seller
			JOIN FETCH tx.mineral mineral
			ORDER BY tx.transactionDate DESC, tx.id DESC
			""")
	List<MineralTransaction> findAllWithRelations();

	/** Contributions where this member is the seller (mining company supplying a trader). */
	@Query("""
			SELECT tx FROM MineralTransaction tx
			JOIN FETCH tx.batch b
			JOIN FETCH b.buyer buyer
			LEFT JOIN FETCH b.recordedBy recordedBy
			JOIN FETCH tx.seller seller
			JOIN FETCH tx.mineral mineral
			WHERE seller.id = :sellerId
			ORDER BY tx.transactionDate DESC, tx.id DESC
			""")
	List<MineralTransaction> findBySellerIdWithRelations(@Param("sellerId") Long sellerId);

	@Query("""
			SELECT tx FROM MineralTransaction tx
			JOIN FETCH tx.batch b
			JOIN FETCH b.buyer buyer
			JOIN FETCH tx.seller seller
			JOIN FETCH tx.mineral mineral
			WHERE tx.transactionDate >= :fromDate AND tx.transactionDate <= :toDate
			AND tx.status IN :statuses
			AND tx.saleType = :saleType
			ORDER BY tx.transactionDate DESC, tx.id DESC
			""")
	List<MineralTransaction> findInvoiceTransactionsForMonth(
			@Param("fromDate") LocalDate fromDate,
			@Param("toDate") LocalDate toDate,
			@Param("statuses") Collection<TransactionStatus> statuses,
			@Param("saleType") MineralSaleType saleType);

	@Query("""
			SELECT tx FROM MineralTransaction tx
			JOIN FETCH tx.batch b
			JOIN FETCH b.buyer buyer
			JOIN FETCH tx.seller seller
			JOIN FETCH tx.mineral mineral
			WHERE tx.transactionDate >= :fromDate AND tx.transactionDate <= :toDate
			AND tx.status IN :statuses
			AND tx.saleType = :saleType
			AND b.buyer.id = :buyerId
			ORDER BY tx.transactionDate DESC, tx.id DESC
			""")
	List<MineralTransaction> findInvoiceTransactionsForTraderAndMonth(
			@Param("buyerId") Long buyerId,
			@Param("fromDate") LocalDate fromDate,
			@Param("toDate") LocalDate toDate,
			@Param("statuses") Collection<TransactionStatus> statuses,
			@Param("saleType") MineralSaleType saleType);
}
