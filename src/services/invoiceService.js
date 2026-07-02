/**
 * API client for Spring {@code InvoiceController} ({@code /api/v1/invoices}).
 */
import { getStoredToken } from '../auth/authStorage';
import { ApiError, applyApiTunnelHeaders, getUserApiBaseUrl } from './userService';

const INVOICES_BASE = '/api/v1/invoices';

/**
 * @param {string} path
 * @param {RequestInit & { json?: unknown }} [options]
 */
async function invoiceRequest(path, options = {}) {
  const { json, headers: initHeaders, ...rest } = options;
  const url = `${getUserApiBaseUrl()}${INVOICES_BASE}${path}`;

  /** @type {HeadersInit} */
  const headers = { ...(initHeaders || {}) };
  const token = getStoredToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (json !== undefined && json != null) {
    headers['Content-Type'] = 'application/json';
  }
  applyApiTunnelHeaders(headers);

  const res = await fetch(url, { ...rest, headers, body: json != null ? JSON.stringify(json) : rest.body });

  if (res.status === 204) {
    return null;
  }

  const contentType = res.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  let body;
  try {
    if (isJson) {
      const text = await res.text();
      body = text ? JSON.parse(text) : null;
    } else {
      body = await res.blob();
    }
  } catch {
    body = null;
  }

  if (!res.ok) {
    const message =
      (typeof body === 'string' && body) ||
      (body && typeof body === 'object' && !(body instanceof Blob) && (body.message || body.error)) ||
      res.statusText ||
      'Request failed';
    throw new ApiError(String(message), { status: res.status, body });
  }

  return { body, response: res };
}

function parseFilename(contentDisposition) {
  if (!contentDisposition) return null;
  const match = /filename="?([^";\n]+)"?/i.exec(contentDisposition);
  return match ? match[1] : null;
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** @param {import('./invoiceService').InvoicePaymentApi} api */
export function mapInvoicePayment(api) {
  return {
    id: api.id,
    amount: Number(api.amount) || 0,
    paymentDate: api.paymentDate,
    paymentMethod: api.paymentMethod,
    referenceNumber: api.referenceNumber,
    notes: api.notes,
    status: api.status,
    recordedById: api.recordedById,
    recordedByName: api.recordedByName,
    verifiedById: api.verifiedById,
    verifiedByName: api.verifiedByName,
    verifiedAt: api.verifiedAt,
    rejectionReason: api.rejectionReason,
    createdAt: api.createdAt,
  };
}

/** @param {import('./invoiceService').InvoiceRecordApi} api */
export function mapInvoiceRecord(api) {
  const amountDue = Number(api.amountDue) || 0;
  const amountPaid = Number(api.amountPaid) || 0;
  const payments = Array.isArray(api.payments) ? api.payments.map(mapInvoicePayment) : [];
  const amountPending = payments
    .filter((p) => p.status === 'PENDING_VERIFICATION')
    .reduce((sum, p) => sum + p.amount, 0);
  const balanceDue = Number(api.balanceDue ?? amountDue - amountPaid) || 0;
  return {
    id: api.id,
    invoiceReference: api.invoiceReference,
    traderId: api.traderId,
    traderName: api.traderName,
    traderTin: api.traderTin,
    month: api.billingMonth,
    billingMonth: api.billingMonth,
    status: api.status,
    amountDue,
    amountPaid,
    amountPending,
    balanceDue,
    payableBalance: Math.max(0, balanceDue - amountPending),
    transactionCount: Number(api.transactionCount) || 0,
    dueDate: api.dueDate,
    issuedAt: api.issuedAt,
    issuedByName: api.issuedByName,
    paidAt: api.paidAt,
    notes: api.notes,
    lineItemsCount: Array.isArray(api.lineItems) ? api.lineItems.length : 0,
    grandTotalRwf: amountDue,
    totalAmount: amountDue,
    payments,
  };
}

/** @param {import('./invoiceService').TraderInvoiceApi} api */
export function mapInvoiceForPreview(api) {
  return {
    invoiceId: api.invoiceId ?? null,
    status: api.status ?? null,
    amountPaid: api.amountPaid != null ? Number(api.amountPaid) : 0,
    balanceDue: api.balanceDue != null ? Number(api.balanceDue) : null,
    traderId: api.traderId,
    traderName: api.traderName,
    traderTin: api.traderTin,
    traderPhone: api.traderPhone,
    traderEmail: api.traderEmail,
    month: api.month,
    invoiceReference: api.invoiceReference,
    generatedDate: api.generatedAt ? new Date(api.generatedAt) : new Date(),
    organizationName: api.organizationName,
    accountName: api.accountName,
    accountNumber: api.accountNumber,
    bankName: api.bankName,
    paymentTermsDays: api.paymentTermsDays,
    executiveSecretary: api.executiveSecretary,
    executiveTitle: api.executiveTitle,
    contactAddress: api.contactAddress,
    contactPhone: api.contactPhone,
    contactEmail: api.contactEmail,
    contactWebsite: api.contactWebsite,
    grandTotalRwf: api.grandTotalRwf,
    amountInWords: api.amountInWords,
    transactions: (api.lineItems || []).map((line) => ({
      id: line.transactionId,
      transactionDate: line.transactionDate,
      sellerName: line.miningCompany,
      mineralName: line.mineralName,
      quantity: line.quantityKg,
      unitPrice: line.unitPriceRwf,
      totalAmount: line.totalAmountRwf,
      status: line.status,
    })),
  };
}

/** @param {import('./invoiceService').MonthlySummaryApi} api */
function mapMonthlySummary(api) {
  return (api.traders || []).map((t) => ({
    trader: {
      id: t.traderId,
      companyName: t.companyName,
      tinNumber: t.tinNumber,
      representativeName: t.representativeName,
    },
    transactionCount: t.transactionCount,
    totalAmount: Number(t.totalAmountRwf) || 0,
    totalQuantity: Number(t.totalQuantityKg) || 0,
    mineralTypes: t.mineralTypes || [],
    hasTransactions: t.transactionCount > 0,
    invoiceId: t.invoiceId ?? null,
    invoiceReference: t.invoiceReference ?? null,
    status: t.status ?? null,
    amountDue: t.amountDue != null ? Number(t.amountDue) : null,
    amountPaid: t.amountPaid != null ? Number(t.amountPaid) : null,
    balanceDue: t.balanceDue != null ? Number(t.balanceDue) : null,
    dueDate: t.dueDate ?? null,
  }));
}

/**
 * @param {{ month?: string, status?: string }} [filters]
 */
export async function listInvoices(filters = {}) {
  const params = new URLSearchParams();
  if (filters.month) params.set('month', filters.month);
  if (filters.status) params.set('status', filters.status);
  const qs = params.toString();
  const { body } = await invoiceRequest(qs ? `?${qs}` : '');
  return Array.isArray(body) ? body.map(mapInvoiceRecord) : [];
}

/**
 * @param {string} [month]
 */
export async function getReceivablesSummary(month) {
  const qs = month ? `?month=${encodeURIComponent(month)}` : '';
  const { body } = await invoiceRequest(`/receivables-summary${qs}`);
  return {
    issuedCount: Number(body?.issuedCount) || 0,
    paidCount: Number(body?.paidCount) || 0,
    overdueCount: Number(body?.overdueCount) || 0,
    partiallyPaidCount: Number(body?.partiallyPaidCount) || 0,
    totalOutstanding: Number(body?.totalOutstanding) || 0,
    totalCollected: Number(body?.totalCollected) || 0,
    totalDue: Number(body?.totalDue) || 0,
  };
}

/**
 * @param {number|string} id
 */
export async function getInvoiceById(id) {
  const { body } = await invoiceRequest(`/${encodeURIComponent(id)}`);
  return mapInvoiceRecord(body);
}

/**
 * @param {string} month - YYYY-MM
 */
export async function getMonthlyInvoiceSummary(month) {
  const { body } = await invoiceRequest(`/summary?month=${encodeURIComponent(month)}`);
  return mapMonthlySummary(body);
}

/**
 * @param {number|string} traderId
 * @param {string} month
 */
export async function issueInvoice(traderId, month) {
  const { body } = await invoiceRequest(
    `/traders/${encodeURIComponent(traderId)}/issue?month=${encodeURIComponent(month)}`,
    { method: 'POST' }
  );
  return mapInvoiceRecord(body);
}

/**
 * @param {number|string} invoiceId
 * @param {{ amount: number|string, paymentDate?: string, paymentMethod?: string, referenceNumber?: string, notes?: string }} payload
 */
export async function recordInvoicePayment(invoiceId, payload) {
  const { body } = await invoiceRequest(`/${encodeURIComponent(invoiceId)}/payments`, {
    method: 'POST',
    json: payload,
  });
  return mapInvoiceRecord(body);
}

/**
 * @param {number|string} invoiceId
 */
export async function cancelInvoice(invoiceId) {
  const { body } = await invoiceRequest(`/${encodeURIComponent(invoiceId)}/cancel`, { method: 'POST' });
  return mapInvoiceRecord(body);
}

/**
 * @param {number|string} traderId
 * @param {string} month - YYYY-MM
 */
export async function getTraderInvoice(traderId, month) {
  const { body } = await invoiceRequest(
    `/traders/${encodeURIComponent(traderId)}?month=${encodeURIComponent(month)}`
  );
  return mapInvoiceForPreview(body);
}

/**
 * @param {number|string} traderId
 * @param {string} month
 */
export async function downloadInvoicePdf(traderId, month) {
  const { body, response } = await invoiceRequest(
    `/traders/${encodeURIComponent(traderId)}/pdf?month=${encodeURIComponent(month)}`
  );
  const filename =
    parseFilename(response.headers.get('Content-Disposition')) ||
    `RMA_Invoice_${traderId}_${month}.pdf`;
  triggerBlobDownload(body, filename);
}

/**
 * @param {number|string} traderId
 * @param {string} month
 */
export async function downloadInvoiceExcel(traderId, month) {
  const { body, response } = await invoiceRequest(
    `/traders/${encodeURIComponent(traderId)}/xlsx?month=${encodeURIComponent(month)}`
  );
  const filename =
    parseFilename(response.headers.get('Content-Disposition')) ||
    `RMA_Invoice_${traderId}_${month}.xlsx`;
  triggerBlobDownload(body, filename);
}

/** @deprecated Use getTraderInvoice — kept for compatibility */
export async function generateInvoiceData(traderId, month) {
  return getTraderInvoice(traderId, month);
}

function mapLineItemsToTransactions(items) {
  return (items || []).map((line) => ({
    id: line.transactionId,
    transactionDate: line.transactionDate,
    sellerName: line.miningCompany,
    mineralName: line.mineralName,
    quantity: line.quantityKg,
    unitPrice: line.unitPriceRwf,
    totalAmount: line.totalAmountRwf,
    status: line.status,
  }));
}

/** @param {import('./invoiceService').InvoiceRecordApi} api */
export function mapMyInvoiceDetail(api) {
  const base = mapInvoiceRecord(api);
  return {
    ...base,
    traderPhone: api.traderPhone,
    traderEmail: api.traderEmail,
    generatedDate: api.issuedAt ? new Date(api.issuedAt) : new Date(),
    grandTotalRwf: base.amountDue,
    transactions: mapLineItemsToTransactions(api.lineItems),
    organizationName: 'Rwanda Mining Association',
    accountName: 'Rwanda Mining Association',
    accountNumber: '4075200001114',
    bankName: 'Equity Bank',
    paymentTermsDays: 30,
    executiveSecretary: 'Joseph NIYONGABO',
    executiveTitle: 'E.S',
    contactAddress: 'Kicukiro, KN3, Silverback Mall, 2nd Floor',
    contactPhone: '+250 788 317 373 / +250 788 356 504',
    contactEmail: 'info@rma.org.rw',
    contactWebsite: 'www.rma.org.rw',
  };
}

/** List invoices issued to the logged-in mineral trader. */
export async function listMyInvoices() {
  const { body } = await invoiceRequest('/my');
  return Array.isArray(body) ? body.map(mapInvoiceRecord) : [];
}

/**
 * @param {number|string} invoiceId
 */
export async function getMyInvoiceById(invoiceId) {
  const { body } = await invoiceRequest(`/my/${encodeURIComponent(invoiceId)}`);
  return mapMyInvoiceDetail(body);
}

/**
 * @param {number|string} invoiceId
 * @param {{ amount: number|string, paymentDate?: string, paymentMethod?: string, referenceNumber?: string, notes?: string }} payload
 */
export async function submitTraderPayment(invoiceId, payload) {
  const { body } = await invoiceRequest(`/${encodeURIComponent(invoiceId)}/trader-payments`, {
    method: 'POST',
    json: payload,
  });
  return mapMyInvoiceDetail(body);
}

/** Trader payment declarations awaiting finance verification. */
export async function listPendingTraderPayments() {
  const { body } = await invoiceRequest('/payments/pending');
  if (!Array.isArray(body)) return [];
  return body.map((row) => ({
    paymentId: row.paymentId,
    invoiceId: row.invoiceId,
    invoiceReference: row.invoiceReference,
    traderName: row.traderName,
    billingMonth: row.billingMonth,
    amount: Number(row.amount) || 0,
    paymentDate: row.paymentDate,
    paymentMethod: row.paymentMethod,
    referenceNumber: row.referenceNumber,
    notes: row.notes,
    submittedById: row.submittedById,
    submittedByName: row.submittedByName,
    submittedAt: row.submittedAt,
  }));
}

/**
 * @param {number|string} paymentId
 */
export async function confirmTraderPayment(paymentId) {
  const { body } = await invoiceRequest(`/payments/${encodeURIComponent(paymentId)}/confirm`, {
    method: 'POST',
  });
  return mapInvoicePayment(body);
}

/**
 * @param {number|string} paymentId
 * @param {{ rejectionReason?: string }} [payload]
 */
export async function rejectTraderPayment(paymentId, payload = {}) {
  const { body } = await invoiceRequest(`/payments/${encodeURIComponent(paymentId)}/reject`, {
    method: 'POST',
    json: payload,
  });
  return mapInvoicePayment(body);
}

export function buildInvoiceExportBasename(invoiceData) {
  const trader = String(invoiceData?.traderName || 'invoice').replace(/[^\w\s-]/g, '').replace(/\s+/g, '_');
  return `RMA_Invoice_${trader}_${invoiceData?.month || 'month'}`;
}
