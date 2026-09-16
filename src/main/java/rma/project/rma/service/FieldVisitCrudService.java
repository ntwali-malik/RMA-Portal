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
import rma.project.rma.dto.FieldVisitRequest;
import rma.project.rma.dto.FieldVisitResponse;
import rma.project.rma.dto.MemberOptionResponse;
import rma.project.rma.dto.StaffReportReviewRequest;
import rma.project.rma.entity.FieldVisit;
import rma.project.rma.entity.StaffReportStatus;
import rma.project.rma.entity.Member;
import rma.project.rma.entity.StaffFunction;
import rma.project.rma.entity.User;
import rma.project.rma.entity.UserRole;
import rma.project.rma.repository.FieldVisitRepository;
import rma.project.rma.repository.MemberRepository;
import rma.project.rma.repository.UserRepository;
import rma.project.rma.security.UserPrincipal;

@Service
@RequiredArgsConstructor
public class FieldVisitCrudService {

	private static final int MAX_PDF_BYTES = 5 * 1024 * 1024;

	private final FieldVisitRepository fieldVisitRepository;
	private final MemberRepository memberRepository;
	private final UserRepository userRepository;

	@Transactional(readOnly = true)
	public List<MemberOptionResponse> memberOptions() {
		return memberRepository.findAll().stream()
				.map(m -> new MemberOptionResponse(m.getId(), m.getCompanyName()))
				.toList();
	}

	@Transactional(readOnly = true)
	public List<FieldVisitResponse> listAll(UserPrincipal current) {
		assertCanAccessFieldVisits(current);
		if (canViewAllFieldVisits(current)) {
			return fieldVisitRepository.findAllWithRelations().stream().map(FieldVisitResponse::from).toList();
		}
		return fieldVisitRepository.findByGeologistIdWithRelations(current.id()).stream()
				.map(FieldVisitResponse::from)
				.toList();
	}

	@Transactional(readOnly = true)
	public FieldVisitResponse getById(Long id, UserPrincipal current) {
		FieldVisit visit = fieldVisitRepository
				.findByIdWithRelations(id)
				.orElseThrow(() -> new IllegalArgumentException("Field visit not found"));
		assertCanRead(visit, current);
		return FieldVisitResponse.from(visit);
	}

	@Transactional(readOnly = true)
	public ResponseEntity<byte[]> getPdf(Long id, UserPrincipal current) {
		FieldVisit visit = fieldVisitRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Field visit not found"));
		assertCanRead(visit, current);
		byte[] data = visit.getPdfData();
		if (data == null || data.length == 0) {
			return ResponseEntity.notFound().build();
		}
		String contentType = StringUtils.hasText(visit.getPdfContentType())
				? visit.getPdfContentType()
				: MediaType.APPLICATION_PDF_VALUE;
		String fileName = StringUtils.hasText(visit.getPdfFileName()) ? visit.getPdfFileName() : "field-visit.pdf";
		return ResponseEntity.ok()
				.header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + fileName.replace("\"", "") + "\"")
				.contentType(MediaType.parseMediaType(contentType))
				.body(data);
	}

	@Transactional
	public FieldVisitResponse create(FieldVisitRequest request, UserPrincipal current) {
		assertCanSubmitFieldVisit(current);
		FieldVisit visit = new FieldVisit();
		visit.setMember(resolveMember(request.memberId()));
		visit.setGeologist(resolveUser(current.id(), "Geologist"));
		visit.setSubmissionStatus(StaffReportStatus.PENDING);
		applyEditableFields(visit, request);
		applyPdf(visit, request, null);
		return FieldVisitResponse.from(fieldVisitRepository.save(visit));
	}

	@Transactional
	public FieldVisitResponse update(Long id, FieldVisitRequest request, UserPrincipal current) {
		FieldVisit visit = fieldVisitRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Field visit not found"));
		assertCanMutate(visit, current);
		StaffReportReviewSupport.assertNotApproved(visit.getSubmissionStatus(), "field visit", current);
		resetOnStaffResubmit(visit);
		if (request.memberId() != null) {
			visit.setMember(resolveMember(request.memberId()));
		}
		applyEditableFields(visit, request);
		applyPdf(visit, request, visit);
		return FieldVisitResponse.from(fieldVisitRepository.save(visit));
	}

	@Transactional
	public FieldVisitResponse review(Long id, StaffReportReviewRequest request, UserPrincipal current) {
		assertCanReview(current);
		FieldVisit visit = fieldVisitRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Field visit not found"));
		if (visit.getSubmissionStatus() != StaffReportStatus.PENDING) {
			throw new IllegalArgumentException("This field visit report has already been reviewed");
		}
		StaffReportReviewSupport.validateRejectFeedback(request.approved(), request.rejectionReason());
		visit.setSubmissionStatus(request.approved() ? StaffReportStatus.APPROVED : StaffReportStatus.REJECTED);
		visit.setReviewer(resolveUser(current.id(), "Reviewer"));
		visit.setReviewedAt(Instant.now());
		visit.setRejectionReason(StaffReportReviewSupport.trimFeedback(request.approved(), request.rejectionReason()));
		return FieldVisitResponse.from(fieldVisitRepository.save(visit));
	}

	@Transactional
	public void delete(Long id, UserPrincipal current) {
		FieldVisit visit = fieldVisitRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Field visit not found"));
		assertCanMutate(visit, current);
		StaffReportReviewSupport.assertNotApproved(visit.getSubmissionStatus(), "field visit", current);
		fieldVisitRepository.delete(visit);
	}

	private void resetOnStaffResubmit(FieldVisit visit) {
		if (visit.getSubmissionStatus() == StaffReportStatus.REJECTED) {
			visit.setSubmissionStatus(StaffReportStatus.PENDING);
			visit.setReviewer(null);
			visit.setReviewedAt(null);
			visit.setRejectionReason(null);
		}
	}

	private void applyEditableFields(FieldVisit visit, FieldVisitRequest request) {
		visit.setVisitDate(request.visitDate());
		visit.setNotes(trimToNull(request.notes()));
		visit.setGpsLat(request.gpsLat());
		visit.setGpsLng(request.gpsLng());
	}

	private void applyPdf(FieldVisit visit, FieldVisitRequest request, FieldVisit existing) {
		if (!StringUtils.hasText(request.pdfBase64())) {
			if (existing == null) {
				throw new IllegalArgumentException("Geology report PDF is required");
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
		visit.setPdfFileName(request.pdfFileName().trim());
		visit.setPdfContentType(
				StringUtils.hasText(request.pdfContentType())
						? request.pdfContentType().trim()
						: MediaType.APPLICATION_PDF_VALUE);
		visit.setPdfData(data);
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

	private void assertCanAccessFieldVisits(UserPrincipal current) {
		if (canViewAllFieldVisits(current) || isGeologistStaff(current)) {
			return;
		}
		throw new AccessDeniedException("Field visits are only available to geologists and administrators");
	}

	private void assertCanSubmitFieldVisit(UserPrincipal current) {
		if (current.role() == UserRole.ADMIN || current.role() == UserRole.OPMGR || isGeologistStaff(current)) {
			return;
		}
		throw new AccessDeniedException("Only geologists can record field visits");
	}

	private void assertCanRead(FieldVisit visit, UserPrincipal current) {
		if (canViewAllFieldVisits(current)) {
			return;
		}
		if (isGeologistStaff(current) && visit.getGeologist() != null && current.id().equals(visit.getGeologist().getId())) {
			return;
		}
		throw new AccessDeniedException("Not allowed to view this field visit");
	}

	private void assertCanMutate(FieldVisit visit, UserPrincipal current) {
		if (StaffReportReviewSupport.isSystemAdmin(current)) {
			return;
		}
		if (visit.getSubmissionStatus() == StaffReportStatus.REJECTED) {
			assertCanReviseRejected(visit, current);
			return;
		}
		if (isGeologistStaff(current) && isVisitOwner(visit, current)) {
			return;
		}
		throw new AccessDeniedException("Not allowed to update this field visit");
	}

	private void assertCanReviseRejected(FieldVisit visit, UserPrincipal current) {
		if (visit.getSubmissionStatus() != StaffReportStatus.REJECTED) {
			return;
		}
		if (StaffReportReviewSupport.isSystemAdmin(current)) {
			return;
		}
		if (isGeologistStaff(current) && isVisitOwner(visit, current)) {
			return;
		}
		throw new AccessDeniedException("Only the staff member who submitted this report can revise it");
	}

	private boolean isVisitOwner(FieldVisit visit, UserPrincipal current) {
		return visit.getGeologist() != null && current.id().equals(visit.getGeologist().getId());
	}

	private void assertCanReview(UserPrincipal current) {
		if (canReviewFieldVisits(current)) {
			return;
		}
		throw new AccessDeniedException("Only operations managers can review field visit reports");
	}

	private boolean canReviewFieldVisits(UserPrincipal current) {
		return current.role() == UserRole.ADMIN || current.role() == UserRole.OPMGR;
	}

	private boolean canViewAllFieldVisits(UserPrincipal current) {
		return current.role() == UserRole.ADMIN
				|| current.role() == UserRole.OPMGR
				|| current.role() == UserRole.EXSEC
				|| current.role() == UserRole.CHAIRMAN;
	}

	private boolean isGeologistStaff(UserPrincipal current) {
		if (current.role() != UserRole.STAFF) {
			return false;
		}
		User user = userRepository.findById(current.id()).orElse(null);
		return user != null && user.getStaffFunction() == StaffFunction.GEOLOGIST;
	}

	private static String trimToNull(String value) {
		if (!StringUtils.hasText(value)) {
			return null;
		}
		return value.trim();
	}
}
