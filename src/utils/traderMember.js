import { memberHasRole } from './memberRoles';

/** @param {string | null | undefined} email */
export function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

/**
 * Match portal login email to a registered MINERAL_TRADER member record.
 * @param {Array<{ id?: number | string, email?: string }> | null | undefined} members
 * @param {string | null | undefined} userEmail
 */
export function findMineralTraderMemberByEmail(members, userEmail) {
  const email = normalizeEmail(userEmail);
  if (!email || !Array.isArray(members)) return null;
  return (
    members.find(
      (m) => memberHasRole(m, 'MINERAL_TRADER') && normalizeEmail(m.email) === email
    ) || null
  );
}

/** @param {{ id?: number | string } | null | undefined} member */
export function getTraderMemberId(member) {
  const id = Number(member?.id);
  return Number.isFinite(id) ? id : null;
}

/**
 * @param {Record<string, unknown> | null | undefined} tx
 * @param {number | string | null | undefined} traderMemberId
 */
export function transactionInvolvesTraderMemberById(tx, traderMemberId) {
  if (!tx || traderMemberId == null || traderMemberId === '') return false;
  const tid = String(traderMemberId);
  const buyerId = tx.buyerId ?? tx.buyer_id;
  const sellerId = tx.sellerId ?? tx.seller_id;
  if (buyerId != null && buyerId !== '' && String(buyerId) === tid) return true;
  if (sellerId != null && sellerId !== '' && String(sellerId) === tid) return true;
  return false;
}

/**
 * @param {Record<string, unknown> | null | undefined} tx
 * @param {{ id?: number | string, companyName?: string } | null | undefined} traderMember
 */
export function transactionInvolvesTraderMember(tx, traderMember) {
  if (!tx || !traderMember) return false;
  const id = getTraderMemberId(traderMember);
  if (id != null && transactionInvolvesTraderMemberById(tx, id)) return true;

  const company = String(traderMember.companyName || '').trim().toLowerCase();
  if (!company) return false;
  const buyer = String(tx.buyerName || '').trim().toLowerCase();
  const seller = String(tx.sellerName || '').trim().toLowerCase();
  return buyer === company || seller === company;
}

/**
 * @param {unknown[] | null | undefined} transactions
 * @param {{ id?: number | string, companyName?: string } | null | undefined} traderMember
 */
export function filterTransactionsForTrader(transactions, traderMember) {
  if (!traderMember || !Array.isArray(transactions)) return [];
  return transactions.filter((tx) => transactionInvolvesTraderMember(tx, traderMember));
}
