package rma.project.rma.service;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import rma.project.rma.dto.MemberOptionResponse;
import rma.project.rma.dto.RecoveryCaseRequest;
import rma.project.rma.dto.RecoveryCaseResponse;
import rma.project.rma.entity.Member;
import rma.project.rma.entity.RecoveryCase;
import rma.project.rma.entity.StaffFunction;
import rma.project.rma.entity.User;
import rma.project.rma.entity.UserRole;
import rma.project.rma.repository.MemberRepository;
import rma.project.rma.repository.RecoveryCaseRepository;
import rma.project.rma.repository.UserRepository;
import rma.project.rma.security.UserPrincipal;

@Service
@RequiredArgsConstructor
public class RecoveryCaseCrudService {

	private final RecoveryCaseRepository recoveryCaseRepository;
	private final MemberRepository memberRepository;
	private final UserRepository userRepository;

	@Transactional(readOnly = true)
	public List<MemberOptionResponse> memberOptions(UserPrincipal current) {
		assertCanAccess(current);
		return memberRepository.findAll().stream()
				.filter(Member::isMineralTrader)
				.map(m -> new MemberOptionResponse(m.getId(), m.getCompanyName()))
				.toList();
	}

	@Transactional(readOnly = true)
	public List<RecoveryCaseResponse> listAll(UserPrincipal current) {
		assertCanAccess(current);
		if (canViewAll(current) || isRecoveryOfficerStaff(current)) {
			return recoveryCaseRepository.findAllWithRelations().stream()
					.map(RecoveryCaseResponse::from)
					.toList();
		}
		return recoveryCaseRepository.findByStaffIdWithRelations(current.id()).stream()
				.map(RecoveryCaseResponse::from)
				.toList();
	}

	@Transactional(readOnly = true)
	public RecoveryCaseResponse getById(Long id, UserPrincipal current) {
		RecoveryCase recoveryCase = recoveryCaseRepository
				.findByIdWithRelations(id)
				.orElseThrow(() -> new IllegalArgumentException("Recovery case not found"));
		assertCanRead(recoveryCase, current);
		return RecoveryCaseResponse.from(recoveryCase);
	}

	@Transactional
	public RecoveryCaseResponse create(RecoveryCaseRequest request, UserPrincipal current) {
		assertCanSubmit(current);
		assertLocationMatchesAssignment(current, request);
		RecoveryCase recoveryCase = new RecoveryCase();
		recoveryCase.setReferenceNumber("PENDING");
		recoveryCase.setMember(resolveMember(request.memberId()));
		recoveryCase.setStaff(resolveUser(current.id(), "Staff member"));
		applyEditableFields(recoveryCase, request);
		RecoveryCase saved = recoveryCaseRepository.save(recoveryCase);
		saved.setReferenceNumber(formatReference(saved));
		return RecoveryCaseResponse.from(recoveryCaseRepository.save(saved));
	}

	@Transactional
	public RecoveryCaseResponse update(Long id, RecoveryCaseRequest request, UserPrincipal current) {
		RecoveryCase recoveryCase = recoveryCaseRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Recovery case not found"));
		assertCanMutate(recoveryCase, current);
		assertLocationMatchesAssignment(current, request);
		if (request.memberId() != null) {
			recoveryCase.setMember(resolveMember(request.memberId()));
		}
		applyEditableFields(recoveryCase, request);
		return RecoveryCaseResponse.from(recoveryCaseRepository.save(recoveryCase));
	}

	@Transactional
	public void delete(Long id, UserPrincipal current) {
		RecoveryCase recoveryCase = recoveryCaseRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Recovery case not found"));
		assertCanMutate(recoveryCase, current);
		recoveryCaseRepository.delete(recoveryCase);
	}

	private void applyEditableFields(RecoveryCase recoveryCase, RecoveryCaseRequest request) {
		recoveryCase.setRecoveryDate(request.recoveryDate());
		recoveryCase.setRecoveryType(request.recoveryType().trim());
		recoveryCase.setPeriodUnderReview(trimToNull(request.periodUnderReview()));
		recoveryCase.setExpectedAmount(normalizeMoney(request.expectedAmount()));
		recoveryCase.setAmountRecovered(normalizeMoney(request.amountRecovered()));
		recoveryCase.setOutstandingBalance(normalizeMoney(request.outstandingBalance()));
		recoveryCase.setPaymentMethod(trimToNull(request.paymentMethod()));
		recoveryCase.setPaymentReference(trimToNull(request.paymentReference()));
		recoveryCase.setStatus(request.status().trim());
		recoveryCase.setPriority(request.priority().trim());
		recoveryCase.setProvince(request.province().trim());
		recoveryCase.setDistrict(request.district().trim());
		recoveryCase.setSector(request.sector().trim());
		recoveryCase.setCell(request.cell().trim());
		recoveryCase.setVillage(request.village().trim());
		recoveryCase.setWorkArea(trimToNull(request.workArea()));
		recoveryCase.setCompanyRepresentative(trimToNull(request.companyRepresentative()));
		recoveryCase.setRepresentativeContact(trimToNull(request.representativeContact()));
		recoveryCase.setCompanyResponse(trimToNull(request.companyResponse()));
		recoveryCase.setCommitmentDate(request.commitmentDate());
		recoveryCase.setFollowUpRequired(request.followUpRequired());
		recoveryCase.setNextFollowUpDate(request.nextFollowUpDate());
		recoveryCase.setSummary(request.summary().trim());
		recoveryCase.setNotes(trimToNull(request.notes()));
	}

	private Member resolveMember(Long memberId) {
		return memberRepository.findById(memberId).orElseThrow(() -> new IllegalArgumentException("Member not found"));
	}

	private User resolveUser(Long userId, String label) {
		return userRepository.findById(userId).orElseThrow(() -> new IllegalArgumentException(label + " not found"));
	}

	private void assertCanAccess(UserPrincipal current) {
		if (canViewAll(current) || isRecoveryOfficerStaff(current)) {
			return;
		}
		throw new AccessDeniedException("Recovery cases are only available to recovery officers and authorized reviewers");
	}

	private void assertCanSubmit(UserPrincipal current) {
		if (canViewAll(current) && current.role() != UserRole.STAFF) {
			return;
		}
		if (isRecoveryOfficerStaff(current)) {
			return;
		}
		throw new AccessDeniedException("Only recovery officers can record recovery cases");
	}

	private void assertCanRead(RecoveryCase recoveryCase, UserPrincipal current) {
		if (canViewAll(current) || isRecoveryOfficerStaff(current)) {
			return;
		}
		if (recoveryCase.getStaff() != null && current.id().equals(recoveryCase.getStaff().getId())) {
			return;
		}
		throw new AccessDeniedException("Not allowed to view this recovery case");
	}

	private void assertCanMutate(RecoveryCase recoveryCase, UserPrincipal current) {
		if (canViewAll(current) && current.role() != UserRole.STAFF) {
			return;
		}
		if (isRecoveryOfficerStaff(current)
				&& recoveryCase.getStaff() != null
				&& current.id().equals(recoveryCase.getStaff().getId())) {
			return;
		}
		throw new AccessDeniedException("Not allowed to update this recovery case");
	}

	private void assertLocationMatchesAssignment(UserPrincipal current, RecoveryCaseRequest request) {
		if (!isRecoveryOfficerStaff(current)) {
			return;
		}
		User user = userRepository.findById(current.id()).orElseThrow();
		if (!StringUtils.hasText(user.getAssignedProvince()) || !StringUtils.hasText(user.getAssignedDistrict())) {
			throw new IllegalArgumentException("Your user profile must have an assigned province and district before recording recovery cases");
		}
		if (!user.getAssignedProvince().equalsIgnoreCase(request.province().trim())) {
			throw new IllegalArgumentException("Province must match your assigned operating area");
		}
		if (!user.getAssignedDistrict().equalsIgnoreCase(request.district().trim())) {
			throw new IllegalArgumentException("District must match your assigned operating area");
		}
	}

	private boolean canViewAll(UserPrincipal current) {
		return current.role() == UserRole.ADMIN
				|| current.role() == UserRole.OPMGR
				|| current.role() == UserRole.EXSEC
				|| current.role() == UserRole.FINANCE
				|| current.role() == UserRole.CHAIRMAN;
	}

	private boolean isRecoveryOfficerStaff(UserPrincipal current) {
		if (current.role() != UserRole.STAFF) {
			return false;
		}
		User user = userRepository.findById(current.id()).orElse(null);
		return user != null && user.getStaffFunction() == StaffFunction.RECOVERY_OFFICER;
	}

	private static String formatReference(RecoveryCase recoveryCase) {
		int year = recoveryCase.getRecoveryDate() != null
				? recoveryCase.getRecoveryDate().getYear()
				: LocalDate.now().getYear();
		return "RCV-" + year + "-" + String.format("%04d", recoveryCase.getId());
	}

	private static BigDecimal normalizeMoney(BigDecimal value) {
		return value != null ? value : BigDecimal.ZERO;
	}

	private static String trimToNull(String value) {
		if (!StringUtils.hasText(value)) {
			return null;
		}
		return value.trim();
	}
}
