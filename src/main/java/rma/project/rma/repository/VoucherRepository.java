package rma.project.rma.repository;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import rma.project.rma.entity.Voucher;

public interface VoucherRepository extends JpaRepository<Voucher, Long> {

	boolean existsByVoucherNumber(String voucherNumber);

	/**
	 * Highest numeric suffix among {@code VCH-&lt;digits&gt;} numbers only (ignores legacy
	 * {@code VCH-…-…} values). Used to allocate the next sequential voucher number.
	 */
	@Query(
			value =
					"SELECT COALESCE(MAX(CAST(SUBSTRING(voucher_number FROM 5) AS BIGINT)), 0) FROM vouchers WHERE voucher_number ~ '^VCH-[0-9]+$'",
			nativeQuery = true)
	long maxSequentialVoucherSuffix();

	List<Voucher> findByFieldAgent_IdOrderByRecordingDateDesc(Long fieldAgentId);

	List<Voucher> findAllByOrderByRecordingDateDesc();
}
