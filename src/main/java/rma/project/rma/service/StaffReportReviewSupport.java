package rma.project.rma.service;

import org.springframework.util.StringUtils;
import rma.project.rma.entity.StaffReportStatus;
import rma.project.rma.entity.UserRole;
import rma.project.rma.security.UserPrincipal;

public final class StaffReportReviewSupport {

	public static final int MIN_FEEDBACK_LENGTH = 10;

	private StaffReportReviewSupport() {}

	public static boolean isSystemAdmin(UserPrincipal current) {
		return current != null && current.role() == UserRole.ADMIN;
	}

	public static void assertNotApproved(StaffReportStatus status, String reportLabel) {
		if (status == StaffReportStatus.APPROVED) {
			throw new IllegalArgumentException("This " + reportLabel + " report has been approved and can no longer be changed");
		}
	}

	/** Staff cannot change approved reports; system ADMIN may still perform full CRUD. */
	public static void assertNotApproved(StaffReportStatus status, String reportLabel, UserPrincipal current) {
		if (isSystemAdmin(current)) {
			return;
		}
		assertNotApproved(status, reportLabel);
	}

	public static void validateRejectFeedback(boolean approved, String rejectionReason) {
		if (approved) {
			return;
		}
		if (!StringUtils.hasText(rejectionReason)) {
			throw new IllegalArgumentException("Feedback is required when returning a report to staff");
		}
		if (rejectionReason.trim().length() < MIN_FEEDBACK_LENGTH) {
			throw new IllegalArgumentException(
					"Please explain what the staff member must change before resubmitting (at least 10 characters)");
		}
	}

	public static String trimFeedback(boolean approved, String rejectionReason) {
		return approved ? null : rejectionReason.trim();
	}
}
