package rma.project.rma.service;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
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
import rma.project.rma.dto.LeaveClearanceRequest;
import rma.project.rma.dto.LeaveClearanceResponse;
import rma.project.rma.dto.LeaveClearanceReviewRequest;
import rma.project.rma.entity.LeaveClearance;
import rma.project.rma.entity.LeaveClearanceStatus;
import rma.project.rma.entity.User;
import rma.project.rma.entity.UserRole;
import rma.project.rma.repository.LeaveClearanceRepository;
import rma.project.rma.repository.UserRepository;
import rma.project.rma.security.UserPrincipal;

@Service
@RequiredArgsConstructor
public class LeaveClearanceCrudService {

	private static final int MAX_PDF_BYTES = 5 * 1024 * 1024;
	private static final ZoneId KIGALI_ZONE = ZoneId.of("Africa/Kigali");

	private final LeaveClearanceRepository leaveClearanceRepository;
	private final UserRepository userRepository;

	@Transactional(readOnly = true)
	public List<LeaveClearanceResponse> listAll(UserPrincipal current) {
		assertCanAccess(current);
		if (canViewAll(current)) {
			return leaveClearanceRepository.findAllWithRelations().stream()
					.map(LeaveClearanceResponse::from)
					.toList();
		}
		return leaveClearanceRepository.findByStaffIdWithRelations(current.id()).stream()
				.map(LeaveClearanceResponse::from)
				.toList();
	}

	@Transactional(readOnly = true)
	public LeaveClearanceResponse getById(Long id, UserPrincipal current) {
		LeaveClearance clearance = leaveClearanceRepository
				.findByIdWithRelations(id)
				.orElseThrow(() -> new IllegalArgumentException("Leave clearance not found"));
		assertCanRead(clearance, current);
		return LeaveClearanceResponse.from(clearance);
	}

	@Transactional(readOnly = true)
	public ResponseEntity<byte[]> getPdf(Long id, UserPrincipal current) {
		LeaveClearance clearance = leaveClearanceRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Leave clearance not found"));
		assertCanRead(clearance, current);
		byte[] data = clearance.getPdfData();
		if (data == null || data.length == 0) {
			return ResponseEntity.notFound().build();
		}
		String contentType = StringUtils.hasText(clearance.getPdfContentType())
				? clearance.getPdfContentType()
				: MediaType.APPLICATION_PDF_VALUE;
		String fileName = StringUtils.hasText(clearance.getPdfFileName())
				? clearance.getPdfFileName()
				: "leave-clearance.pdf";
		return ResponseEntity.ok()
				.header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + fileName.replace("\"", "") + "\"")
				.contentType(MediaType.parseMediaType(contentType))
				.body(data);
	}

	@Transactional
	public LeaveClearanceResponse create(LeaveClearanceRequest request, UserPrincipal current) {
		assertCanSubmit(current);
		LeaveClearance clearance = new LeaveClearance();
		clearance.setStaff(resolveStaff(current.id()));
		clearance.setDoneAtKigaliOn(LocalDate.now(KIGALI_ZONE));
		clearance.setStatus(LeaveClearanceStatus.PENDING);
		applyEditableFields(clearance, request);
		applyPdf(clearance, request, null);
		return LeaveClearanceResponse.from(leaveClearanceRepository.save(clearance));
	}

	@Transactional
	public LeaveClearanceResponse update(Long id, LeaveClearanceRequest request, UserPrincipal current) {
		LeaveClearance clearance = leaveClearanceRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Leave clearance not found"));
		assertCanMutate(clearance, current);
		if (clearance.getStatus() == LeaveClearanceStatus.APPROVED
				&& !StaffReportReviewSupport.isSystemAdmin(current)) {
			throw new IllegalArgumentException("Approved leave clearance requests cannot be updated");
		}
		if (clearance.getStatus() == LeaveClearanceStatus.REJECTED) {
			assertCanReviseRejected(clearance, current);
			clearance.setStatus(LeaveClearanceStatus.PENDING);
			clearance.setReviewer(null);
			clearance.setReviewedAt(null);
			clearance.setRejectionReason(null);
		}
		applyEditableFields(clearance, request);
		applyPdf(clearance, request, clearance);
		return LeaveClearanceResponse.from(leaveClearanceRepository.save(clearance));
	}

	@Transactional
	public LeaveClearanceResponse review(Long id, LeaveClearanceReviewRequest request, UserPrincipal current) {
		assertCanReview(current);
		LeaveClearance clearance = leaveClearanceRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Leave clearance not found"));
		if (clearance.getStatus() != LeaveClearanceStatus.PENDING) {
			throw new IllegalArgumentException("This leave clearance request has already been reviewed");
		}
		if (!request.approved()) {
			if (!StringUtils.hasText(request.rejectionReason())) {
				throw new IllegalArgumentException(
						"Feedback is required when returning a leave clearance request to staff");
			}
			String feedback = request.rejectionReason().trim();
			if (feedback.length() < 10) {
				throw new IllegalArgumentException(
						"Please explain what the staff member must change before resubmitting (at least 10 characters)");
			}
			clearance.setRejectionReason(feedback);
		}
		clearance.setStatus(request.approved() ? LeaveClearanceStatus.APPROVED : LeaveClearanceStatus.REJECTED);
		clearance.setReviewer(resolveStaff(current.id()));
		clearance.setReviewedAt(Instant.now());
		if (request.approved()) {
			clearance.setRejectionReason(null);
		}
		return LeaveClearanceResponse.from(leaveClearanceRepository.save(clearance));
	}

	@Transactional
	public void delete(Long id, UserPrincipal current) {
		LeaveClearance clearance = leaveClearanceRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Leave clearance not found"));
		assertCanMutate(clearance, current);
		if (clearance.getStatus() == LeaveClearanceStatus.APPROVED
				&& !StaffReportReviewSupport.isSystemAdmin(current)) {
			throw new IllegalArgumentException("Approved leave clearance requests cannot be deleted");
		}
		leaveClearanceRepository.delete(clearance);
	}

	private void applyEditableFields(LeaveClearance clearance, LeaveClearanceRequest request) {
		validateDates(request.startDate(), request.endDate(), request.resumptionDate(), request.days());
		clearance.setName(request.name().trim());
		clearance.setTitle(request.title().trim());
		clearance.setDepartment(trimToNull(request.department()));
		clearance.setLeaveType(request.leaveType());
		clearance.setReason(request.reason().trim());
		clearance.setStartDate(request.startDate());
		clearance.setEndDate(request.endDate());
		clearance.setResumptionDate(request.resumptionDate());
		clearance.setDays(request.days());
		clearance.setRelievingOfficer(request.relievingOfficer().trim());
		clearance.setHandoverNotes(trimToNull(request.handoverNotes()));
		clearance.setContactPhone(trimToNull(request.contactPhone()));
		clearance.setContactAddress(trimToNull(request.contactAddress()));
	}

	private String trimToNull(String value) {
		if (!StringUtils.hasText(value)) {
			return null;
		}
		return value.trim();
	}

	private void validateDates(LocalDate startDate, LocalDate endDate, LocalDate resumptionDate, Integer days) {
		if (endDate.isBefore(startDate)) {
			throw new IllegalArgumentException("End date must be on or after start date");
		}
		if (resumptionDate != null && resumptionDate.isBefore(endDate)) {
			throw new IllegalArgumentException("Resumption date must be on or after end date");
		}
		int expectedDays = computeDays(startDate, endDate);
		if (days == null || days != expectedDays) {
			throw new IllegalArgumentException("Days must match the leave period (" + expectedDays + " day(s))");
		}
	}

	private int computeDays(LocalDate startDate, LocalDate endDate) {
		return (int) ChronoUnit.DAYS.between(startDate, endDate) + 1;
	}

	private void applyPdf(LeaveClearance clearance, LeaveClearanceRequest request, LeaveClearance existing) {
		if (!StringUtils.hasText(request.pdfBase64())) {
			if (existing == null) {
				throw new IllegalArgumentException("Leave clearance PDF is required");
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
		clearance.setPdfFileName(request.pdfFileName().trim());
		clearance.setPdfContentType(
				StringUtils.hasText(request.pdfContentType())
						? request.pdfContentType().trim()
						: MediaType.APPLICATION_PDF_VALUE);
		clearance.setPdfData(data);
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

	private User resolveStaff(Long staffId) {
		return userRepository.findById(staffId).orElseThrow(() -> new IllegalArgumentException("Staff member not found"));
	}

	private void assertCanAccess(UserPrincipal current) {
		if (canViewAll(current) || isRequester(current)) {
			return;
		}
		throw new AccessDeniedException("Leave clearance is only available to staff and administrators");
	}

	private void assertCanSubmit(UserPrincipal current) {
		if (StaffReportReviewSupport.isSystemAdmin(current)
				|| current.role() == UserRole.OPMGR
				|| current.role() == UserRole.STAFF) {
			return;
		}
		throw new AccessDeniedException("Only staff can submit leave clearance requests");
	}

	private void assertCanReview(UserPrincipal current) {
		if (StaffReportReviewSupport.isSystemAdmin(current) || current.role() == UserRole.EXSEC) {
			return;
		}
		throw new AccessDeniedException("Only the Executive Secretary can review leave clearance requests");
	}

	private void assertCanRead(LeaveClearance clearance, UserPrincipal current) {
		if (canViewAll(current)) {
			return;
		}
		if (isRequester(current)
				&& clearance.getStaff() != null
				&& current.id().equals(clearance.getStaff().getId())) {
			return;
		}
		throw new AccessDeniedException("Not allowed to view this leave clearance request");
	}

	private void assertCanMutate(LeaveClearance clearance, UserPrincipal current) {
		if (StaffReportReviewSupport.isSystemAdmin(current)) {
			return;
		}
		if (clearance.getStatus() == LeaveClearanceStatus.REJECTED) {
			assertCanReviseRejected(clearance, current);
			return;
		}
		if (isRequester(current)
				&& clearance.getStaff() != null
				&& current.id().equals(clearance.getStaff().getId())) {
			return;
		}
		throw new AccessDeniedException("Not allowed to update this leave clearance request");
	}

	private void assertCanReviseRejected(LeaveClearance clearance, UserPrincipal current) {
		if (clearance.getStatus() != LeaveClearanceStatus.REJECTED) {
			return;
		}
		if (StaffReportReviewSupport.isSystemAdmin(current)) {
			return;
		}
		if (isRequester(current)
				&& clearance.getStaff() != null
				&& current.id().equals(clearance.getStaff().getId())) {
			return;
		}
		throw new AccessDeniedException("Only the staff member who submitted this request can revise it");
	}

	private boolean canViewAll(UserPrincipal current) {
		return current.role() == UserRole.ADMIN
				|| current.role() == UserRole.EXSEC
				|| current.role() == UserRole.CHAIRMAN;
	}

	private boolean isRequester(UserPrincipal current) {
		return current.role() == UserRole.STAFF || current.role() == UserRole.OPMGR;
	}
}
