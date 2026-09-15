export default function StaffReportReviewButtons({
  submissionStatus,
  canReviewReports = false,
  reviewing = false,
  onApprove,
  onReturn,
}) {
  if (!canReviewReports || submissionStatus !== 'PENDING') {
    return null;
  }

  return (
    <>
      <button type="button" className="btn-danger" disabled={reviewing} onClick={onReturn}>
        Return to staff
      </button>
      <button type="button" className="btn-primary" disabled={reviewing} onClick={onApprove}>
        Approve
      </button>
    </>
  );
}
