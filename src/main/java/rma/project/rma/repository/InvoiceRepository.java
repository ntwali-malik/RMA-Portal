package rma.project.rma.repository;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import rma.project.rma.entity.Invoice;
import rma.project.rma.entity.InvoiceStatus;

public interface InvoiceRepository extends JpaRepository<Invoice, Long> {

	Optional<Invoice> findByTraderIdAndBillingMonth(Long traderId, String billingMonth);

	@Query("""
			SELECT i FROM Invoice i
			JOIN FETCH i.trader
			JOIN FETCH i.issuedBy
			WHERE i.billingMonth = :month
			ORDER BY i.issuedAt DESC
			""")
	List<Invoice> findByBillingMonthWithTrader(@Param("month") String month);

	@Query("""
			SELECT i FROM Invoice i
			JOIN FETCH i.trader
			JOIN FETCH i.issuedBy
			ORDER BY i.issuedAt DESC
			""")
	List<Invoice> findAllWithTrader();

	@Query("""
			SELECT DISTINCT i FROM Invoice i
			JOIN FETCH i.trader
			JOIN FETCH i.issuedBy
			LEFT JOIN FETCH i.lineItems
			WHERE i.id = :id
			""")
	Optional<Invoice> findByIdWithLineItems(@Param("id") Long id);

	@Query("""
			SELECT DISTINCT i FROM Invoice i
			LEFT JOIN FETCH i.payments p
			LEFT JOIN FETCH p.recordedBy
			LEFT JOIN FETCH p.verifiedBy
			WHERE i.id = :id
			""")
	Optional<Invoice> findByIdWithPayments(@Param("id") Long id);

	List<Invoice> findByBillingMonthAndStatus(String billingMonth, InvoiceStatus status);

	long countByBillingMonth(String billingMonth);

	@Query("""
			SELECT i FROM Invoice i
			JOIN FETCH i.trader
			JOIN FETCH i.issuedBy
			WHERE i.trader.id = :traderId
			ORDER BY i.issuedAt DESC
			""")
	List<Invoice> findByTraderIdOrderByIssuedAtDesc(@Param("traderId") Long traderId);
}
