export default function StaffReportRejectionNotice({ reviewerName, rejectionReason, canRevise = false }) {
  if (!rejectionReason) return null;

  return (
    <div className="tc-rejection-notice" role="alert">
      <strong>Returned to staff for revision</strong>
      <p>
        {reviewerName
          ? `${reviewerName} requested the following changes before this report can be approved:`
          : 'Please address the following feedback before resubmitting:'}
      </p>
      <blockquote>{rejectionReason}</blockquote>
      {canRevise ? (
        <p className="tc-rejection-notice-hint">Revise the report and resubmit it for review.</p>
      ) : null}
    </div>
  );
}
