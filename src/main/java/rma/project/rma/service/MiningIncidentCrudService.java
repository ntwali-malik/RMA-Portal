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
import rma.project.rma.dto.MemberOptionResponse;
import rma.project.rma.dto.MiningIncidentRequest;
import rma.project.rma.dto.MiningIncidentResponse;
import rma.project.rma.dto.StaffReportReviewRequest;
import rma.project.rma.entity.Member;
import rma.project.rma.entity.MiningIncident;
import rma.project.rma.entity.StaffReportStatus;
import rma.project.rma.entity.StaffFunction;
import rma.project.rma.entity.User;
import rma.project.rma.entity.UserRole;
import rma.project.rma.repository.MemberRepository;
import rma.project.rma.repository.MiningIncidentRepository;
import rma.project.rma.repository.UserRepository;
import rma.project.rma.security.UserPrincipal;

@Service
@RequiredArgsConstructor
public class MiningIncidentCrudService {

	private static final int MAX_PDF_BYTES = 5 * 1024 * 1024;

	private final MiningIncidentRepository incidentRepository;
	private final MemberRepository memberRepository;
	private final UserRepository userRepository;

	@Transactional(readOnly = true)
	public List<MemberOptionResponse> memberOptions() {
		return memberRepository.findAll().stream()
				.map(m -> new MemberOptionResponse(m.getId(), m.getCompanyName()))
				.toList();
	}

	@Transactional(readOnly = true)
	public List<MiningIncidentResponse> listAll(UserPrincipal current) {
		assertCanAccess(current);
		if (canViewAll(current)) {
			return incidentRepository.findAllWithRelations().stream()
					.map(MiningIncidentResponse::from)
					.toList();
		}
		if (isAreaScopedStaff(current)) {
			User user = userRepository.findById(current.id()).orElseThrow();
			if (StringUtils.hasText(user.getAssignedProvince()) && StringUtils.hasText(user.getAssignedDistrict())) {
				return incidentRepository
						.findByProvinceAndDistrictWithRelations(
								user.getAssignedProvince().trim(),
								user.getAssignedDistrict().trim())
						.stream()
						.map(MiningIncidentResponse::from)
						.toList();
			}
		}
		return incidentRepository.findByStaffIdWithRelations(current.id()).stream()
				.map(MiningIncidentResponse::from)
				.toList();
	}

	@Transactional(readOnly = true)
	public MiningIncidentResponse getById(Long id, UserPrincipal current) {
		MiningIncident incident = incidentRepository
				.findByIdWithRelations(id)
				.orElseThrow(() -> new IllegalArgumentException("Mining incident not found"));
		assertCanRead(incident, current);
		return MiningIncidentResponse.from(incident);
	}

	@Transactional(readOnly = true)
	public ResponseEntity<byte[]> getPdf(Long id, UserPrincipal current) {
		MiningIncident incident = incidentRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Mining incident not found"));
		assertCanRead(incident, current);
		byte[] data = incident.getPdfData();
		if (data == null || data.length == 0) {
			return ResponseEntity.notFound().build();
		}
		String contentType = StringUtils.hasText(incident.getPdfContentType())
				? incident.getPdfContentType()
				: MediaType.APPLICATION_PDF_VALUE;
		String fileName = StringUtils.hasText(incident.getPdfFileName())
				? incident.getPdfFileName()
				: "mining-incident.pdf";
		return ResponseEntity.ok()
				.header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + fileName.replace("\"", "") + "\"")
				.contentType(MediaType.parseMediaType(contentType))
				.body(data);
	}

	@Transactional
	public MiningIncidentResponse create(MiningIncidentRequest request, UserPrincipal current) {
		assertCanSubmit(current);
		assertLocationMatchesAssignment(current, request);
		MiningIncident incident = new MiningIncident();
		incident.setMember(resolveMember(request.memberId()));
		incident.setStaff(resolveUser(current.id(), "Staff member"));
		incident.setSubmissionStatus(StaffReportStatus.PENDING);
		applyEditableFields(incident, request);
		applyPdf(incident, request, null);
		return MiningIncidentResponse.from(incidentRepository.save(incident));
	}

	@Transactional
	public MiningIncidentResponse update(Long id, MiningIncidentRequest request, UserPrincipal current) {
		MiningIncident incident = incidentRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Mining incident not found"));
		assertCanMutate(incident, current);
		StaffReportReviewSupport.assertNotApproved(incident.getSubmissionStatus(), "mining incident", current);
		resetOnStaffResubmit(incident);
		assertLocationMatchesAssignment(current, request);
		if (request.memberId() != null) {
			incident.setMember(resolveMember(request.memberId()));
		}
		applyEditableFields(incident, request);
		applyPdf(incident, request, incident);
		return MiningIncidentResponse.from(incidentRepository.save(incident));
	}

	@Transactional
	public MiningIncidentResponse review(Long id, StaffReportReviewRequest request, UserPrincipal current) {
		assertCanReview(current);
		MiningIncident incident = incidentRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Mining incident not found"));
		if (incident.getSubmissionStatus() != StaffReportStatus.PENDING) {
			throw new IllegalArgumentException("This mining incident report has already been reviewed");
		}
		StaffReportReviewSupport.validateRejectFeedback(request.approved(), request.rejectionReason());
		incident.setSubmissionStatus(request.approved() ? StaffReportStatus.APPROVED : StaffReportStatus.REJECTED);
		incident.setReviewer(resolveUser(current.id(), "Reviewer"));
		incident.setReviewedAt(Instant.now());
		incident.setRejectionReason(StaffReportReviewSupport.trimFeedback(request.approved(), request.rejectionReason()));
		return MiningIncidentResponse.from(incidentRepository.save(incident));
	}

	@Transactional
	public void delete(Long id, UserPrincipal current) {
		MiningIncident incident = incidentRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Mining incident not found"));
		assertCanMutate(incident, current);
		StaffReportReviewSupport.assertNotApproved(incident.getSubmissionStatus(), "mining incident", current);
		incidentRepository.delete(incident);
	}

	private void resetOnStaffResubmit(MiningIncident incident) {
		if (incident.getSubmissionStatus() == StaffReportStatus.REJECTED) {
			incident.setSubmissionStatus(StaffReportStatus.PENDING);
			incident.setReviewer(null);
			incident.setReviewedAt(null);
			incident.setRejectionReason(null);
		}
	}

	private void applyEditableFields(MiningIncident incident, MiningIncidentRequest request) {
		incident.setIncidentDate(request.incidentDate());
		incident.setIncidentTime(request.incidentTime());
		incident.setIncidentType(request.incidentType().trim());
		incident.setSeverity(request.severity().trim());
		incident.setShift(trimToNull(request.shift()));
		incident.setWorkArea(trimToNull(request.workArea()));
		incident.setProvince(request.province().trim());
		incident.setDistrict(request.district().trim());
		incident.setSector(request.sector().trim());
		incident.setCell(request.cell().trim());
		incident.setVillage(request.village().trim());
		incident.setPersonsInjured(request.personsInjured() != null ? request.personsInjured() : 0);
		incident.setFatalities(request.fatalities() != null ? request.fatalities() : 0);
		incident.setInjuredPersonNames(trimToNull(request.injuredPersonNames()));
		incident.setDeceasedPersonNames(trimToNull(request.deceasedPersonNames()));
		if (incident.getFatalities() > 0 && !StringUtils.hasText(incident.getDeceasedPersonNames())) {
			throw new IllegalArgumentException("Enter the full names of people who died when fatalities are recorded.");
		}
		incident.setEquipmentInvolved(trimToNull(request.equipmentInvolved()));
		incident.setImmediateCause(trimToNull(request.immediateCause()));
		incident.setCorrectiveActions(trimToNull(request.correctiveActions()));
		incident.setOperationsSuspended(request.operationsSuspended());
		incident.setInvestigationStatus(request.investigationStatus().trim());
		incident.setNotes(trimToNull(request.notes()));
	}

	private void applyPdf(MiningIncident incident, MiningIncidentRequest request, MiningIncident existing) {
		if (!StringUtils.hasText(request.pdfBase64())) {
			if (existing == null) {
				throw new IllegalArgumentException("Incident report PDF is required");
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
		incident.setPdfFileName(request.pdfFileName().trim());
		incident.setPdfContentType(
				StringUtils.hasText(request.pdfContentType())
						? request.pdfContentType().trim()
						: MediaType.APPLICATION_PDF_VALUE);
		incident.setPdfData(data);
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
		if (canViewAll(current) || isAreaScopedStaff(current)) {
			return;
		}
		throw new AccessDeniedException("Mining incidents are only available to field staff and administrators");
	}

	private void assertCanSubmit(UserPrincipal current) {
		if (current.role() == UserRole.ADMIN || current.role() == UserRole.OPMGR || isMineEngineerStaff(current)) {
			return;
		}
		throw new AccessDeniedException("Only mine engineers can record mining incidents");
	}

	private void assertCanRead(MiningIncident incident, UserPrincipal current) {
		if (canViewAll(current)) {
			return;
		}
		if (isMineEngineerStaff(current)
				&& incident.getStaff() != null
				&& current.id().equals(incident.getStaff().getId())) {
			return;
		}
		if (isAreaScopedStaff(current) && incidentInAssignedArea(incident, current)) {
			return;
		}
		throw new AccessDeniedException("Not allowed to view this mining incident");
	}

	private void assertCanMutate(MiningIncident incident, UserPrincipal current) {
		if (StaffReportReviewSupport.isSystemAdmin(current)) {
			return;
		}
		if (incident.getSubmissionStatus() == StaffReportStatus.REJECTED) {
			assertCanReviseRejected(incident, current);
			return;
		}
		if (isMineEngineerStaff(current) && isIncidentOwner(incident, current)) {
			return;
		}
		throw new AccessDeniedException("Not allowed to update this mining incident");
	}

	private void assertCanReviseRejected(MiningIncident incident, UserPrincipal current) {
		if (incident.getSubmissionStatus() != StaffReportStatus.REJECTED) {
			return;
		}
		if (StaffReportReviewSupport.isSystemAdmin(current)) {
			return;
		}
		if (isMineEngineerStaff(current) && isIncidentOwner(incident, current)) {
			return;
		}
		throw new AccessDeniedException("Only the staff member who submitted this report can revise it");
	}

	private boolean isIncidentOwner(MiningIncident incident, UserPrincipal current) {
		return incident.getStaff() != null && current.id().equals(incident.getStaff().getId());
	}

	private void assertCanReview(UserPrincipal current) {
		if (canReview(current)) {
			return;
		}
		throw new AccessDeniedException("Only operations managers can review mining incident reports");
	}

	private boolean canReview(UserPrincipal current) {
		return current.role() == UserRole.ADMIN || current.role() == UserRole.OPMGR;
	}

	private void assertLocationMatchesAssignment(UserPrincipal current, MiningIncidentRequest request) {
		if (!isMineEngineerStaff(current)) {
			return;
		}
		User user = userRepository.findById(current.id()).orElseThrow();
		if (!StringUtils.hasText(user.getAssignedProvince()) || !StringUtils.hasText(user.getAssignedDistrict())) {
			throw new IllegalArgumentException("Your user profile must have an assigned province and district before recording incidents");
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

	private boolean isMineEngineerStaff(UserPrincipal current) {
		if (current.role() != UserRole.STAFF) {
			return false;
		}
		User user = userRepository.findById(current.id()).orElse(null);
		return user != null && user.getStaffFunction() == StaffFunction.MINE_ENGINEER;
	}

	private boolean isAreaScopedStaff(UserPrincipal current) {
		if (current.role() != UserRole.STAFF) {
			return false;
		}
		User user = userRepository.findById(current.id()).orElse(null);
		return user != null
				&& (user.getStaffFunction() == StaffFunction.MINE_ENGINEER
						|| user.getStaffFunction() == StaffFunction.GEOLOGIST);
	}

	private boolean incidentInAssignedArea(MiningIncident incident, UserPrincipal current) {
		User user = userRepository.findById(current.id()).orElse(null);
		if (user == null
				|| !StringUtils.hasText(user.getAssignedProvince())
				|| !StringUtils.hasText(user.getAssignedDistrict())
				|| !StringUtils.hasText(incident.getProvince())
				|| !StringUtils.hasText(incident.getDistrict())) {
			return false;
		}
		return user.getAssignedProvince().equalsIgnoreCase(incident.getProvince().trim())
				&& user.getAssignedDistrict().equalsIgnoreCase(incident.getDistrict().trim());
	}

	private static String trimToNull(String value) {
		if (!StringUtils.hasText(value)) {
			return null;
		}
		return value.trim();
	}
}
