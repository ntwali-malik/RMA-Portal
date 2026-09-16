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
import rma.project.rma.dto.TravelClearanceRequest;
import rma.project.rma.dto.TravelClearanceResponse;
import rma.project.rma.dto.TravelClearanceReviewRequest;
import rma.project.rma.entity.TravelClearance;
import rma.project.rma.entity.TravelClearanceStatus;
import rma.project.rma.entity.User;
import rma.project.rma.entity.UserRole;
import rma.project.rma.repository.TravelClearanceRepository;
import rma.project.rma.repository.UserRepository;
import rma.project.rma.security.UserPrincipal;

@Service
@RequiredArgsConstructor
public class TravelClearanceCrudService {

	private static final int MAX_PDF_BYTES = 5 * 1024 * 1024;
	private static final ZoneId KIGALI_ZONE = ZoneId.of("Africa/Kigali");

	private final TravelClearanceRepository travelClearanceRepository;
	private final UserRepository userRepository;

	@Transactional(readOnly = true)
	public List<TravelClearanceResponse> listAll(UserPrincipal current) {
		assertCanAccess(current);
		if (canViewAll(current)) {
			return travelClearanceRepository.findAllWithRelations().stream()
					.map(TravelClearanceResponse::from)
					.toList();
		}
		return travelClearanceRepository.findByStaffIdWithRelations(current.id()).stream()
				.map(TravelClearanceResponse::from)
				.toList();
	}

	@Transactional(readOnly = true)
	public TravelClearanceResponse getById(Long id, UserPrincipal current) {
		TravelClearance clearance = travelClearanceRepository
				.findByIdWithRelations(id)
				.orElseThrow(() -> new IllegalArgumentException("Travel clearance not found"));
		assertCanRead(clearance, current);
		return TravelClearanceResponse.from(clearance);
	}

	@Transactional(readOnly = true)
	public ResponseEntity<byte[]> getPdf(Long id, UserPrincipal current) {
		TravelClearance clearance = travelClearanceRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Travel clearance not found"));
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
				: "travel-clearance.pdf";
		return ResponseEntity.ok()
				.header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + fileName.replace("\"", "") + "\"")
				.contentType(MediaType.parseMediaType(contentType))
				.body(data);
	}

	@Transactional
	public TravelClearanceResponse create(TravelClearanceRequest request, UserPrincipal current) {
		assertCanSubmit(current);
		TravelClearance clearance = new TravelClearance();
		clearance.setStaff(resolveStaff(current.id()));
		clearance.setDoneAtKigaliOn(LocalDate.now(KIGALI_ZONE));
		clearance.setStatus(TravelClearanceStatus.PENDING);
		applyEditableFields(clearance, request);
		applyPdf(clearance, request, null);
		return TravelClearanceResponse.from(travelClearanceRepository.save(clearance));
	}

	@Transactional
	public TravelClearanceResponse update(Long id, TravelClearanceRequest request, UserPrincipal current) {
		TravelClearance clearance = travelClearanceRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Travel clearance not found"));
		assertCanMutate(clearance, current);
		if (clearance.getStatus() == TravelClearanceStatus.APPROVED
				&& !StaffReportReviewSupport.isSystemAdmin(current)) {
			throw new IllegalArgumentException("Approved travel clearance requests cannot be updated");
		}
		if (clearance.getStatus() == TravelClearanceStatus.REJECTED) {
			assertCanReviseRejected(clearance, current);
			clearance.setStatus(TravelClearanceStatus.PENDING);
			clearance.setReviewer(null);
			clearance.setReviewedAt(null);
			clearance.setRejectionReason(null);
		}
		applyEditableFields(clearance, request);
		applyPdf(clearance, request, clearance);
		return TravelClearanceResponse.from(travelClearanceRepository.save(clearance));
	}

	@Transactional
	public TravelClearanceResponse review(Long id, TravelClearanceReviewRequest request, UserPrincipal current) {
		assertCanReview(current);
		TravelClearance clearance = travelClearanceRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Travel clearance not found"));
		if (clearance.getStatus() != TravelClearanceStatus.PENDING) {
			throw new IllegalArgumentException("This travel clearance request has already been reviewed");
		}
		if (!request.approved()) {
			if (!StringUtils.hasText(request.rejectionReason())) {
				throw new IllegalArgumentException(
						"Feedback is required when returning a travel clearance request to staff");
			}
			String feedback = request.rejectionReason().trim();
			if (feedback.length() < 10) {
				throw new IllegalArgumentException(
						"Please explain what the staff member must change before resubmitting (at least 10 characters)");
			}
			clearance.setRejectionReason(feedback);
		}
		clearance.setStatus(request.approved() ? TravelClearanceStatus.APPROVED : TravelClearanceStatus.REJECTED);
		clearance.setReviewer(resolveStaff(current.id()));
		clearance.setReviewedAt(Instant.now());
		if (request.approved()) {
			clearance.setRejectionReason(null);
		}
		return TravelClearanceResponse.from(travelClearanceRepository.save(clearance));
	}

	@Transactional
	public void delete(Long id, UserPrincipal current) {
		TravelClearance clearance = travelClearanceRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Travel clearance not found"));
		assertCanMutate(clearance, current);
		if (clearance.getStatus() == TravelClearanceStatus.APPROVED
				&& !StaffReportReviewSupport.isSystemAdmin(current)) {
			throw new IllegalArgumentException("Approved travel clearance requests cannot be deleted");
		}
		travelClearanceRepository.delete(clearance);
	}

	private void applyEditableFields(TravelClearance clearance, TravelClearanceRequest request) {
		validateDates(request.departureDate(), request.returnDate(), request.days());
		clearance.setName(request.name().trim());
		clearance.setTitle(request.title().trim());
		clearance.setAuthorizedDestination(request.authorizedDestination().trim());
		clearance.setPurpose(request.purpose().trim());
		clearance.setSponsor(request.sponsor().trim());
		clearance.setDepartureDate(request.departureDate());
		clearance.setReturnDate(request.returnDate());
		clearance.setDays(request.days());
	}

	private void validateDates(LocalDate departureDate, LocalDate returnDate, Integer days) {
		if (returnDate.isBefore(departureDate)) {
			throw new IllegalArgumentException("Date of return must be on or after departure date");
		}
		int expectedDays = computeDays(departureDate, returnDate);
		if (days == null || days != expectedDays) {
			throw new IllegalArgumentException("Days must match the travel period (" + expectedDays + " day(s))");
		}
	}

	private int computeDays(LocalDate departureDate, LocalDate returnDate) {
		return (int) ChronoUnit.DAYS.between(departureDate, returnDate) + 1;
	}

	private void applyPdf(TravelClearance clearance, TravelClearanceRequest request, TravelClearance existing) {
		if (!StringUtils.hasText(request.pdfBase64())) {
			if (existing == null) {
				throw new IllegalArgumentException("Travel clearance PDF is required");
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
		throw new AccessDeniedException("Travel clearance is only available to staff and administrators");
	}

	private void assertCanSubmit(UserPrincipal current) {
		if (StaffReportReviewSupport.isSystemAdmin(current)
				|| current.role() == UserRole.OPMGR
				|| current.role() == UserRole.STAFF) {
			return;
		}
		throw new AccessDeniedException("Only staff can submit travel clearance requests");
	}

	private void assertCanReview(UserPrincipal current) {
		if (StaffReportReviewSupport.isSystemAdmin(current) || current.role() == UserRole.EXSEC) {
			return;
		}
		throw new AccessDeniedException("Only the Executive Secretary can review travel clearance requests");
	}

	private void assertCanRead(TravelClearance clearance, UserPrincipal current) {
		if (canViewAll(current)) {
			return;
		}
		if (isRequester(current)
				&& clearance.getStaff() != null
				&& current.id().equals(clearance.getStaff().getId())) {
			return;
		}
		throw new AccessDeniedException("Not allowed to view this travel clearance request");
	}

	private void assertCanMutate(TravelClearance clearance, UserPrincipal current) {
		if (StaffReportReviewSupport.isSystemAdmin(current)) {
			return;
		}
		if (clearance.getStatus() == TravelClearanceStatus.REJECTED) {
			assertCanReviseRejected(clearance, current);
			return;
		}
		if (isRequester(current)
				&& clearance.getStaff() != null
				&& current.id().equals(clearance.getStaff().getId())) {
			return;
		}
		throw new AccessDeniedException("Not allowed to update this travel clearance request");
	}

	private void assertCanReviseRejected(TravelClearance clearance, UserPrincipal current) {
		if (clearance.getStatus() != TravelClearanceStatus.REJECTED) {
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
