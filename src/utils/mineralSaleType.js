/** Standard mining-company → trader contribution (included on RMA monthly invoices). */
export const SALE_TYPE_PRIMARY = 'PRIMARY';

/** Trader → trader local contribution (recorded for traceability, excluded from RMA invoices). */
export const SALE_TYPE_LOCAL = 'LOCAL';

export function normalizeSaleType(tx) {
  const raw = tx?.saleType ?? tx?.sale_type ?? tx?.transactionType ?? SALE_TYPE_PRIMARY;
  const value = String(raw || SALE_TYPE_PRIMARY).toUpperCase();
  return value === SALE_TYPE_LOCAL ? SALE_TYPE_LOCAL : SALE_TYPE_PRIMARY;
}

export function isBillableSale(tx) {
  return normalizeSaleType(tx) === SALE_TYPE_PRIMARY;
}

/** Standard contributions capture RMA pricing; local contributions are weight-only (charged on primary contribution). */
export function showsPricing(txOrSaleType) {
  const type =
    typeof txOrSaleType === 'string'
      ? txOrSaleType
      : normalizeSaleType(txOrSaleType);
  return type !== SALE_TYPE_LOCAL;
}

export function saleTypeLabel(saleType) {
  return normalizeSaleType({ saleType }) === SALE_TYPE_LOCAL ? 'Local contribution' : 'Standard';
}

export function saleTypeShortLabel(saleType) {
  return normalizeSaleType({ saleType }) === SALE_TYPE_LOCAL ? 'Local' : 'Standard';
}
