package rma.project.rma.repository;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import rma.project.rma.entity.InvoicePayment;
import rma.project.rma.entity.InvoicePaymentStatus;

public interface InvoicePaymentRepository extends JpaRepository<InvoicePayment, Long> {

	@Query("""
			SELECT p FROM InvoicePayment p
			JOIN FETCH p.invoice i
			JOIN FETCH i.trader
			JOIN FETCH p.recordedBy
			LEFT JOIN FETCH p.verifiedBy
			WHERE p.id = :id
			""")
	Optional<InvoicePayment> findByIdWithDetails(@Param("id") Long id);

	@Query("""
			SELECT p FROM InvoicePayment p
			JOIN FETCH p.invoice i
			JOIN FETCH i.trader
			JOIN FETCH p.recordedBy
			WHERE p.status = :status
			ORDER BY p.createdAt ASC
			""")
	List<InvoicePayment> findByStatusWithDetails(@Param("status") InvoicePaymentStatus status);

	List<InvoicePayment> findByInvoiceIdAndStatus(Long invoiceId, InvoicePaymentStatus status);
}
