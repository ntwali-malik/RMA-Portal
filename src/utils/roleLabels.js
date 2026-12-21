/** Short professional label for the Executive Secretary role in UI and documents. */
export const ES_LABEL = 'E.S';

const ROLE_LABELS = {
  ADMIN: 'Administrator',
  FINANCE: 'Finance Officer',
  EXSEC: ES_LABEL,
  CHAIRMAN: 'Chairman',
  STAFF: 'Staff Member',
  MTRADER: 'Mineral Trader',
  MCOMPANY: 'Mining Company',
  OPMGR: 'Operation Manager',
  GUEST: 'User',
};

export function formatRoleLabel(role) {
  const key = String(role || '').trim().toUpperCase();
  return ROLE_LABELS[key] || key.replace(/_/g, ' ') || 'User';
}

export function formatExpenseStatusLabel(status) {
  const key = String(status || '').trim().toUpperCase();
  switch (key) {
    case 'PENDING_FINANCE':
      return 'Pending Finance';
    case 'PENDING_EXSEC':
      return `Pending ${ES_LABEL}`;
    case 'PENDING_CHAIRMAN':
      return 'Pending Chairman';
    case 'APPROVED':
      return 'Approved';
    case 'REJECTED':
      return 'Rejected';
    default:
      return String(status || '—').replace(/_/g, ' ');
  }
}

/** Human-readable expense workflow hint for dashboards and notifications. */
export function formatExpenseWorkflowHint(expense) {
  const status = String(expense?.status || '').toUpperCase();
  if (status === 'REJECTED') {
    return expense?.rejectionReason
      ? `Rejected: ${expense.rejectionReason}`
      : 'Rejected by reviewer';
  }
  if (status === 'PENDING_FINANCE') return 'Awaiting Finance review';
  if (status === 'PENDING_EXSEC') {
    return expense?.financeApproverName
      ? `Finance approved by ${expense.financeApproverName}; awaiting ${ES_LABEL}`
      : `Awaiting ${ES_LABEL} review`;
  }
  if (status === 'PENDING_CHAIRMAN') {
    return expense?.exsecApproverName
      ? `${ES_LABEL} approved by ${expense.exsecApproverName}; awaiting Chairman`
      : 'Awaiting Chairman approval';
  }
  if (status === 'APPROVED') {
    const approver = expense?.chairmanApproverName || expense?.exsecApproverName || expense?.financeApproverName;
    return approver ? `Approved by ${approver}` : 'Approved';
  }
  return formatExpenseStatusLabel(status);
}
