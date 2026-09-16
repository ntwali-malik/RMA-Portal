package rma.project.rma.service;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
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
import rma.project.rma.dto.StaffReportReviewRequest;
import rma.project.rma.dto.StaffWeeklyReportRequest;
import rma.project.rma.dto.StaffWeeklyReportResponse;
import rma.project.rma.entity.StaffReportStatus;
import rma.project.rma.entity.StaffWeeklyReport;
import rma.project.rma.entity.User;
import rma.project.rma.entity.UserRole;
import rma.project.rma.repository.StaffWeeklyReportRepository;
import rma.project.rma.repository.UserRepository;
import rma.project.rma.security.UserPrincipal;

@Service
@RequiredArgsConstructor
public class StaffWeeklyReportCrudService {

	private static final int MAX_PDF_BYTES = 5 * 1024 * 1024;

	private final StaffWeeklyReportRepository reportRepository;
	private final UserRepository userRepository;

	@Transactional(readOnly = true)
	public List<StaffWeeklyReportResponse> listAll(UserPrincipal current) {
		assertCanAccess(current);
		if (canViewAll(current)) {
			return reportRepository.findAllWithRelations().stream().map(StaffWeeklyReportResponse::from).toList();
		}
		return reportRepository.findByStaffIdWithRelations(current.id()).stream()
				.map(StaffWeeklyReportResponse::from)
				.toList();
	}

	@Transactional(readOnly = true)
	public StaffWeeklyReportResponse getById(Long id, UserPrincipal current) {
		StaffWeeklyReport report = reportRepository
				.findByIdWithRelations(id)
				.orElseThrow(() -> new IllegalArgumentException("Weekly report not found"));
		assertCanRead(report, current);
		return StaffWeeklyReportResponse.from(report);
	}

	@Transactional(readOnly = true)
	public ResponseEntity<byte[]> getPdf(Long id, UserPrincipal current) {
		StaffWeeklyReport report = reportRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Weekly report not found"));
		assertCanRead(report, current);
		byte[] data = report.getPdfData();
		if (data == null || data.length == 0) {
			return ResponseEntity.notFound().build();
		}
		String contentType = StringUtils.hasText(report.getPdfContentType())
				? report.getPdfContentType()
				: MediaType.APPLICATION_PDF_VALUE;
		String fileName = StringUtils.hasText(report.getPdfFileName())
				? report.getPdfFileName()
				: "weekly-report.pdf";
		return ResponseEntity.ok()
				.header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + fileName.replace("\"", "") + "\"")
				.contentType(MediaType.parseMediaType(contentType))
				.body(data);
	}

	@Transactional
	public StaffWeeklyReportResponse create(StaffWeeklyReportRequest request, UserPrincipal current) {
		assertCanSubmit(current);
		LocalDate weekStart = normalizeWeekStart(request.weekStart());
		Long staffId = current.id();
		if (reportRepository.existsByStaffIdAndWeekStart(staffId, weekStart)) {
			throw new IllegalArgumentException("A weekly report for this week has already been submitted");
		}
		StaffWeeklyReport report = new StaffWeeklyReport();
		report.setStaff(resolveStaff(staffId));
		report.setWeekStart(weekStart);
		report.setWeekEnd(weekStart.plusDays(6));
		report.setSubmissionStatus(StaffReportStatus.PENDING);
		applyEditableFields(report, request);
		applyPdf(report, request, null);
		return StaffWeeklyReportResponse.from(reportRepository.save(report));
	}

	@Transactional
	public StaffWeeklyReportResponse update(Long id, StaffWeeklyReportRequest request, UserPrincipal current) {
		StaffWeeklyReport report = reportRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Weekly report not found"));
		assertCanMutate(report, current);
		StaffReportReviewSupport.assertNotApproved(report.getSubmissionStatus(), "weekly report", current);
		resetOnStaffResubmit(report);
		LocalDate weekStart = normalizeWeekStart(request.weekStart());
		if (!weekStart.equals(report.getWeekStart())
				&& reportRepository.existsByStaffIdAndWeekStartAndIdNot(
						report.getStaff().getId(), weekStart, report.getId())) {
			throw new IllegalArgumentException("A weekly report for this week has already been submitted");
		}
		report.setWeekStart(weekStart);
		report.setWeekEnd(weekStart.plusDays(6));
		applyEditableFields(report, request);
		applyPdf(report, request, report);
		return StaffWeeklyReportResponse.from(reportRepository.save(report));
	}

	@Transactional
	public StaffWeeklyReportResponse review(Long id, StaffReportReviewRequest request, UserPrincipal current) {
		assertCanReview(current);
		StaffWeeklyReport report = reportRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Weekly report not found"));
		if (report.getSubmissionStatus() != StaffReportStatus.PENDING) {
			throw new IllegalArgumentException("This weekly report has already been reviewed");
		}
		StaffReportReviewSupport.validateRejectFeedback(request.approved(), request.rejectionReason());
		report.setSubmissionStatus(request.approved() ? StaffReportStatus.APPROVED : StaffReportStatus.REJECTED);
		report.setReviewer(resolveStaff(current.id()));
		report.setReviewedAt(Instant.now());
		report.setRejectionReason(StaffReportReviewSupport.trimFeedback(request.approved(), request.rejectionReason()));
		return StaffWeeklyReportResponse.from(reportRepository.save(report));
	}

	@Transactional
	public void delete(Long id, UserPrincipal current) {
		StaffWeeklyReport report = reportRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Weekly report not found"));
		assertCanMutate(report, current);
		StaffReportReviewSupport.assertNotApproved(report.getSubmissionStatus(), "weekly report", current);
		reportRepository.delete(report);
	}

	private void resetOnStaffResubmit(StaffWeeklyReport report) {
		if (report.getSubmissionStatus() == StaffReportStatus.REJECTED) {
			report.setSubmissionStatus(StaffReportStatus.PENDING);
			report.setReviewer(null);
			report.setReviewedAt(null);
			report.setRejectionReason(null);
		}
	}

	private void applyEditableFields(StaffWeeklyReport report, StaffWeeklyReportRequest request) {
		report.setSummary(trimToNull(request.summary()));
	}

	private void applyPdf(StaffWeeklyReport report, StaffWeeklyReportRequest request, StaffWeeklyReport existing) {
		if (!StringUtils.hasText(request.pdfBase64())) {
			if (existing == null) {
				throw new IllegalArgumentException("Weekly report PDF is required");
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
		report.setPdfFileName(request.pdfFileName().trim());
		report.setPdfContentType(
				StringUtils.hasText(request.pdfContentType())
						? request.pdfContentType().trim()
						: MediaType.APPLICATION_PDF_VALUE);
		report.setPdfData(data);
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

	private LocalDate normalizeWeekStart(LocalDate date) {
		return date.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
	}

	private void assertCanAccess(UserPrincipal current) {
		if (canViewAll(current) || current.role() == UserRole.STAFF) {
			return;
		}
		throw new AccessDeniedException("Weekly reports are only available to staff and administrators");
	}

	private void assertCanSubmit(UserPrincipal current) {
		if (canManageAll(current) || current.role() == UserRole.STAFF) {
			return;
		}
		throw new AccessDeniedException("Only staff can submit weekly reports");
	}

	private void assertCanRead(StaffWeeklyReport report, UserPrincipal current) {
		if (canViewAll(current)) {
			return;
		}
		if (current.role() == UserRole.STAFF
				&& report.getStaff() != null
				&& current.id().equals(report.getStaff().getId())) {
			return;
		}
		throw new AccessDeniedException("Not allowed to view this weekly report");
	}

	private void assertCanMutate(StaffWeeklyReport report, UserPrincipal current) {
		if (StaffReportReviewSupport.isSystemAdmin(current)) {
			return;
		}
		if (report.getSubmissionStatus() == StaffReportStatus.REJECTED) {
			assertCanReviseRejected(report, current);
			return;
		}
		if (current.role() == UserRole.STAFF
				&& report.getStaff() != null
				&& current.id().equals(report.getStaff().getId())) {
			return;
		}
		throw new AccessDeniedException("Not allowed to update this weekly report");
	}

	private void assertCanReviseRejected(StaffWeeklyReport report, UserPrincipal current) {
		if (report.getSubmissionStatus() != StaffReportStatus.REJECTED) {
			return;
		}
		if (StaffReportReviewSupport.isSystemAdmin(current)) {
			return;
		}
		if (current.role() == UserRole.STAFF
				&& report.getStaff() != null
				&& current.id().equals(report.getStaff().getId())) {
			return;
		}
		throw new AccessDeniedException("Only the staff member who submitted this report can revise it");
	}

	private void assertCanReview(UserPrincipal current) {
		if (canReview(current)) {
			return;
		}
		throw new AccessDeniedException("Only operations managers can review weekly reports");
	}

	private boolean canReview(UserPrincipal current) {
		return current.role() == UserRole.ADMIN || current.role() == UserRole.OPMGR;
	}

	private boolean canViewAll(UserPrincipal current) {
		return current.role() == UserRole.ADMIN
				|| current.role() == UserRole.OPMGR
				|| current.role() == UserRole.EXSEC
				|| current.role() == UserRole.CHAIRMAN;
	}

	private boolean canManageAll(UserPrincipal current) {
		return current.role() == UserRole.ADMIN || current.role() == UserRole.OPMGR;
	}

	private static String trimToNull(String value) {
		if (!StringUtils.hasText(value)) {
			return null;
		}
		return value.trim();
	}
}
