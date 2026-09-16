export function formatSubmissionStatus(status) {
  const key = String(status || '').trim().toUpperCase();
  if (key === 'PENDING') return 'Pending review';
  if (key === 'APPROVED') return 'Approved';
  if (key === 'REJECTED') return 'Returned for revision';
  return key.replace(/_/g, ' ') || '—';
}

export function formatSubmissionStatusShort(status) {
  const key = String(status || '').trim().toUpperCase();
  if (key === 'PENDING') return 'Pending';
  if (key === 'APPROVED') return 'Approved';
  if (key === 'REJECTED') return 'Returned';
  return key.replace(/_/g, ' ') || '—';
}

/**
 * Staff can edit/delete their own pending/returned reports.
 * System ADMIN has full CRUD on every report (including approved).
 */
export function canMutateOwnReport(report, currentUserId, ownerField = 'staffId', options = {}) {
  if (!report) return false;
  if (options.isAdmin) return true;
  if (report.submissionStatus === 'APPROVED') return false;
  const ownerId = report[ownerField] ?? report.staffId ?? report.geologistId;
  if (currentUserId == null || ownerId == null) return false;
  if (report.submissionStatus === 'REJECTED' || report.submissionStatus === 'PENDING') {
    return Number(ownerId) === Number(currentUserId);
  }
  return false;
}

export function canReviseOwnReport(report, currentUserId, ownerField = 'staffId', options = {}) {
  if (options.isAdmin && report?.submissionStatus === 'REJECTED') return true;
  return canMutateOwnReport(report, currentUserId, ownerField, options) && report.submissionStatus === 'REJECTED';
}

export function validateReturnFeedback(feedback) {
  const trimmed = String(feedback || '').trim();
  if (!trimmed) return 'Feedback is required when returning a report to staff.';
  if (trimmed.length < 10) return 'Please explain what must be changed (at least 10 characters).';
  return null;
}
