package rma.project.rma.service;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import rma.project.rma.dto.CreateMemberRequest;
import rma.project.rma.dto.MemberResponse;
import rma.project.rma.dto.UpdateMemberRequest;
import rma.project.rma.entity.Member;
import rma.project.rma.entity.MemberStatus;
import rma.project.rma.entity.MemberType;
import rma.project.rma.entity.UserRole;
import rma.project.rma.repository.MemberRepository;
import rma.project.rma.security.StaffFunctionAuthorizationService;
import rma.project.rma.security.UserPrincipal;

@Service
@RequiredArgsConstructor
public class MemberCrudService {

	private final MemberRepository memberRepository;
	private final StaffFunctionAuthorizationService staffFunctionAuth;
	private final TraderScope traderScope;

	@Transactional(readOnly = true)
	public List<MemberResponse> listAll(UserPrincipal current) {
		Member own = traderScope.ownMember(current).orElse(null);
		return memberRepository.findAll().stream()
				.map(m -> own == null || TraderScope.sameMember(m, own) ? MemberResponse.from(m) : MemberResponse.directory(m))
				.toList();
	}

	@Transactional(readOnly = true)
	public MemberResponse getById(Long id, UserPrincipal current) {
		Member m = memberRepository.findById(id).orElseThrow(() -> new IllegalArgumentException("Member not found"));
		Member own = traderScope.ownMember(current).orElse(null);
		return own == null || TraderScope.sameMember(m, own) ? MemberResponse.from(m) : MemberResponse.directory(m);
	}

	@Transactional
	public MemberResponse create(CreateMemberRequest request, UserPrincipal current) {
		assertCanCreateMember(request, current);
		String tin = request.tinNumber().trim();
		if (memberRepository.existsByTinNumberIgnoreCase(tin)) {
			throw new IllegalArgumentException("TIN number already registered");
		}
		Member m = new Member();
		m.setCompanyName(request.companyName().trim());
		m.setTinNumber(tin);
		m.setDistrict(request.district().trim());
		m.setProvince(trimToNull(request.province()));
		m.setSector(trimToNull(request.sector()));
		m.setCell(trimToNull(request.cell()));
		m.setVillage(trimToNull(request.village()));
		m.setRepresentativeName(request.representativeName().trim());
		m.setPhone(request.phone().trim());
		m.setEmail(request.email().trim().toLowerCase());
		m.setRoles(new HashSet<>(request.roles()));
		m.setStatus(request.status() != null ? request.status() : MemberStatus.ACTIVE);
		m.setMiningCategory(request.miningCategory());
		applyLicenses(
				m,
				request.miningLicenseNumber(),
				request.miningLicenseExpiry(),
				request.traderLicenseNumber(),
				request.traderLicenseExpiry());
		applyRolePersonnel(m, request);
		validateMember(m, null);
		memberRepository.save(m);
		return MemberResponse.from(m);
	}

	@Transactional
	public MemberResponse update(Long id, UpdateMemberRequest request) {
		Member m = memberRepository.findById(id).orElseThrow(() -> new IllegalArgumentException("Member not found"));
		if (StringUtils.hasText(request.companyName())) {
			m.setCompanyName(request.companyName().trim());
		}
		if (StringUtils.hasText(request.tinNumber())) {
			String tin = request.tinNumber().trim();
			if (!tin.equalsIgnoreCase(m.getTinNumber()) && memberRepository.existsByTinNumberIgnoreCase(tin)) {
				throw new IllegalArgumentException("TIN number already in use");
			}
			m.setTinNumber(tin);
		}
		if (StringUtils.hasText(request.district())) {
			m.setDistrict(request.district().trim());
		}
		if (request.province() != null) {
			m.setProvince(trimToNull(request.province()));
		}
		if (request.sector() != null) {
			m.setSector(trimToNull(request.sector()));
		}
		if (request.cell() != null) {
			m.setCell(trimToNull(request.cell()));
		}
		if (request.village() != null) {
			m.setVillage(trimToNull(request.village()));
		}
		if (StringUtils.hasText(request.representativeName())) {
			m.setRepresentativeName(request.representativeName().trim());
		}
		if (StringUtils.hasText(request.phone())) {
			m.setPhone(request.phone().trim());
		}
		if (StringUtils.hasText(request.email())) {
			m.setEmail(request.email().trim().toLowerCase());
		}
		if (request.roles() != null) {
			if (request.roles().isEmpty()) {
				throw new IllegalArgumentException("At least one member role is required");
			}
			m.setRoles(new HashSet<>(request.roles()));
		}
		if (request.status() != null) {
			m.setStatus(request.status());
		}
		if (request.miningLicenseNumber() != null) {
			m.setMiningLicenseNumber(trimToNull(request.miningLicenseNumber()));
		}
		if (request.miningLicenseExpiry() != null || request.miningLicenseNumber() != null) {
			// Explicit null expiry is allowed only when clearing the mining role in validateMember.
			m.setMiningLicenseExpiry(request.miningLicenseExpiry());
		}
		if (request.miningCategory() != null) {
			m.setMiningCategory(request.miningCategory());
		}
		if (request.traderLicenseNumber() != null) {
			m.setTraderLicenseNumber(trimToNull(request.traderLicenseNumber()));
		}
		if (request.traderLicenseExpiry() != null || request.traderLicenseNumber() != null) {
			m.setTraderLicenseExpiry(request.traderLicenseExpiry());
		}
		applyRolePersonnel(m, request);
		validateMember(m, m.getId());
		return MemberResponse.from(m);
	}

	@Transactional
	public void delete(Long id) {
		if (!memberRepository.existsById(id)) {
			throw new IllegalArgumentException("Member not found");
		}
		memberRepository.deleteById(id);
	}

	private void applyLicenses(
			Member m,
			String miningLicenseNumber,
			java.time.LocalDate miningLicenseExpiry,
			String traderLicenseNumber,
			java.time.LocalDate traderLicenseExpiry) {
		if (m.getRoles().contains(MemberType.MINING_COMPANY)) {
			m.setMiningLicenseNumber(trimToNull(miningLicenseNumber));
			m.setMiningLicenseExpiry(miningLicenseExpiry);
		} else {
			m.setMiningLicenseNumber(null);
			m.setMiningLicenseExpiry(null);
		}
		if (m.getRoles().contains(MemberType.MINERAL_TRADER)) {
			m.setTraderLicenseNumber(trimToNull(traderLicenseNumber));
			m.setTraderLicenseExpiry(traderLicenseExpiry);
		} else {
			m.setTraderLicenseNumber(null);
			m.setTraderLicenseExpiry(null);
		}
	}

	private void validateMember(Member m, Long excludeId) {
		if (m.isMiningCompany()) {
			if (m.getMiningCategory() == null) {
				throw new IllegalArgumentException(
						"Select the mining company category: cooperative or exploration");
			}
			if (!StringUtils.hasText(m.getMiningLicenseNumber())) {
				throw new IllegalArgumentException("Mining license number is required for mining companies");
			}
			if (m.getMiningLicenseExpiry() == null) {
				throw new IllegalArgumentException("Mining license expiry date is required for mining companies");
			}
			String miningLicense = m.getMiningLicenseNumber().trim();
			boolean licenseTaken = excludeId == null
					? memberRepository.existsByMiningLicenseNumberIgnoreCase(miningLicense)
					: memberRepository.existsByMiningLicenseNumberIgnoreCaseAndIdNot(miningLicense, excludeId);
			if (licenseTaken) {
				throw new IllegalArgumentException("Mining license number is already registered to another company");
			}
			if (!StringUtils.hasText(m.getProvince())
					|| !StringUtils.hasText(m.getDistrict())
					|| !StringUtils.hasText(m.getSector())
					|| !StringUtils.hasText(m.getCell())
					|| !StringUtils.hasText(m.getVillage())) {
				throw new IllegalArgumentException(
						"Mining companies require the full site location: province, district, sector, cell, and village");
			}
			if (memberRepository.existsMiningCompanyAtLocation(
					normalizeLocationPart(m.getProvince()),
					m.getDistrict().trim(),
					normalizeLocationPart(m.getSector()),
					normalizeLocationPart(m.getCell()),
					normalizeLocationPart(m.getVillage()),
					excludeId)) {
				throw new IllegalArgumentException(
						"Another mining company is already registered at this location. Each mining site must have a unique address.");
			}
		} else {
			m.setMiningLicenseNumber(null);
			m.setMiningLicenseExpiry(null);
			m.setMiningCategory(null);
		}
		if (m.isMineralTrader()) {
			if (!StringUtils.hasText(m.getTraderLicenseNumber())) {
				throw new IllegalArgumentException("Trader license number is required for mineral traders");
			}
			if (m.getTraderLicenseExpiry() == null) {
				throw new IllegalArgumentException("Trader license expiry date is required for mineral traders");
			}
			String traderLicense = m.getTraderLicenseNumber().trim();
			boolean licenseTaken = excludeId == null
					? memberRepository.existsByTraderLicenseNumberIgnoreCase(traderLicense)
					: memberRepository.existsByTraderLicenseNumberIgnoreCaseAndIdNot(traderLicense, excludeId);
			if (licenseTaken) {
				throw new IllegalArgumentException("Trader license number is already registered to another company");
			}
		} else {
			m.setTraderLicenseNumber(null);
			m.setTraderLicenseExpiry(null);
		}
	}

	private static String normalizeLocationPart(String value) {
		return StringUtils.hasText(value) ? value.trim() : "";
	}

	private void applyRolePersonnel(Member m, CreateMemberRequest request) {
		Set<MemberType> roles = m.getRoles();
		if (roles.contains(MemberType.MINING_COMPANY)) {
			m.setMineManager(trimToNull(request.mineManager()));
			m.setMineManagerPhone(trimToNull(request.mineManagerPhone()));
			m.setMineEngineer(trimToNull(request.mineEngineer()));
			m.setMineEngineerPhone(trimToNull(request.mineEngineerPhone()));
			m.setEnvironmentalist(trimToNull(request.environmentalist()));
			m.setEnvironmentalistPhone(trimToNull(request.environmentalistPhone()));
			m.setGeologist(trimToNull(request.geologist()));
			m.setGeologistPhone(trimToNull(request.geologistPhone()));
		} else {
			clearMiningPersonnel(m);
		}
		if (roles.contains(MemberType.MINERAL_TRADER)) {
			m.setOperationsManager(trimToNull(request.operationsManager()));
			m.setOperationsManagerContact(trimToNull(request.operationsManagerContact()));
			m.setChiefFinanceOfficer(trimToNull(request.chiefFinanceOfficer()));
			m.setChiefFinanceOfficerContact(trimToNull(request.chiefFinanceOfficerContact()));
		} else {
			clearTraderPersonnel(m);
		}
	}

	private void applyRolePersonnel(Member m, UpdateMemberRequest request) {
		Set<MemberType> roles = m.getRoles();
		if (roles.contains(MemberType.MINING_COMPANY)) {
			if (request.mineManager() != null) {
				m.setMineManager(trimToNull(request.mineManager()));
			}
			if (request.mineManagerPhone() != null) {
				m.setMineManagerPhone(trimToNull(request.mineManagerPhone()));
			}
			if (request.mineEngineer() != null) {
				m.setMineEngineer(trimToNull(request.mineEngineer()));
			}
			if (request.mineEngineerPhone() != null) {
				m.setMineEngineerPhone(trimToNull(request.mineEngineerPhone()));
			}
			if (request.environmentalist() != null) {
				m.setEnvironmentalist(trimToNull(request.environmentalist()));
			}
			if (request.environmentalistPhone() != null) {
				m.setEnvironmentalistPhone(trimToNull(request.environmentalistPhone()));
			}
			if (request.geologist() != null) {
				m.setGeologist(trimToNull(request.geologist()));
			}
			if (request.geologistPhone() != null) {
				m.setGeologistPhone(trimToNull(request.geologistPhone()));
			}
		} else {
			clearMiningPersonnel(m);
		}
		if (roles.contains(MemberType.MINERAL_TRADER)) {
			if (request.operationsManager() != null) {
				m.setOperationsManager(trimToNull(request.operationsManager()));
			}
			if (request.operationsManagerContact() != null) {
				m.setOperationsManagerContact(trimToNull(request.operationsManagerContact()));
			}
			if (request.chiefFinanceOfficer() != null) {
				m.setChiefFinanceOfficer(trimToNull(request.chiefFinanceOfficer()));
			}
			if (request.chiefFinanceOfficerContact() != null) {
				m.setChiefFinanceOfficerContact(trimToNull(request.chiefFinanceOfficerContact()));
			}
		} else {
			clearTraderPersonnel(m);
		}
	}

	private static void clearMiningPersonnel(Member m) {
		m.setMineManager(null);
		m.setMineManagerPhone(null);
		m.setMineEngineer(null);
		m.setMineEngineerPhone(null);
		m.setEnvironmentalist(null);
		m.setEnvironmentalistPhone(null);
		m.setGeologist(null);
		m.setGeologistPhone(null);
	}

	private static void clearTraderPersonnel(Member m) {
		m.setOperationsManager(null);
		m.setOperationsManagerContact(null);
		m.setChiefFinanceOfficer(null);
		m.setChiefFinanceOfficerContact(null);
	}

	private static String trimToNull(String value) {
		if (!StringUtils.hasText(value)) {
			return null;
		}
		return value.trim();
	}

	private void assertCanCreateMember(CreateMemberRequest request, UserPrincipal current) {
		if (current == null) {
			throw new AccessDeniedException("Not allowed to create members");
		}
		if (current.role() == UserRole.ADMIN) {
			return;
		}
		if (current.role() == UserRole.OPMGR || staffFunctionAuth.isMemberEditor(current)) {
			if (request.roles() == null || request.roles().isEmpty()) {
				throw new AccessDeniedException("Select at least one member type");
			}
			return;
		}
		throw new AccessDeniedException("Not allowed to create members");
	}
}
