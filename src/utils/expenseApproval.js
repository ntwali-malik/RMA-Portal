/** Expense requests at or above this amount (RWF) require chairman approval after E.S. */
export const CHAIRMAN_APPROVAL_THRESHOLD = 2_500_000;

export function requiresChairmanApproval(amount) {
  const n = Number(amount);
  return Number.isFinite(n) && n >= CHAIRMAN_APPROVAL_THRESHOLD;
}

export function chairmanApprovalThresholdLabel() {
  return formatRwfThreshold(CHAIRMAN_APPROVAL_THRESHOLD);
}

function formatRwfThreshold(value) {
  return new Intl.NumberFormat('en-RW', {
    style: 'currency',
    currency: 'RWF',
    maximumFractionDigits: 0,
  }).format(value);
}
