package rma.project.rma.service;

import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import rma.project.rma.dto.EnvironmentalInspectionRequest;
import rma.project.rma.dto.EnvironmentalInspectionResponse;
import rma.project.rma.dto.MemberOptionResponse;
import rma.project.rma.entity.EnvironmentalInspection;
import rma.project.rma.entity.Member;
import rma.project.rma.entity.StaffFunction;
import rma.project.rma.entity.User;
import rma.project.rma.entity.UserRole;
import rma.project.rma.repository.EnvironmentalInspectionRepository;
import rma.project.rma.repository.MemberRepository;
import rma.project.rma.repository.UserRepository;
import rma.project.rma.security.UserPrincipal;

@Service
@RequiredArgsConstructor
public class EnvironmentalInspectionCrudService {

	private final EnvironmentalInspectionRepository inspectionRepository;
	private final MemberRepository memberRepository;
	private final UserRepository userRepository;

	@Transactional(readOnly = true)
	public List<MemberOptionResponse> memberOptions() {
		return memberRepository.findAll().stream()
				.map(m -> new MemberOptionResponse(m.getId(), m.getCompanyName()))
				.toList();
	}

	@Transactional(readOnly = true)
	public List<EnvironmentalInspectionResponse> listAll(UserPrincipal current) {
		assertCanAccess(current);
		if (canViewAll(current)) {
			return inspectionRepository.findAllWithRelations().stream()
					.map(EnvironmentalInspectionResponse::from)
					.toList();
		}
		if (isEnvironmentalCoordinatorStaff(current)) {
			User user = userRepository.findById(current.id()).orElseThrow();
			if (StringUtils.hasText(user.getAssignedProvince()) && StringUtils.hasText(user.getAssignedDistrict())) {
				return inspectionRepository
						.findByProvinceAndDistrictWithRelations(
								user.getAssignedProvince().trim(),
								user.getAssignedDistrict().trim())
						.stream()
						.map(EnvironmentalInspectionResponse::from)
						.toList();
			}
			return inspectionRepository.findAllWithRelations().stream()
					.map(EnvironmentalInspectionResponse::from)
					.toList();
		}
		return inspectionRepository.findByStaffIdWithRelations(current.id()).stream()
				.map(EnvironmentalInspectionResponse::from)
				.toList();
	}

	@Transactional(readOnly = true)
	public EnvironmentalInspectionResponse getById(Long id, UserPrincipal current) {
		EnvironmentalInspection inspection = inspectionRepository
				.findByIdWithRelations(id)
				.orElseThrow(() -> new IllegalArgumentException("Environmental inspection not found"));
		assertCanRead(inspection, current);
		return EnvironmentalInspectionResponse.from(inspection);
	}

	@Transactional
	public EnvironmentalInspectionResponse create(EnvironmentalInspectionRequest request, UserPrincipal current) {
		assertCanSubmit(current);
		assertLocationMatchesAssignment(current, request);
		EnvironmentalInspection inspection = new EnvironmentalInspection();
		inspection.setMember(resolveMember(request.memberId()));
		inspection.setStaff(resolveUser(current.id(), "Staff member"));
		applyEditableFields(inspection, request);
		return EnvironmentalInspectionResponse.from(inspectionRepository.save(inspection));
	}

	@Transactional
	public EnvironmentalInspectionResponse update(Long id, EnvironmentalInspectionRequest request, UserPrincipal current) {
		EnvironmentalInspection inspection = inspectionRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Environmental inspection not found"));
		assertCanMutate(inspection, current);
		assertLocationMatchesAssignment(current, request);
		if (request.memberId() != null) {
			inspection.setMember(resolveMember(request.memberId()));
		}
		applyEditableFields(inspection, request);
		return EnvironmentalInspectionResponse.from(inspectionRepository.save(inspection));
	}

	@Transactional
	public void delete(Long id, UserPrincipal current) {
		EnvironmentalInspection inspection = inspectionRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Environmental inspection not found"));
		assertCanMutate(inspection, current);
		inspectionRepository.delete(inspection);
	}

	private void applyEditableFields(EnvironmentalInspection inspection, EnvironmentalInspectionRequest request) {
		inspection.setVisitDate(request.visitDate());
		inspection.setNotes(trimToNull(request.notes()));
		inspection.setProvince(request.province().trim());
		inspection.setDistrict(request.district().trim());
		inspection.setSector(request.sector().trim());
		inspection.setCell(request.cell().trim());
		inspection.setVillage(request.village().trim());
	}

	private Member resolveMember(Long memberId) {
		return memberRepository.findById(memberId).orElseThrow(() -> new IllegalArgumentException("Member not found"));
	}

	private User resolveUser(Long userId, String label) {
		return userRepository.findById(userId).orElseThrow(() -> new IllegalArgumentException(label + " not found"));
	}

	private void assertCanAccess(UserPrincipal current) {
		if (canViewAll(current) || isEnvironmentalistStaff(current) || isEnvironmentalCoordinatorStaff(current)) {
			return;
		}
		throw new AccessDeniedException("Environmental inspections are only available to environmental staff and administrators");
	}

	private void assertCanSubmit(UserPrincipal current) {
		if (canViewAll(current) || isEnvironmentalistStaff(current)) {
			return;
		}
		throw new AccessDeniedException("Only environmentalists can record environmental inspections");
	}

	private void assertCanRead(EnvironmentalInspection inspection, UserPrincipal current) {
		if (canViewAll(current)) {
			return;
		}
		if (isEnvironmentalCoordinatorStaff(current) && inspectionInCoordinatorArea(inspection, current)) {
			return;
		}
		if (isEnvironmentalistStaff(current)
				&& inspection.getStaff() != null
				&& current.id().equals(inspection.getStaff().getId())) {
			return;
		}
		throw new AccessDeniedException("Not allowed to view this environmental inspection");
	}

	private void assertCanMutate(EnvironmentalInspection inspection, UserPrincipal current) {
		if (canViewAll(current)) {
			return;
		}
		if (isEnvironmentalistStaff(current)
				&& inspection.getStaff() != null
				&& current.id().equals(inspection.getStaff().getId())) {
			return;
		}
		throw new AccessDeniedException("Not allowed to update this environmental inspection");
	}

	private void assertLocationMatchesAssignment(UserPrincipal current, EnvironmentalInspectionRequest request) {
		if (!isEnvironmentalistStaff(current)) {
			return;
		}
		User user = userRepository.findById(current.id()).orElseThrow();
		if (!StringUtils.hasText(user.getAssignedProvince()) || !StringUtils.hasText(user.getAssignedDistrict())) {
			throw new IllegalArgumentException("Your user profile must have an assigned province and district before recording inspections");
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
				|| current.role() == UserRole.CHAIRMAN;
	}

	private boolean isEnvironmentalistStaff(UserPrincipal current) {
		if (current.role() != UserRole.STAFF) {
			return false;
		}
		User user = userRepository.findById(current.id()).orElse(null);
		return user != null && user.getStaffFunction() == StaffFunction.ENVIRONMENTALIST;
	}

	private boolean isEnvironmentalCoordinatorStaff(UserPrincipal current) {
		if (current.role() != UserRole.STAFF) {
			return false;
		}
		User user = userRepository.findById(current.id()).orElse(null);
		return user != null && user.getStaffFunction() == StaffFunction.ENVIRONMENTAL_COORDINATOR;
	}

	private boolean inspectionInCoordinatorArea(EnvironmentalInspection inspection, UserPrincipal current) {
		User user = userRepository.findById(current.id()).orElse(null);
		if (user == null || inspection == null) {
			return false;
		}
		if (!StringUtils.hasText(user.getAssignedProvince()) || !StringUtils.hasText(user.getAssignedDistrict())) {
			return true;
		}
		return user.getAssignedProvince().equalsIgnoreCase(inspection.getProvince())
				&& user.getAssignedDistrict().equalsIgnoreCase(inspection.getDistrict());
	}

	private static String trimToNull(String value) {
		if (!StringUtils.hasText(value)) {
			return null;
		}
		return value.trim();
	}
}
