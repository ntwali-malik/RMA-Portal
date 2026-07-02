import { formatCompactRwf } from './currencyFormat';

/** Expense requests at or above this amount (Rwf) require chairman approval after E.S. */
export const CHAIRMAN_APPROVAL_THRESHOLD = 2_500_000;

export function requiresChairmanApproval(amount) {
  const n = Number(amount);
  return Number.isFinite(n) && n >= CHAIRMAN_APPROVAL_THRESHOLD;
}

export function chairmanApprovalThresholdLabel() {
  return formatCompactRwf(CHAIRMAN_APPROVAL_THRESHOLD);
}
