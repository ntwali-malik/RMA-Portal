package rma.project.rma.repository;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import rma.project.rma.entity.TraderMonthlyContributionFee;

public interface TraderMonthlyContributionFeeRepository extends JpaRepository<TraderMonthlyContributionFee, Long> {

	@Query("""
			SELECT f FROM TraderMonthlyContributionFee f
			JOIN FETCH f.trader
			LEFT JOIN FETCH f.recordedBy
			WHERE f.billingMonth = :month
			ORDER BY f.trader.companyName ASC
			""")
	List<TraderMonthlyContributionFee> findByBillingMonthWithDetails(@Param("month") String month);

	@Query("""
			SELECT f FROM TraderMonthlyContributionFee f
			JOIN FETCH f.trader
			LEFT JOIN FETCH f.recordedBy
			WHERE f.trader.id = :traderId AND f.billingMonth = :month
			""")
	Optional<TraderMonthlyContributionFee> findByTraderIdAndBillingMonth(
			@Param("traderId") Long traderId, @Param("month") String month);

	@Query("""
			SELECT f FROM TraderMonthlyContributionFee f
			JOIN FETCH f.trader
			LEFT JOIN FETCH f.recordedBy
			WHERE f.id = :id
			""")
	Optional<TraderMonthlyContributionFee> findByIdWithDetails(@Param("id") Long id);
}
