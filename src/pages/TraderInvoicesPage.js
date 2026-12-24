import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { clearStoredToken } from '../auth/authStorage';
import InvoiceGenerator, { buildInvoicePdfFilename, useInvoicePrint } from '../components/InvoiceGenerator';
import { ApiError } from '../services/userService';
import {
  getMyInvoiceById,
  listMyInvoices,
  submitTraderPayment,
} from '../services/invoiceService';
import { formatRwf } from '../utils/currencyFormat';
import { todayIso } from '../utils/fieldRules';
import './membersPage.css';
import './invoicePage.css';
import './traderInvoicesPage.css';

const emptyPaymentForm = {
  amount: '',
  paymentDate: new Date().toISOString().slice(0, 10),
  paymentMethod: 'BANK_TRANSFER',
  referenceNumber: '',
  notes: '',
};

function normalizeError(error) {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Session expired. Please sign in.';
    if (error.status === 403) return 'Access denied. Contact your admin.';
    return typeof error.body === 'string' && error.body ? error.body : error.message || 'Request failed';
  }
  return 'Something went wrong. Try again.';
}

function formatMonthDisplay(monthStr) {
  if (!monthStr) return '—';
  const [year, month] = monthStr.split('-');
  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  return `${monthNames[parseInt(month, 10) - 1] || month} ${year}`;
}

function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 10);
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: '2-digit' });
}

function statusMeta(status) {
  switch (String(status || '').toUpperCase()) {
    case 'ISSUED':
      return { label: 'Issued', tone: 'issued' };
    case 'PARTIALLY_PAID':
      return { label: 'Partially paid', tone: 'partial' };
    case 'PAID':
      return { label: 'Paid', tone: 'paid' };
    case 'OVERDUE':
      return { label: 'Overdue', tone: 'overdue' };
    default:
      return { label: status || '—', tone: 'draft' };
  }
}

export default function TraderInvoicesPage({ embedded = false }) {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [invoices, setInvoices] = useState([]);
  const [previewInvoice, setPreviewInvoice] = useState(null);
  const [viewMode, setViewMode] = useState('list');
  const [paymentTarget, setPaymentTarget] = useState(null);
  const [paymentForm, setPaymentForm] = useState(emptyPaymentForm);
  const [savingPayment, setSavingPayment] = useState(false);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [printingPdf, setPrintingPdf] = useState(false);
  const { downloadInvoicePdf, printInvoicePdf } = useInvoicePrint();

  const fetchInvoices = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const rows = await listMyInvoices();
      setInvoices(rows);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        clearStoredToken();
        navigate('/login', { replace: true });
        return;
      }
      setError(normalizeError(e));
      setInvoices([]);
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  useEffect(() => {
    fetchInvoices();
  }, [fetchInvoices]);

  const outstandingTotal = useMemo(
    () => invoices.reduce((sum, inv) => sum + (Number(inv.balanceDue) || 0), 0),
    [invoices]
  );

  const unpaidCount = useMemo(
    () => invoices.filter((inv) => inv.status !== 'PAID').length,
    [invoices]
  );

  async function openInvoiceView(invoiceId) {
    setLoadingPreview(true);
    setError('');
    try {
      const data = await getMyInvoiceById(invoiceId);
      setPreviewInvoice(data);
      setViewMode('preview');
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        clearStoredToken();
        navigate('/login', { replace: true });
        return;
      }
      setError(normalizeError(e));
    } finally {
      setLoadingPreview(false);
    }
  }

  function openPaymentModal(invoice) {
    const payable = Number(invoice.payableBalance ?? invoice.balanceDue) || 0;
    setPaymentTarget(invoice);
    setPaymentForm({
      ...emptyPaymentForm,
      amount: payable > 0 ? String(payable) : '',
    });
  }

  async function handleSubmitPayment(e) {
    e.preventDefault();
    if (!paymentTarget?.id) return;
    const amount = Number(paymentForm.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Enter a valid payment amount.');
      return;
    }
    setSavingPayment(true);
    setError('');
    setInfo('');
    try {
      const updated = await submitTraderPayment(paymentTarget.id, {
        amount,
        paymentDate: paymentForm.paymentDate || undefined,
        paymentMethod: paymentForm.paymentMethod || undefined,
        referenceNumber: paymentForm.referenceNumber || undefined,
        notes: paymentForm.notes || undefined,
      });
      setPaymentTarget(null);
      setPaymentForm(emptyPaymentForm);
      setInfo(
        `Payment declaration of ${formatRwf(amount)} submitted. Finance will verify your bank transfer before updating the invoice.`
      );
      await fetchInvoices();
      if (viewMode === 'preview' && previewInvoice?.id === updated.id) {
        setPreviewInvoice(updated);
      }
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setSavingPayment(false);
    }
  }

  async function handleDownloadPdf() {
    if (!previewInvoice) return;
    setExportingPdf(true);
    setError('');
    try {
      const filename = buildInvoicePdfFilename(previewInvoice);
      await downloadInvoicePdf(previewInvoice, filename);
    } catch (err) {
      setError(err?.message || 'Could not generate PDF.');
    } finally {
      setExportingPdf(false);
    }
  }

  async function handlePrintInvoice() {
    if (!previewInvoice) return;
    setPrintingPdf(true);
    setError('');
    try {
      await printInvoicePdf(previewInvoice);
    } catch (err) {
      setError(err?.message || 'Could not open print preview.');
    } finally {
      setPrintingPdf(false);
    }
  }

  if (viewMode === 'preview' && previewInvoice) {
    const previewMeta = statusMeta(previewInvoice.status);
    const canPay = previewInvoice.status !== 'PAID' && (Number(previewInvoice.payableBalance ?? previewInvoice.balanceDue) || 0) > 0;
    return (
      <main className={`members-page invoice-page invoice-page--preview trader-invoices-page${embedded ? ' members-embedded' : ''}`}>
        <div className="members-shell invoice-preview-shell">
          <header className="invoice-preview-toolbar">
            <div className="invoice-preview-toolbar-left">
              <button type="button" className="btn-secondary invoice-back-btn" onClick={() => setViewMode('list')}>
                ← Back to my invoices
              </button>
              <div className="invoice-preview-meta">
                <h2>{previewInvoice.invoiceReference || 'Invoice'}</h2>
                <p>
                  {formatMonthDisplay(previewInvoice.month)}
                  {previewInvoice.balanceDue != null ? ` · Balance ${formatRwf(previewInvoice.balanceDue)}` : ''}
                </p>
              </div>
            </div>
            <div className="invoice-preview-toolbar-right">
              <span className={`invoice-status-badge invoice-status-badge--${previewMeta.tone}`}>
                {previewMeta.label}
              </span>
              {canPay ? (
                <button type="button" className="btn-primary" onClick={() => openPaymentModal(previewInvoice)}>
                  Notify finance of payment
                </button>
              ) : null}
              <button type="button" className="btn-secondary" onClick={handlePrintInvoice} disabled={printingPdf || exportingPdf}>
                {printingPdf ? 'Preparing…' : 'Print'}
              </button>
              <button type="button" className="btn-secondary" onClick={handleDownloadPdf} disabled={exportingPdf || printingPdf}>
                {exportingPdf ? 'Generating…' : 'Download PDF'}
              </button>
            </div>
          </header>

          {error ? <p className="members-error" role="alert">{error}</p> : null}

          <div className="invoice-preview-stage">
            <div className="invoice-preview-container">
              <InvoiceGenerator {...previewInvoice} />
            </div>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className={`members-page trader-invoices-page${embedded ? ' members-embedded' : ''}`}>
      <div className="members-shell">
        <header className="members-header">
          <div className="invoice-header-summary">
            <h2>My Invoices</h2>
            <p>View invoices issued to your company and submit bank payments</p>
          </div>
        </header>

        {error && <p className="members-error" role="alert">{error}</p>}
        {info && <p className="invoice-info" role="status">{info}</p>}

        <section className="trader-invoice-stats">
          <div className="trader-invoice-stat">
            <span className="trader-invoice-stat-label">Issued invoices</span>
            <span className="trader-invoice-stat-value">{invoices.length}</span>
          </div>
          <div className="trader-invoice-stat">
            <span className="trader-invoice-stat-label">Awaiting payment</span>
            <span className="trader-invoice-stat-value">{unpaidCount}</span>
          </div>
          <div className="trader-invoice-stat">
            <span className="trader-invoice-stat-label">Total outstanding</span>
            <span className="trader-invoice-stat-value trader-invoice-stat-value--warn">{formatRwf(outstandingTotal)}</span>
          </div>
        </section>

        <section className="members-table-card">
          {loading ? (
            <p className="members-loading">Loading your invoices…</p>
          ) : (
            <div className="members-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Reference</th>
                    <th>Period</th>
                    <th>Status</th>
                    <th>Amount due</th>
                    <th>Paid</th>
                    <th>Balance</th>
                    <th>Due date</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="members-empty">
                        No invoices have been issued to your company yet.
                      </td>
                    </tr>
                  ) : (
                    invoices.map((invoice) => {
                      const meta = statusMeta(invoice.status);
                      const canPay = invoice.status !== 'PAID' && (Number(invoice.payableBalance ?? invoice.balanceDue) || 0) > 0;
                      const hasPending = (Number(invoice.amountPending) || 0) > 0;
                      return (
                        <tr key={invoice.id}>
                          <td data-label="Reference">{invoice.invoiceReference || '—'}</td>
                          <td data-label="Period">{formatMonthDisplay(invoice.billingMonth || invoice.month)}</td>
                          <td data-label="Status">
                            <span className={`invoice-status-badge invoice-status-badge--${meta.tone}`}>
                              {meta.label}
                            </span>
                            {hasPending ? (
                              <span className="invoice-status-badge invoice-status-badge--partial trader-pending-badge">
                                Pending verification
                              </span>
                            ) : null}
                          </td>
                          <td data-label="Amount due" className="text-right">{formatRwf(invoice.amountDue)}</td>
                          <td data-label="Paid" className="text-right">{formatRwf(invoice.amountPaid)}</td>
                          <td data-label="Balance" className="text-right">
                            <strong className="amount-value">{formatRwf(invoice.balanceDue)}</strong>
                          </td>
                          <td data-label="Due date">{formatDate(invoice.dueDate)}</td>
                          <td data-label="Actions" className="actions-cell">
                            <div className="trader-invoice-actions">
                              <button
                                type="button"
                                className="btn-secondary btn-sm"
                                onClick={() => openInvoiceView(invoice.id)}
                                disabled={loadingPreview}
                              >
                                View
                              </button>
                              {canPay ? (
                                <button
                                  type="button"
                                  className="btn-primary btn-sm"
                                  onClick={() => openPaymentModal(invoice)}
                                >
                                  Declare payment
                                </button>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {paymentTarget ? (
        <div className="invoice-modal-overlay" role="presentation" onClick={() => !savingPayment && setPaymentTarget(null)}>
          <div
            className="invoice-modal trader-payment-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="trader-payment-title"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="invoice-modal-head">
              <h3 id="trader-payment-title">Notify finance of payment</h3>
              <p>
                {paymentTarget.invoiceReference || 'Invoice'}
                {' · '}
                Balance {formatRwf(paymentTarget.balanceDue)}
                {(Number(paymentTarget.amountPending) || 0) > 0
                  ? ` · Pending verification ${formatRwf(paymentTarget.amountPending)}`
                  : ''}
              </p>
              <p className="trader-payment-hint">
                Tell finance how much you paid. They will check the bank account and confirm or reject your declaration. The invoice balance updates only after finance confirms.
              </p>
            </header>
            <form className="invoice-modal-form" onSubmit={handleSubmitPayment}>
              <label>
                Amount you paid (Rwf)
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  max={Number(paymentTarget.payableBalance ?? paymentTarget.balanceDue) || undefined}
                  value={paymentForm.amount}
                  onChange={(e) => setPaymentForm((f) => ({ ...f, amount: e.target.value }))}
                  required
                />
              </label>
              <label>
                Payment date
                <input
                  type="date"
                  max={todayIso()}
                  value={paymentForm.paymentDate}
                  onChange={(e) => setPaymentForm((f) => ({ ...f, paymentDate: e.target.value }))}
                />
              </label>
              <label>
                Method
                <select
                  value={paymentForm.paymentMethod}
                  onChange={(e) => setPaymentForm((f) => ({ ...f, paymentMethod: e.target.value }))}
                >
                  <option value="BANK_TRANSFER">Bank transfer</option>
                  <option value="CASH">Cash</option>
                  <option value="MOBILE_MONEY">Mobile money</option>
                  <option value="CHEQUE">Cheque</option>
                </select>
              </label>
              <label>
                Bank / receipt reference (optional)
                <input
                  type="text"
                  value={paymentForm.referenceNumber}
                  onChange={(e) => setPaymentForm((f) => ({ ...f, referenceNumber: e.target.value }))}
                  placeholder="Transaction reference, if available"
                />
              </label>
              <label>
                Notes (optional)
                <textarea
                  rows={3}
                  value={paymentForm.notes}
                  onChange={(e) => setPaymentForm((f) => ({ ...f, notes: e.target.value }))}
                />
              </label>
              <div className="invoice-modal-actions">
                <button type="button" className="btn-secondary" onClick={() => setPaymentTarget(null)} disabled={savingPayment}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={savingPayment}>
                  {savingPayment ? 'Submitting…' : 'Submit declaration'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </main>
  );
}
