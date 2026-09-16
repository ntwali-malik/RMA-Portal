package rma.project.rma.service;

import java.time.Instant;
import java.util.Base64;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import rma.project.rma.dto.EnvironmentalInspectionRequest;
import rma.project.rma.dto.EnvironmentalInspectionResponse;
import rma.project.rma.dto.MemberOptionResponse;
import rma.project.rma.dto.StaffReportReviewRequest;
import rma.project.rma.entity.EnvironmentalInspection;
import rma.project.rma.entity.StaffReportStatus;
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

	private static final int MAX_PDF_BYTES = 5 * 1024 * 1024;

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

	@Transactional(readOnly = true)
	public ResponseEntity<byte[]> getPdf(Long id, UserPrincipal current) {
		EnvironmentalInspection inspection = inspectionRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Environmental inspection not found"));
		assertCanRead(inspection, current);
		byte[] data = inspection.getPdfData();
		if (data == null || data.length == 0) {
			return ResponseEntity.notFound().build();
		}
		String contentType = StringUtils.hasText(inspection.getPdfContentType())
				? inspection.getPdfContentType()
				: MediaType.APPLICATION_PDF_VALUE;
		String fileName = StringUtils.hasText(inspection.getPdfFileName())
				? inspection.getPdfFileName()
				: "environmental-inspection.pdf";
		return ResponseEntity.ok()
				.header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + fileName.replace("\"", "") + "\"")
				.contentType(MediaType.parseMediaType(contentType))
				.body(data);
	}

	@Transactional
	public EnvironmentalInspectionResponse create(EnvironmentalInspectionRequest request, UserPrincipal current) {
		assertCanSubmit(current);
		assertLocationMatchesAssignment(current, request);
		EnvironmentalInspection inspection = new EnvironmentalInspection();
		inspection.setMember(resolveMember(request.memberId()));
		inspection.setStaff(resolveUser(current.id(), "Staff member"));
		inspection.setSubmissionStatus(StaffReportStatus.PENDING);
		applyEditableFields(inspection, request);
		applyPdf(inspection, request, null);
		return EnvironmentalInspectionResponse.from(inspectionRepository.save(inspection));
	}

	@Transactional
	public EnvironmentalInspectionResponse update(Long id, EnvironmentalInspectionRequest request, UserPrincipal current) {
		EnvironmentalInspection inspection = inspectionRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Environmental inspection not found"));
		assertCanMutate(inspection, current);
		StaffReportReviewSupport.assertNotApproved(inspection.getSubmissionStatus(), "environmental inspection", current);
		resetOnStaffResubmit(inspection);
		assertLocationMatchesAssignment(current, request);
		if (request.memberId() != null) {
			inspection.setMember(resolveMember(request.memberId()));
		}
		applyEditableFields(inspection, request);
		applyPdf(inspection, request, inspection);
		return EnvironmentalInspectionResponse.from(inspectionRepository.save(inspection));
	}

	@Transactional
	public EnvironmentalInspectionResponse review(Long id, StaffReportReviewRequest request, UserPrincipal current) {
		assertCanReview(current);
		EnvironmentalInspection inspection = inspectionRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Environmental inspection not found"));
		if (inspection.getSubmissionStatus() != StaffReportStatus.PENDING) {
			throw new IllegalArgumentException("This environmental inspection report has already been reviewed");
		}
		StaffReportReviewSupport.validateRejectFeedback(request.approved(), request.rejectionReason());
		inspection.setSubmissionStatus(request.approved() ? StaffReportStatus.APPROVED : StaffReportStatus.REJECTED);
		inspection.setReviewer(resolveUser(current.id(), "Reviewer"));
		inspection.setReviewedAt(Instant.now());
		inspection.setRejectionReason(StaffReportReviewSupport.trimFeedback(request.approved(), request.rejectionReason()));
		return EnvironmentalInspectionResponse.from(inspectionRepository.save(inspection));
	}

	@Transactional
	public void delete(Long id, UserPrincipal current) {
		EnvironmentalInspection inspection = inspectionRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Environmental inspection not found"));
		assertCanMutate(inspection, current);
		StaffReportReviewSupport.assertNotApproved(inspection.getSubmissionStatus(), "environmental inspection", current);
		inspectionRepository.delete(inspection);
	}

	private void resetOnStaffResubmit(EnvironmentalInspection inspection) {
		if (inspection.getSubmissionStatus() == StaffReportStatus.REJECTED) {
			inspection.setSubmissionStatus(StaffReportStatus.PENDING);
			inspection.setReviewer(null);
			inspection.setReviewedAt(null);
			inspection.setRejectionReason(null);
		}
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

	private void applyPdf(
			EnvironmentalInspection inspection, EnvironmentalInspectionRequest request, EnvironmentalInspection existing) {
		if (!StringUtils.hasText(request.pdfBase64())) {
			if (existing == null) {
				throw new IllegalArgumentException("Inspection report PDF is required");
			}
			return;
		}
		if (!StringUtils.hasText(request.pdfFileName())) {
			throw new IllegalArgumentException("PDF file name is required");
		}
		byte[] data = decodePdf(request.pdfBase64());
		if (data.length > MAX_PDF_BYTES) {
			throw new IllegalArgumentException("PDF is too large (maximum 5 MB)");
		}
		inspection.setPdfFileName(request.pdfFileName().trim());
		inspection.setPdfContentType(
				StringUtils.hasText(request.pdfContentType())
						? request.pdfContentType().trim()
						: MediaType.APPLICATION_PDF_VALUE);
		inspection.setPdfData(data);
	}

	private byte[] decodePdf(String pdfBase64) {
		String raw = pdfBase64.trim();
		int comma = raw.indexOf(',');
		if (raw.startsWith("data:") && comma > 0) {
			raw = raw.substring(comma + 1);
		}
		try {
			return Base64.getDecoder().decode(raw);
		} catch (IllegalArgumentException ex) {
			throw new IllegalArgumentException("PDF could not be decoded");
		}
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
		if (current.role() == UserRole.ADMIN || current.role() == UserRole.OPMGR || isEnvironmentalistStaff(current)) {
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
		if (StaffReportReviewSupport.isSystemAdmin(current)) {
			return;
		}
		if (inspection.getSubmissionStatus() == StaffReportStatus.REJECTED) {
			assertCanReviseRejected(inspection, current);
			return;
		}
		if (isEnvironmentalistStaff(current) && isInspectionOwner(inspection, current)) {
			return;
		}
		throw new AccessDeniedException("Not allowed to update this environmental inspection");
	}

	private void assertCanReviseRejected(EnvironmentalInspection inspection, UserPrincipal current) {
		if (inspection.getSubmissionStatus() != StaffReportStatus.REJECTED) {
			return;
		}
		if (StaffReportReviewSupport.isSystemAdmin(current)) {
			return;
		}
		if (isEnvironmentalistStaff(current) && isInspectionOwner(inspection, current)) {
			return;
		}
		throw new AccessDeniedException("Only the staff member who submitted this report can revise it");
	}

	private boolean isInspectionOwner(EnvironmentalInspection inspection, UserPrincipal current) {
		return inspection.getStaff() != null && current.id().equals(inspection.getStaff().getId());
	}

	private void assertCanReview(UserPrincipal current) {
		if (canReview(current)) {
			return;
		}
		throw new AccessDeniedException("Only operations managers can review environmental inspection reports");
	}

	private boolean canReview(UserPrincipal current) {
		return current.role() == UserRole.ADMIN || current.role() == UserRole.OPMGR;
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
