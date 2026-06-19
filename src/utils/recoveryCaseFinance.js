import { isBillableSale } from './mineralSaleType';

/** @param {Record<string, unknown>} tx @param {string} periodYm - YYYY-MM */
export function txMatchesPeriod(tx, periodYm) {
  if (!periodYm) return true;
  const date = String(tx.transactionDate || tx.batchDate || tx.createdAt || '').slice(0, 7);
  return date === periodYm;
}

/** Sum billable (standard) contribution totals for a mineral trader in a period. */
export function contributionTotalForTrader(transactions, traderId, periodYm) {
  if (!traderId) return 0;
  return (Array.isArray(transactions) ? transactions : [])
    .filter((tx) => {
      const buyerId = tx.buyerId ?? tx.buyer_id;
      if (String(buyerId) !== String(traderId)) return false;
      if (!isBillableSale(tx)) return false;
      return txMatchesPeriod(tx, periodYm);
    })
    .reduce((sum, tx) => sum + (Number(tx.totalAmount) || 0), 0);
}

/** Amount already logged on other recovery cases for the same trader and period. */
export function priorRecoveredForTrader(recoveryCases, traderId, periodYm, excludeCaseId = null) {
  if (!traderId) return 0;
  return (Array.isArray(recoveryCases) ? recoveryCases : [])
    .filter((row) => {
      if (String(row.memberId) !== String(traderId)) return false;
      if (periodYm && row.periodUnderReview && row.periodUnderReview !== periodYm) return false;
      if (excludeCaseId != null && String(row.id) === String(excludeCaseId)) return false;
      return true;
    })
    .reduce((sum, row) => sum + (Number(row.amountRecovered) || 0), 0);
}

/**
 * @param {{
 *   transactions?: Array<Record<string, unknown>>;
 *   recoveryCases?: Array<Record<string, unknown>>;
 *   traderId?: string | number | null;
 *   periodYm?: string;
 *   excludeCaseId?: string | number | null;
 * }} params
 */
export function computeTraderFinancialSnapshot({
  transactions = [],
  recoveryCases = [],
  traderId,
  periodYm,
  excludeCaseId = null,
}) {
  const expected = contributionTotalForTrader(transactions, traderId, periodYm);
  const recovered = priorRecoveredForTrader(recoveryCases, traderId, periodYm, excludeCaseId);
  const outstanding = Math.max(0, expected - recovered);
  return {
    expectedAmount: Math.round(expected),
    amountRecovered: Math.round(recovered),
    outstandingBalance: Math.round(outstanding),
  };
}
