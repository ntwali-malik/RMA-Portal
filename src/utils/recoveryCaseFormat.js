export const RECOVERY_TYPES = [
  { value: 'CONTRIBUTION_ARREARS', label: 'Contribution arrears follow-up' },
  { value: 'PARTIAL_PAYMENT', label: 'Partial payment recovery' },
  { value: 'FULL_PAYMENT', label: 'Full payment recovery' },
  { value: 'COMPLIANCE_NOTICE', label: 'Compliance notice issued' },
  { value: 'SITE_VERIFICATION', label: 'Site verification visit' },
  { value: 'ESCALATION', label: 'Escalation to management' },
  { value: 'OTHER', label: 'Other' },
];

export const RECOVERY_STATUS = [
  { value: 'OPEN', label: 'Open' },
  { value: 'IN_PROGRESS', label: 'In progress' },
  { value: 'PARTIALLY_RECOVERED', label: 'Partially recovered' },
  { value: 'RECOVERED', label: 'Recovered' },
  { value: 'CLOSED_NO_RECOVERY', label: 'Closed — no recovery' },
  { value: 'ESCALATED', label: 'Escalated' },
];

export const RECOVERY_PRIORITY = [
  { value: 'LOW', label: 'Low' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'HIGH', label: 'High' },
];

export const PAYMENT_METHODS = [
  { value: 'BANK_TRANSFER', label: 'Bank transfer' },
  { value: 'MOBILE_MONEY', label: 'Mobile money' },
  { value: 'CASH', label: 'Cash' },
  { value: 'OFFSET', label: 'Offset / adjustment' },
  { value: 'OTHER', label: 'Other' },
];

function findOption(list, value) {
  if (!value) return null;
  const normalized = String(value).trim().toUpperCase();
  return list.find((o) => o.value === normalized || o.label.toUpperCase() === normalized) || null;
}

export function recoveryTypeLabel(value) {
  return findOption(RECOVERY_TYPES, value)?.label || String(value || '').replace(/_/g, ' ') || '—';
}

export function recoveryStatusLabel(value) {
  return findOption(RECOVERY_STATUS, value)?.label || String(value || '').replace(/_/g, ' ') || '—';
}

export function recoveryPriorityLabel(value) {
  return findOption(RECOVERY_PRIORITY, value)?.label || String(value || '').replace(/_/g, ' ') || '—';
}

export function paymentMethodLabel(value) {
  return findOption(PAYMENT_METHODS, value)?.label || String(value || '').replace(/_/g, ' ') || '—';
}

export function recoveryStatusClass(value) {
  const key = String(value || '').trim().toUpperCase();
  if (key === 'RECOVERED') return 'status-pill status-pill--success';
  if (key === 'PARTIALLY_RECOVERED' || key === 'IN_PROGRESS') return 'status-pill status-pill--warning';
  if (key === 'ESCALATED' || key === 'OPEN') return 'status-pill status-pill--danger';
  return 'status-pill';
}

export function recoveryPriorityClass(value) {
  const key = String(value || '').trim().toUpperCase();
  if (key === 'HIGH') return 'status-pill status-pill--danger';
  if (key === 'MEDIUM') return 'status-pill status-pill--warning';
  return 'status-pill';
}
