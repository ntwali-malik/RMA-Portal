package rma.project.rma.repository;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import rma.project.rma.entity.Member;
import rma.project.rma.entity.MemberType;

public interface MemberRepository extends JpaRepository<Member, Long> {

	boolean existsByTinNumberIgnoreCase(String tinNumber);

	boolean existsByMiningLicenseNumberIgnoreCase(String miningLicenseNumber);

	boolean existsByMiningLicenseNumberIgnoreCaseAndIdNot(String miningLicenseNumber, Long id);

	boolean existsByTraderLicenseNumberIgnoreCase(String traderLicenseNumber);

	boolean existsByTraderLicenseNumberIgnoreCaseAndIdNot(String traderLicenseNumber, Long id);

	@Query("""
			SELECT CASE WHEN COUNT(m) > 0 THEN true ELSE false END FROM Member m
			JOIN m.roles r
			WHERE r = rma.project.rma.entity.MemberType.MINING_COMPANY
			AND LOWER(COALESCE(m.province, '')) = LOWER(:province)
			AND LOWER(m.district) = LOWER(:district)
			AND LOWER(COALESCE(m.sector, '')) = LOWER(:sector)
			AND LOWER(COALESCE(m.cell, '')) = LOWER(:cell)
			AND LOWER(COALESCE(m.village, '')) = LOWER(:village)
			AND (:excludeId IS NULL OR m.id <> :excludeId)
			""")
	boolean existsMiningCompanyAtLocation(
			@Param("province") String province,
			@Param("district") String district,
			@Param("sector") String sector,
			@Param("cell") String cell,
			@Param("village") String village,
			@Param("excludeId") Long excludeId);

	Optional<Member> findByTinNumberIgnoreCase(String tinNumber);

	@Query("""
			SELECT m FROM Member m
			JOIN m.roles r
			WHERE LOWER(m.email) = LOWER(:email)
			AND r = :traderRole
			""")
	Optional<Member> findByEmailIgnoreCaseAndRole(
			@Param("email") String email, @Param("traderRole") MemberType traderRole);

}
