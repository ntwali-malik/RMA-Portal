package rma.project.rma.service;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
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
import rma.project.rma.dto.RecoveryCaseRequest;
import rma.project.rma.dto.RecoveryCaseResponse;
import rma.project.rma.dto.StaffReportReviewRequest;
import rma.project.rma.entity.Member;
import rma.project.rma.entity.RecoveryCase;
import rma.project.rma.entity.StaffReportStatus;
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

	private static final int MAX_PDF_BYTES = 5 * 1024 * 1024;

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

	@Transactional(readOnly = true)
	public ResponseEntity<byte[]> getPdf(Long id, UserPrincipal current) {
		RecoveryCase recoveryCase = recoveryCaseRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Recovery case not found"));
		assertCanRead(recoveryCase, current);
		byte[] data = recoveryCase.getPdfData();
		if (data == null || data.length == 0) {
			return ResponseEntity.notFound().build();
		}
		String contentType = StringUtils.hasText(recoveryCase.getPdfContentType())
				? recoveryCase.getPdfContentType()
				: MediaType.APPLICATION_PDF_VALUE;
		String fileName = StringUtils.hasText(recoveryCase.getPdfFileName())
				? recoveryCase.getPdfFileName()
				: "recovery-case.pdf";
		return ResponseEntity.ok()
				.header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + fileName.replace("\"", "") + "\"")
				.contentType(MediaType.parseMediaType(contentType))
				.body(data);
	}

	@Transactional
	public RecoveryCaseResponse create(RecoveryCaseRequest request, UserPrincipal current) {
		assertCanSubmit(current);
		assertLocationMatchesAssignment(current, request);
		RecoveryCase recoveryCase = new RecoveryCase();
		recoveryCase.setReferenceNumber("PENDING");
		recoveryCase.setMember(resolveMember(request.memberId()));
		recoveryCase.setStaff(resolveUser(current.id(), "Staff member"));
		recoveryCase.setSubmissionStatus(StaffReportStatus.PENDING);
		applyEditableFields(recoveryCase, request);
		applyPdf(recoveryCase, request, null);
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
		StaffReportReviewSupport.assertNotApproved(recoveryCase.getSubmissionStatus(), "recovery case", current);
		resetOnStaffResubmit(recoveryCase);
		assertLocationMatchesAssignment(current, request);
		if (request.memberId() != null) {
			recoveryCase.setMember(resolveMember(request.memberId()));
		}
		applyEditableFields(recoveryCase, request);
		applyPdf(recoveryCase, request, recoveryCase);
		return RecoveryCaseResponse.from(recoveryCaseRepository.save(recoveryCase));
	}

	@Transactional
	public RecoveryCaseResponse review(Long id, StaffReportReviewRequest request, UserPrincipal current) {
		assertCanReview(current);
		RecoveryCase recoveryCase = recoveryCaseRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Recovery case not found"));
		if (recoveryCase.getSubmissionStatus() != StaffReportStatus.PENDING) {
			throw new IllegalArgumentException("This recovery case report has already been reviewed");
		}
		StaffReportReviewSupport.validateRejectFeedback(request.approved(), request.rejectionReason());
		recoveryCase.setSubmissionStatus(request.approved() ? StaffReportStatus.APPROVED : StaffReportStatus.REJECTED);
		recoveryCase.setReviewer(resolveUser(current.id(), "Reviewer"));
		recoveryCase.setReviewedAt(Instant.now());
		recoveryCase.setRejectionReason(StaffReportReviewSupport.trimFeedback(request.approved(), request.rejectionReason()));
		return RecoveryCaseResponse.from(recoveryCaseRepository.save(recoveryCase));
	}

	@Transactional
	public void delete(Long id, UserPrincipal current) {
		RecoveryCase recoveryCase = recoveryCaseRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Recovery case not found"));
		assertCanMutate(recoveryCase, current);
		StaffReportReviewSupport.assertNotApproved(recoveryCase.getSubmissionStatus(), "recovery case", current);
		recoveryCaseRepository.delete(recoveryCase);
	}

	private void resetOnStaffResubmit(RecoveryCase recoveryCase) {
		if (recoveryCase.getSubmissionStatus() == StaffReportStatus.REJECTED) {
			recoveryCase.setSubmissionStatus(StaffReportStatus.PENDING);
			recoveryCase.setReviewer(null);
			recoveryCase.setReviewedAt(null);
			recoveryCase.setRejectionReason(null);
		}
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

	private void applyPdf(RecoveryCase recoveryCase, RecoveryCaseRequest request, RecoveryCase existing) {
		if (!StringUtils.hasText(request.pdfBase64())) {
			if (existing == null) {
				throw new IllegalArgumentException("Recovery case report PDF is required");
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
		recoveryCase.setPdfFileName(request.pdfFileName().trim());
		recoveryCase.setPdfContentType(
				StringUtils.hasText(request.pdfContentType())
						? request.pdfContentType().trim()
						: MediaType.APPLICATION_PDF_VALUE);
		recoveryCase.setPdfData(data);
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
		if (canViewAll(current) || isRecoveryOfficerStaff(current)) {
			return;
		}
		throw new AccessDeniedException("Recovery cases are only available to recovery officers and authorized reviewers");
	}

	private void assertCanSubmit(UserPrincipal current) {
		if (current.role() == UserRole.ADMIN || current.role() == UserRole.OPMGR || isRecoveryOfficerStaff(current)) {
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
		if (StaffReportReviewSupport.isSystemAdmin(current)) {
			return;
		}
		if (recoveryCase.getSubmissionStatus() == StaffReportStatus.REJECTED) {
			assertCanReviseRejected(recoveryCase, current);
			return;
		}
		if (isRecoveryOfficerStaff(current) && isCaseOwner(recoveryCase, current)) {
			return;
		}
		throw new AccessDeniedException("Not allowed to update this recovery case");
	}

	private void assertCanReviseRejected(RecoveryCase recoveryCase, UserPrincipal current) {
		if (recoveryCase.getSubmissionStatus() != StaffReportStatus.REJECTED) {
			return;
		}
		if (StaffReportReviewSupport.isSystemAdmin(current)) {
			return;
		}
		if (isRecoveryOfficerStaff(current) && isCaseOwner(recoveryCase, current)) {
			return;
		}
		throw new AccessDeniedException("Only the staff member who submitted this report can revise it");
	}

	private boolean isCaseOwner(RecoveryCase recoveryCase, UserPrincipal current) {
		return recoveryCase.getStaff() != null && current.id().equals(recoveryCase.getStaff().getId());
	}

	private void assertCanReview(UserPrincipal current) {
		if (canReview(current)) {
			return;
		}
		throw new AccessDeniedException("Only operations managers can review recovery case reports");
	}

	private boolean canReview(UserPrincipal current) {
		return current.role() == UserRole.ADMIN || current.role() == UserRole.OPMGR;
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
