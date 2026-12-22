package rma.project.rma.service;

import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import rma.project.rma.dto.MemberResponse;
import rma.project.rma.dto.MineralResponse;
import rma.project.rma.dto.MineralTransactionResponse;
import rma.project.rma.dto.MiningProductionRequest;
import rma.project.rma.dto.MiningProductionResponse;
import rma.project.rma.entity.Member;
import rma.project.rma.entity.MemberType;
import rma.project.rma.entity.Mineral;
import rma.project.rma.entity.MiningProduction;
import rma.project.rma.entity.UserRole;
import rma.project.rma.repository.MemberRepository;
import rma.project.rma.repository.MineralRepository;
import rma.project.rma.repository.MineralTransactionRepository;
import rma.project.rma.repository.MiningProductionRepository;
import rma.project.rma.repository.UserRepository;
import rma.project.rma.security.UserPrincipal;

/**
 * Self-service portal for Mining Company users. The login is linked to the MINING_COMPANY member
 * record with the same email, and every call is limited to that member's own data.
 */
@Service
@RequiredArgsConstructor
public class MiningCompanyPortalService {

	private final MemberRepository memberRepository;
	private final MineralRepository mineralRepository;
	private final MiningProductionRepository productionRepository;
	private final MineralTransactionRepository transactionRepository;
	private final UserRepository userRepository;

	@Transactional(readOnly = true)
	public MemberResponse profile(UserPrincipal principal) {
		return MemberResponse.from(ownMember(principal));
	}

	@Transactional(readOnly = true)
	public List<MineralResponse> minerals(UserPrincipal principal) {
		ownMember(principal);
		return mineralRepository.findAll().stream().map(MineralResponse::from).toList();
	}

	@Transactional(readOnly = true)
	public List<MiningProductionResponse> listProductions(UserPrincipal principal) {
		Member member = ownMember(principal);
		return productionRepository.findByMemberIdWithMineral(member.getId()).stream()
				.map(MiningProductionResponse::from)
				.toList();
	}

	@Transactional
	public MiningProductionResponse createProduction(MiningProductionRequest request, UserPrincipal principal) {
		Member member = ownMember(principal);
		MiningProduction production = new MiningProduction();
		production.setMember(member);
		production.setRecordedBy(userRepository.findById(principal.id()).orElse(null));
		apply(production, request);
		productionRepository.save(production);
		return MiningProductionResponse.from(production);
	}

	@Transactional
	public MiningProductionResponse updateProduction(Long id, MiningProductionRequest request, UserPrincipal principal) {
		MiningProduction production = ownProduction(id, principal);
		apply(production, request);
		return MiningProductionResponse.from(production);
	}

	@Transactional
	public void deleteProduction(Long id, UserPrincipal principal) {
		productionRepository.delete(ownProduction(id, principal));
	}

	/** RMA contributions (Imisanzu) where this company sold minerals; the buyer shows where they were supplied. */
	@Transactional(readOnly = true)
	public List<MineralTransactionResponse> contributions(UserPrincipal principal) {
		Member member = ownMember(principal);
		return transactionRepository.findBySellerIdWithRelations(member.getId()).stream()
				.map(MineralTransactionResponse::from)
				.toList();
	}

	private MiningProduction ownProduction(Long id, UserPrincipal principal) {
		Member member = ownMember(principal);
		return productionRepository
				.findByIdAndMemberId(id, member.getId())
				.orElseThrow(() -> new IllegalArgumentException("Production record not found"));
	}

	private void apply(MiningProduction production, MiningProductionRequest request) {
		Mineral mineral = mineralRepository
				.findById(request.mineralId())
				.orElseThrow(() -> new IllegalArgumentException("Mineral not found"));
		production.setMineral(mineral);
		production.setProductionDate(request.productionDate());
		production.setQuantity(request.quantity());
		production.setGrade(trimToNull(request.grade()));
		production.setSiteName(trimToNull(request.siteName()));
		production.setNotes(trimToNull(request.notes()));
	}

	private Member ownMember(UserPrincipal principal) {
		if (principal == null || principal.role() != UserRole.MCOMPANY) {
			throw new AccessDeniedException("Only mining company accounts can use this portal");
		}
		return memberRepository
				.findByEmailIgnoreCaseAndRole(principal.email(), MemberType.MINING_COMPANY)
				.orElseThrow(() -> new AccessDeniedException(
						"No mining company member is registered with your email (" + principal.email()
								+ "). Ask RMA to register your company with this email."));
	}

	private static String trimToNull(String value) {
		return StringUtils.hasText(value) ? value.trim() : null;
	}
}
