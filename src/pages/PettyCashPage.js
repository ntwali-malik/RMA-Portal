import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError } from '../services/userService';
import {
  deletePettyCashLedgerEntry,
  disburseFromRequest,
  fundPettyCash,
  getPettyCashWallet,
  listAwaitingDisbursement,
  listPettyCashLedger,
  recordPettyCashSpending,
  updatePettyCashLedgerEntry,
} from '../services/pettyCashService';
import { formatExpenseAmount, formatRwf } from '../utils/currencyFormat';
import { ES_LABEL } from '../utils/roleLabels';
import {
  Alert,
  Badge,
  ConfirmDialog,
  EmptyState,
  Field,
  Icon,
  IconButton,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  MoneyInput,
  SectionLabel,
  SkeletonRows,
  Spinner,
  SummaryRow,
  btn,
  cx,
  inputBase,
  inputMd,
  textareaMd,
} from '../components/ui/tw';

/* Styled with Tailwind — shared pieces live in components/ui/tw.js. */

/* ---------- helpers (unchanged behaviour) ---------- */

function rwf(value) {
  return formatRwf(value, { maximumFractionDigits: 0 });
}

/** Today as yyyy-mm-dd in the user's local time zone (toISOString would use UTC). */
function todayIso() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function formatDateShort(input) {
  if (!input) return '—';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return String(input).slice(0, 10);
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function formatDateTime(input) {
  if (!input) return '—';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function categoryLabel(category) {
  return String(category || '').replace(/_/g, ' ') || '—';
}

function ledgerEntryKind(entry) {
  const isFunding = entry?.entryType === 'FUNDING';
  const hasItems = Array.isArray(entry?.items) && entry.items.length > 0;
  const isDirectSpending = !isFunding && !entry?.expenseId && (hasItems || entry?.spendingDate);
  if (isFunding) return { key: 'in', label: 'Top-up' };
  if (isDirectSpending) return { key: 'out', label: 'Spending' };
  return { key: 'out', label: 'Payment' };
}

function isLedgerFunding(entry) {
  return entry?.entryType === 'FUNDING';
}

function isLedgerExpensePayment(entry) {
  return entry?.entryType === 'DISBURSEMENT' && entry?.expenseId;
}

function emptySpendingLine() {
  return { label: '', amount: '' };
}

function newSpendingForm() {
  return {
    spendingDate: todayIso(),
    description: '',
    notes: '',
    paidTo: '',
    momoCode: '',
    mtnCharges: '',
    items: [emptySpendingLine()],
  };
}

function spendingFormFromLedgerEntry(entry) {
  const items = Array.isArray(entry?.items) && entry.items.length > 0
    ? entry.items.map((line) => ({
        label: line.label || '',
        amount: line.amount != null ? String(line.amount) : '',
      }))
    : [emptySpendingLine()];
  const spendingDate = entry?.spendingDate
    ? String(entry.spendingDate).slice(0, 10)
    : entry?.createdAt
      ? new Date(entry.createdAt).toISOString().slice(0, 10)
      : todayIso();
  const mtn = entryMtnCharges(entry);
  return {
    spendingDate,
    description: '',
    notes: entry?.description || '',
    paidTo: entry?.paidTo || '',
    momoCode: entry?.momoCode || '',
    mtnCharges: mtn > 0 ? String(mtn) : '',
    items,
  };
}

function parseMtnCharges(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function entryMtnCharges(entry) {
  const n = Number(entry?.mtnCharges);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function ledgerSummary(entry) {
  const kind = ledgerEntryKind(entry);
  const mtn = entryMtnCharges(entry);
  const mtnNote = mtn > 0 ? ` · MTN ${rwf(mtn)}` : '';
  const payeeNote = entry?.paidTo ? ` · Paid to ${entry.paidTo}` : '';
  const momoNote = entry?.momoCode ? ` · MoMo ${entry.momoCode}` : '';
  if (kind.label === 'Top-up') {
    return (entry.description || 'Daily expenses top-up') + mtnNote;
  }
  if (kind.label === 'Payment') {
    const staff = entry.expenseStaffName ? ` · ${entry.expenseStaffName}` : '';
    return `Request #${entry.expenseId || '—'}${staff}${payeeNote}${momoNote}${mtnNote}`;
  }
  const items = Array.isArray(entry.items) ? entry.items : [];
  if (items.length === 1) {
    return (items[0].label || entry.description || 'Direct spending') + payeeNote + momoNote + mtnNote;
  }
  if (items.length > 1) {
    return `${items.length} items${entry.description ? ` · ${entry.description}` : ''}${payeeNote}${momoNote}${mtnNote}`;
  }
  return (entry.description || 'Direct spending') + payeeNote + momoNote + mtnNote;
}

function queueSummary(row) {
  const parts = [];
  if (row.description?.trim()) parts.push(row.description.trim());
  else if (row.itemCount > 0) parts.push(`${row.itemCount} line item${row.itemCount === 1 ? '' : 's'}`);
  return parts.join(' · ') || 'Approved expense request';
}

function normalizeError(error) {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Your session expired. Please sign in again.';
    if (error.status === 403) return 'You are not allowed to manage daily expenses.';
    if (error.status === 404) return 'Daily expenses service is unavailable. Restart the backend and try again.';
    const body = error.body;
    if (body && typeof body === 'object') {
      if (Array.isArray(body.errors) && body.errors.length > 0) {
        return body.errors.map((e) => e.defaultMessage || e.message || String(e)).join(' ');
      }
      if (body.message) return String(body.message);
    }
    return (typeof body === 'string' && body) || error.message || 'Request failed';
  }
  return 'Unexpected error. Please try again.';
}

function isInsufficientFundsError(error) {
  return normalizeError(error).toLowerCase().includes('insufficient petty cash');
}

function buildSpendingPayload(form) {
  const items = form.items
    .map((line) => ({
      label: String(line.label || '').trim(),
      amount: Number(line.amount),
    }))
    .filter((line) => line.label && Number.isFinite(line.amount) && line.amount > 0);
  const mtnCharges = parseMtnCharges(form.mtnCharges);
  const paidTo = String(form.paidTo || '').trim();
  const momoCode = String(form.momoCode || '').trim();

  return {
    spendingDate: form.spendingDate,
    description: form.description.trim() || null,
    notes: form.notes.trim() || null,
    paidTo: paidTo || null,
    momoCode: momoCode || null,
    mtnCharges: mtnCharges > 0 ? mtnCharges : null,
    items,
  };
}

const QUICK_TOP_UPS = [20000, 50000, 100000, 200000];

const LEDGER_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'Top-up', label: 'Top-ups' },
  { value: 'Spending', label: 'Spending' },
  { value: 'Payment', label: 'Payments' },
];

/* ---------- small presentational pieces ---------- */

function KindBadge({ entry }) {
  const kind = ledgerEntryKind(entry);
  if (kind.key === 'in') return <Badge tone="success" icon="arrowDown">{kind.label}</Badge>;
  if (kind.label === 'Spending') return <Badge tone="warning" icon="cart">{kind.label}</Badge>;
  return <Badge tone="danger" icon="arrowUp">{kind.label}</Badge>;
}

function SignedAmount({ entry, className = '' }) {
  const isFunding = entry.entryType === 'FUNDING';
  return (
    <span className={cx('font-semibold tabular-nums', isFunding ? 'text-success' : 'text-danger', className)}>
      {isFunding ? '+' : '−'}
      {rwf(entry.amount)}
    </span>
  );
}

function DetailGrid({ children }) {
  return <dl className="m-0 grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">{children}</dl>;
}

function DetailItem({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{label}</dt>
      <dd className="m-0 mt-1 break-words text-sm font-medium text-ink-heading">{children}</dd>
    </div>
  );
}

/** Read-only line items table with footer rows: [{ label, value, strong }]. */
function ItemsTable({ items, footer }) {
  return (
    <div className="overflow-hidden rounded-rma border border-border">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-border bg-canvas">
            <th className="w-10 px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-ink-muted">#</th>
            <th className="px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-ink-muted">Item</th>
            <th className="px-4 py-2.5 text-right text-xs font-semibold uppercase tracking-wide text-ink-muted">Amount</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, index) => (
            <tr key={`item-${index}`} className="border-b border-border">
              <td className="px-4 py-2.5 text-ink-faint">{index + 1}</td>
              <td className="whitespace-normal px-4 py-2.5 text-ink-heading">{item.label}</td>
              <td className="px-4 py-2.5 text-right tabular-nums">{rwf(item.amount)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          {footer.map((row) => (
            <tr key={row.label} className={row.strong ? 'bg-canvas' : ''}>
              <td colSpan={2} className={cx('px-4 py-2 text-right', row.strong ? 'font-semibold text-ink-heading' : 'text-ink-muted')}>
                {row.label}
              </td>
              <td className={cx('px-4 py-2 text-right tabular-nums', row.strong ? 'font-bold text-ink-heading' : 'text-ink')}>
                {row.value}
              </td>
            </tr>
          ))}
        </tfoot>
      </table>
    </div>
  );
}

/** Balance → payment → balance-after summary box used in payment / spending dialogs. */
function BalanceImpact({ balance, deduction, rows = [] }) {
  const after = balance - deduction;
  return (
    <div className="rounded-rma border border-border bg-canvas px-4 py-2">
      {rows.map((r) => (
        <SummaryRow key={r.label} label={r.label} value={r.value} />
      ))}
      <SummaryRow label="Total deducted" value={rwf(deduction)} strong />
      <div className="my-1 border-t border-dashed border-border-strong" />
      <SummaryRow label="Current balance" value={rwf(balance)} />
      <SummaryRow label="Balance after" value={rwf(after)} strong tone={after < 0 ? 'danger' : 'success'} />
    </div>
  );
}

/** Shared body for the two "insufficient balance" dialogs. */
function ShortfallDialog({ open, title, subtitle, rows, onClose, onTopUp, busy }) {
  return (
    <Modal open={open} onClose={() => !busy && onClose()} labelledBy="pc-shortfall-title" size="max-w-md" role="alertdialog">
      <ModalHeader id="pc-shortfall-title" icon="alert" tone="warning" title={title} subtitle={subtitle} onClose={onClose} />
      <ModalBody>
        <div className="rounded-rma border border-warning-border bg-warning-bg px-4 py-2">
          {rows.map((r) => (
            <SummaryRow key={r.label} label={r.label} value={r.value} strong={r.strong} tone={r.tone} />
          ))}
        </div>
      </ModalBody>
      <ModalFooter>
        <button type="button" className={btn('secondary')} onClick={onClose} disabled={busy}>Close</button>
        <button type="button" className={btn('primary')} onClick={onTopUp} disabled={busy}>
          <Icon name="plus" /> Top up balance
        </button>
      </ModalFooter>
    </Modal>
  );
}

/** Paid to / MoMo code / MTN charges / notes — shared by the pay and edit-payment dialogs. */
function PaymentFields({ paidTo, momoCode, mtnCharges, notes, onChange, paidToPlaceholder }) {
  return (
    <>
      <Field label="Paid to" required>
        <input
          type="text"
          value={paidTo}
          onChange={(e) => onChange('paidTo', e.target.value)}
          placeholder={paidToPlaceholder}
          maxLength={200}
          required
          className={inputMd}
        />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="MTN MoMo code">
          <input
            type="text"
            value={momoCode}
            onChange={(e) => onChange('momoCode', e.target.value)}
            placeholder="Merchant or payment code"
            maxLength={64}
            className={inputMd}
          />
        </Field>
        <Field label="MTN transaction charges">
          <MoneyInput min="0" step="1" value={mtnCharges} onChange={(e) => onChange('mtnCharges', e.target.value)} />
        </Field>
      </div>
      <Field label="Notes (optional)">
        <textarea
          rows={3}
          value={notes}
          onChange={(e) => onChange('notes', e.target.value)}
          placeholder="Any extra payment details"
          className={textareaMd}
        />
      </Field>
    </>
  );
}

/* ---------- page ---------- */

export default function PettyCashPage({ embedded = false }) {
  const [activeTab, setActiveTab] = useState('queue');
  const [wallet, setWallet] = useState(null);
  const [queue, setQueue] = useState([]);
  const [ledger, setLedger] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dialogError, setDialogError] = useState('');
  const [saving, setSaving] = useState(false);
  const [fundOpen, setFundOpen] = useState(false);
  const [fundAmount, setFundAmount] = useState('');
  const [fundNotes, setFundNotes] = useState('');
  const [disburseTarget, setDisburseTarget] = useState(null);
  const [disburseNotes, setDisburseNotes] = useState('');
  const [disbursePaidTo, setDisbursePaidTo] = useState('');
  const [disburseMomoCode, setDisburseMomoCode] = useState('');
  const [disburseMtnCharges, setDisburseMtnCharges] = useState('');
  const [insufficientFundsTarget, setInsufficientFundsTarget] = useState(null);
  const [spendingOpen, setSpendingOpen] = useState(false);
  const [spendingForm, setSpendingForm] = useState(newSpendingForm);
  const [spendingShortfall, setSpendingShortfall] = useState(null);
  const [ledgerDetail, setLedgerDetail] = useState(null);
  const [queueDetail, setQueueDetail] = useState(null);
  const [spendingError, setSpendingError] = useState('');
  const [editingLedgerEntry, setEditingLedgerEntry] = useState(null);
  const [ledgerPaymentEdit, setLedgerPaymentEdit] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [ledgerFilter, setLedgerFilter] = useState('all');
  const ledgerPanelRef = useRef(null);

  const fetchPageData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [walletData, queueData, ledgerData] = await Promise.all([
        getPettyCashWallet(),
        listAwaitingDisbursement(),
        listPettyCashLedger(),
      ]);
      setWallet(walletData);
      setQueue(Array.isArray(queueData) ? queueData : []);
      setLedger(Array.isArray(ledgerData) ? ledgerData : []);
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPageData();
  }, [fetchPageData]);

  const queueTotal = useMemo(
    () => queue.reduce((sum, row) => sum + (Number(row.amount) || 0), 0),
    [queue]
  );

  const filteredLedger = useMemo(
    () => (ledgerFilter === 'all' ? ledger : ledger.filter((e) => ledgerEntryKind(e).label === ledgerFilter)),
    [ledger, ledgerFilter]
  );

  const balance = Number(wallet?.balance) || 0;

  function closeFund() {
    if (saving) return;
    setFundOpen(false);
    setEditingLedgerEntry(null);
    setDialogError('');
  }

  async function onFundSubmit(e) {
    e.preventDefault();
    const amount = Number(fundAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setDialogError('Enter a valid top-up amount.');
      return;
    }
    setSaving(true);
    setDialogError('');
    try {
      if (editingLedgerEntry) {
        await updatePettyCashLedgerEntry(editingLedgerEntry.id, {
          amount,
          notes: fundNotes.trim() || null,
        });
        setEditingLedgerEntry(null);
      } else {
        await fundPettyCash({
          amount,
          notes: fundNotes.trim() || null,
        });
      }
      setFundOpen(false);
      setFundAmount('');
      setFundNotes('');
      await fetchPageData();
    } catch (err) {
      setDialogError(normalizeError(err));
    } finally {
      setSaving(false);
    }
  }

  function resetDisburseFields() {
    setDisburseNotes('');
    setDisbursePaidTo('');
    setDisburseMomoCode('');
    setDisburseMtnCharges('');
  }

  async function onDisburseConfirm() {
    if (!disburseTarget) return;
    const target = disburseTarget;
    const mtnCharges = parseMtnCharges(disburseMtnCharges);
    const paymentAmount = Number(target.amount) || 0;
    const totalDeduction = paymentAmount + mtnCharges;
    if (balance < totalDeduction) {
      setDisburseTarget(null);
      resetDisburseFields();
      setInsufficientFundsTarget({ ...target, mtnCharges, totalDeduction });
      return;
    }
    const paidTo = disbursePaidTo.trim();
    if (!paidTo) {
      setDialogError('Enter who received the payment (e.g. supermarket, supplier, or staff name).');
      return;
    }
    setSaving(true);
    setDialogError('');
    try {
      await disburseFromRequest(target.id, {
        notes: disburseNotes.trim() || null,
        paidTo,
        momoCode: disburseMomoCode.trim() || null,
        mtnCharges: mtnCharges > 0 ? mtnCharges : null,
      });
      setDisburseTarget(null);
      resetDisburseFields();
      await fetchPageData();
    } catch (err) {
      if (isInsufficientFundsError(err)) {
        setDisburseTarget(null);
        resetDisburseFields();
        setInsufficientFundsTarget({ ...target, mtnCharges, totalDeduction });
      } else {
        setDialogError(normalizeError(err));
      }
    } finally {
      setSaving(false);
    }
  }

  function tryRecordPayment(row) {
    const paymentAmount = Number(row.amount) || 0;
    if (balance < paymentAmount) {
      setInsufficientFundsTarget(row);
      return;
    }
    setDialogError('');
    setDisburseTarget(row);
    resetDisburseFields();
  }

  function openTopUpForShortfall() {
    const row = insufficientFundsTarget;
    const paymentAmount = Number(row?.amount) || 0;
    const shortfall = Math.max(0, Math.ceil(paymentAmount - balance));
    setInsufficientFundsTarget(null);
    setEditingLedgerEntry(null);
    setDialogError('');
    setFundAmount(shortfall > 0 ? String(shortfall) : '');
    setFundNotes(row?.id ? `Top-up to pay request #${row.id}` : 'Daily expenses top-up');
    setFundOpen(true);
  }

  const balanceTone = balance <= 0 ? 'empty' : queueTotal > balance ? 'low' : 'ok';

  const spendingLineTotal = useMemo(
    () =>
      spendingForm.items.reduce((sum, line) => {
        const n = Number(line.amount);
        return sum + (Number.isFinite(n) ? n : 0);
      }, 0),
    [spendingForm.items]
  );

  const spendingMtnCharges = useMemo(
    () => parseMtnCharges(spendingForm.mtnCharges),
    [spendingForm.mtnCharges]
  );

  const spendingGrandTotal = spendingLineTotal + spendingMtnCharges;

  function openSpendingForm() {
    setEditingLedgerEntry(null);
    setSpendingForm(newSpendingForm());
    setSpendingError('');
    setSpendingOpen(true);
  }

  function closeSpending() {
    if (saving) return;
    setSpendingOpen(false);
    setEditingLedgerEntry(null);
  }

  function openNewFundModal() {
    setEditingLedgerEntry(null);
    setFundAmount('');
    setFundNotes('');
    setDialogError('');
    setFundOpen(true);
  }

  function openLedgerEdit(entry) {
    setLedgerDetail(null);
    setError('');
    setDialogError('');
    if (isLedgerFunding(entry)) {
      setEditingLedgerEntry(entry);
      setFundAmount(String(entry.amount ?? ''));
      setFundNotes(entry.description || '');
      setFundOpen(true);
      return;
    }
    if (isLedgerExpensePayment(entry)) {
      setLedgerPaymentEdit({
        entry,
        notes: entry.description || '',
        paidTo: entry.paidTo || '',
        momoCode: entry.momoCode || '',
        mtnCharges: entryMtnCharges(entry) > 0 ? String(entryMtnCharges(entry)) : '',
      });
      return;
    }
    setEditingLedgerEntry(entry);
    setSpendingForm(spendingFormFromLedgerEntry(entry));
    setSpendingError('');
    setSpendingOpen(true);
  }

  async function onLedgerPaymentEditConfirm() {
    if (!ledgerPaymentEdit?.entry) return;
    const mtnCharges = parseMtnCharges(ledgerPaymentEdit.mtnCharges);
    const paidTo = String(ledgerPaymentEdit.paidTo || '').trim();
    if (!paidTo) {
      setDialogError('Enter who received the payment.');
      return;
    }
    setSaving(true);
    setDialogError('');
    try {
      await updatePettyCashLedgerEntry(ledgerPaymentEdit.entry.id, {
        notes: ledgerPaymentEdit.notes.trim() || null,
        paidTo,
        momoCode: String(ledgerPaymentEdit.momoCode || '').trim() || null,
        mtnCharges: mtnCharges > 0 ? mtnCharges : null,
      });
      setLedgerPaymentEdit(null);
      await fetchPageData();
    } catch (err) {
      setDialogError(normalizeError(err));
    } finally {
      setSaving(false);
    }
  }

  async function confirmDeleteLedgerEntry() {
    const entry = deleteTarget;
    if (!entry) return;
    setSaving(true);
    setError('');
    try {
      await deletePettyCashLedgerEntry(entry.id);
      if (ledgerDetail?.id === entry.id) setLedgerDetail(null);
      setDeleteTarget(null);
      await fetchPageData();
    } catch (err) {
      setDeleteTarget(null);
      setError(normalizeError(err));
    } finally {
      setSaving(false);
    }
  }

  function setSpendingField(name, value) {
    setSpendingForm((prev) => ({ ...prev, [name]: value }));
  }

  function setSpendingLineField(index, field, value) {
    setSpendingForm((prev) => ({
      ...prev,
      items: prev.items.map((line, i) => (i === index ? { ...line, [field]: value } : line)),
    }));
  }

  function addSpendingLine() {
    setSpendingForm((prev) => ({ ...prev, items: [...prev.items, emptySpendingLine()] }));
  }

  function removeSpendingLine(index) {
    setSpendingForm((prev) => ({
      ...prev,
      items: prev.items.length <= 1 ? prev.items : prev.items.filter((_, i) => i !== index),
    }));
  }

  async function onSpendingSubmit(e) {
    e.preventDefault();
    const payload = buildSpendingPayload(spendingForm);
    if (payload.items.length === 0) {
      setSpendingError('Add at least one line item with a name and amount.');
      return;
    }
    if (!String(spendingForm.paidTo || '').trim()) {
      setSpendingError('Enter who received the payment (e.g. supermarket, shop, or supplier).');
      return;
    }
    const total = payload.items.reduce((sum, line) => sum + line.amount, 0) + parseMtnCharges(spendingForm.mtnCharges);
    if (!editingLedgerEntry && balance < total) {
      setSpendingShortfall({ total, payload });
      return;
    }
    setSaving(true);
    setSpendingError('');
    setError('');
    try {
      if (editingLedgerEntry) {
        await updatePettyCashLedgerEntry(editingLedgerEntry.id, payload);
        setEditingLedgerEntry(null);
      } else {
        await recordPettyCashSpending(payload);
        setActiveTab('ledger');
        window.requestAnimationFrame(() => {
          ledgerPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      }
      setSpendingOpen(false);
      setSpendingForm(newSpendingForm());
      await fetchPageData();
    } catch (err) {
      if (!editingLedgerEntry && isInsufficientFundsError(err)) {
        setSpendingShortfall({ total, payload });
      } else {
        setSpendingError(normalizeError(err));
      }
    } finally {
      setSaving(false);
    }
  }

  function openTopUpForSpendingShortfall() {
    const shortfall = Math.max(0, Math.ceil((spendingShortfall?.total || 0) - balance));
    setSpendingShortfall(null);
    setEditingLedgerEntry(null);
    setDialogError('');
    setFundAmount(shortfall > 0 ? String(shortfall) : '');
    setFundNotes('Top-up before recording daily spending');
    setFundOpen(true);
  }

  /* ---------- derived values for dialogs ---------- */

  const balanceToneStyles = {
    ok: { text: 'text-white', badge: 'Healthy', badgeClass: 'bg-white/15 text-white' },
    low: { text: 'text-amber-200', badge: 'Not enough for all requests', badgeClass: 'bg-amber-300/20 text-amber-100' },
    empty: { text: 'text-rose-200', badge: 'Empty — top up needed', badgeClass: 'bg-rose-300/20 text-rose-100' },
  }[balanceTone];

  const afterAllRequests = balance - queueTotal;
  const fundPreview = Number(fundAmount) > 0 ? Number(fundAmount) : 0;
  const fundBalanceAfter = editingLedgerEntry
    ? balance - (Number(editingLedgerEntry.amount) || 0) + fundPreview
    : balance + fundPreview;

  const disbursePayment = Number(disburseTarget?.amount) || 0;
  const disburseMtn = parseMtnCharges(disburseMtnCharges);
  const disburseTotal = disbursePayment + disburseMtn;

  const tabs = [
    { id: 'queue', label: 'Approved requests', count: queue.length, icon: 'clock' },
    { id: 'ledger', label: 'Ledger', count: ledger.length, icon: 'list' },
  ];

  const thClass = 'px-4 py-3 text-xs font-semibold uppercase tracking-wide text-ink-muted';

  return (
    <main
      className={cx(
        'tw w-full font-sans text-ink',
        // Embedded: fill the dashboard column under the top bar and scroll on its own.
        embedded ? 'min-h-0 min-w-0 flex-1 overflow-y-auto p-3 sm:p-5' : 'min-h-screen bg-canvas p-4 sm:p-7'
      )}
    >
      <div className="mx-auto flex max-w-[1200px] flex-col gap-5">
        {error ? <Alert onDismiss={() => setError('')}>{error}</Alert> : null}

        {/* Balance hero */}
        <section className="relative overflow-hidden rounded-rma-lg bg-gradient-to-br from-[#1f5f54] via-primary to-[#3a9a87] p-5 text-white shadow-lg sm:p-6">
          <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-white/10 blur-2xl" />
          <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-[0.08em] text-white/75">Daily expenses balance</span>
                {!loading ? (
                  <span className={cx('rounded-full px-2.5 py-0.5 text-[11px] font-semibold', balanceToneStyles.badgeClass)}>
                    {balanceToneStyles.badge}
                  </span>
                ) : null}
              </div>
              <h2 className={cx('m-0 mt-1 text-4xl font-bold tracking-tight tabular-nums sm:text-[2.6rem]', balanceToneStyles.text)}>
                {loading ? <span className="inline-block h-10 w-48 animate-pulse rounded-lg bg-white/20 align-middle" /> : rwf(balance)}
              </h2>
              <p className="m-0 mt-1 text-sm text-white/80">{wallet?.name || 'Office daily expenses'}</p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={openSpendingForm}
                className={btn('custom', 'lg', 'border-white/30 bg-white/10 text-white hover:border-white/50 hover:bg-white/20')}
              >
                <Icon name="cart" /> Record spending
              </button>
              <button
                type="button"
                onClick={openNewFundModal}
                className={btn('custom', 'lg', 'border-white bg-white text-primary-hover hover:bg-primary-soft')}
              >
                <Icon name="plus" /> Top up balance
              </button>
            </div>
          </div>

          <dl className="relative m-0 mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              { label: 'Awaiting payment', value: loading ? '…' : `${queue.length} request${queue.length === 1 ? '' : 's'}` },
              { label: 'Amount due', value: loading ? '…' : rwf(queueTotal) },
              {
                label: 'Balance after paying all',
                value: loading ? '…' : rwf(afterAllRequests),
                warn: !loading && afterAllRequests < 0,
              },
            ].map((s) => (
              <div key={s.label} className="rounded-xl border border-white/15 bg-white/10 px-4 py-3 backdrop-blur-sm">
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-white/70">{s.label}</dt>
                <dd className={cx('m-0 mt-0.5 text-lg font-bold tabular-nums', s.warn ? 'text-rose-200' : 'text-white')}>{s.value}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Tabs + panels */}
        <section className="overflow-hidden rounded-rma-lg border border-border bg-surface shadow-rma">
          <div className="flex gap-1 border-b border-border px-3 pt-2" role="tablist" aria-label="Daily expenses sections">
            {tabs.map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  id={`pc-tab-${t.id}`}
                  role="tab"
                  aria-selected={active}
                  aria-controls={`pc-tabpanel-${t.id}`}
                  onClick={() => setActiveTab(t.id)}
                  className={cx(
                    '-mb-px inline-flex cursor-pointer items-center gap-2 border-0 border-b-2 bg-transparent px-3 py-3 text-sm font-semibold transition',
                    active ? 'border-primary text-primary' : 'border-transparent text-ink-muted hover:text-ink-heading'
                  )}
                >
                  <Icon name={t.icon} />
                  {t.label}
                  <span
                    className={cx(
                      'rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums',
                      active ? 'bg-primary text-white' : 'bg-canvas text-ink-muted'
                    )}
                  >
                    {t.count}
                  </span>
                </button>
              );
            })}
          </div>

          {activeTab === 'queue' ? (
            <div id="pc-tabpanel-queue" role="tabpanel" aria-labelledby="pc-tab-queue">
              <div className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="m-0 text-base font-bold text-ink-heading">Approved requests awaiting payment</h3>
                  <p className="m-0 mt-0.5 text-sm text-ink-muted">
                    Record payment once cash has been handed to the requester.
                  </p>
                </div>
                {!loading && queue.length > 0 ? (
                  <Badge tone="warning" className="self-start sm:self-auto">{rwf(queueTotal)} due</Badge>
                ) : null}
              </div>

              {loading ? (
                <SkeletonRows rows={4} />
              ) : queue.length === 0 ? (
                <EmptyState icon="tick" title="All caught up" text="No approved requests are waiting for payment from daily expenses." />
              ) : (
                <>
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full border-collapse text-sm">
                      <thead>
                        <tr className="border-y border-border bg-canvas">
                          <th className={cx(thClass, 'pl-5 text-left')}>Request</th>
                          <th className={cx(thClass, 'text-left')}>Category</th>
                          <th className={cx(thClass, 'text-right')}>Amount</th>
                          <th className={cx(thClass, 'pr-5 text-right')}><span className="sr-only">Actions</span></th>
                        </tr>
                      </thead>
                      <tbody>
                        {queue.map((row) => (
                          <tr key={row.id} className="border-b border-border transition-colors last:border-b-0 hover:bg-[#fbfaf8]">
                            <td className="max-w-0 py-3.5 pl-5 pr-4">
                              <p className="m-0 font-semibold text-ink-heading">
                                <span className="text-ink-faint">#{row.id}</span> · {row.staffName || 'Staff'}
                              </p>
                              <p className="m-0 truncate text-xs text-ink-muted" title={queueSummary(row)}>{queueSummary(row)}</p>
                            </td>
                            <td className="px-4 py-3.5">
                              {row.category ? <Badge tone="primary" className="capitalize">{categoryLabel(row.category).toLowerCase()}</Badge> : '—'}
                            </td>
                            <td className="px-4 py-3.5 text-right font-semibold tabular-nums text-ink-heading">
                              {formatExpenseAmount(row.amount, row.currency)}
                            </td>
                            <td className="py-3.5 pl-4 pr-5">
                              <div className="flex justify-end gap-2">
                                <button type="button" className={btn('secondary', 'sm')} onClick={() => setQueueDetail(row)}>
                                  <Icon name="eye" /> View
                                </button>
                                <button type="button" className={btn('primary', 'sm')} disabled={saving} onClick={() => tryRecordPayment(row)}>
                                  <Icon name="card" /> Pay
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <ul className="m-0 list-none divide-y divide-border border-t border-border p-0 md:hidden">
                    {queue.map((row) => (
                      <li key={row.id} className="p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="m-0 font-semibold text-ink-heading">
                              <span className="text-ink-faint">#{row.id}</span> · {row.staffName || 'Staff'}
                            </p>
                            <p className="m-0 mt-0.5 text-xs text-ink-muted">{queueSummary(row)}</p>
                          </div>
                          <span className="whitespace-nowrap font-bold tabular-nums text-ink-heading">
                            {formatExpenseAmount(row.amount, row.currency)}
                          </span>
                        </div>
                        {row.category ? (
                          <div className="mt-2"><Badge tone="primary" className="capitalize">{categoryLabel(row.category).toLowerCase()}</Badge></div>
                        ) : null}
                        <div className="mt-3 flex gap-2">
                          <button type="button" className={btn('secondary', 'sm', 'flex-1')} onClick={() => setQueueDetail(row)}>
                            <Icon name="eye" /> View
                          </button>
                          <button type="button" className={btn('primary', 'sm', 'flex-1')} disabled={saving} onClick={() => tryRecordPayment(row)}>
                            <Icon name="card" /> Pay
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          ) : null}

          {activeTab === 'ledger' ? (
            <div id="pc-tabpanel-ledger" role="tabpanel" aria-labelledby="pc-tab-ledger" ref={ledgerPanelRef} className="scroll-mt-4">
              <div className="flex flex-col gap-3 px-5 py-4 md:flex-row md:items-center md:justify-between">
                <div>
                  <h3 className="m-0 text-base font-bold text-ink-heading">Ledger</h3>
                  <p className="m-0 mt-0.5 text-sm text-ink-muted">Every top-up, spending and payment against the daily expenses float.</p>
                </div>
                <div className="inline-flex self-start rounded-[10px] border border-border bg-canvas p-1 md:self-auto" role="group" aria-label="Filter ledger">
                  {LEDGER_FILTERS.map((f) => (
                    <button
                      key={f.value}
                      type="button"
                      onClick={() => setLedgerFilter(f.value)}
                      aria-pressed={ledgerFilter === f.value}
                      className={cx(
                        'cursor-pointer rounded-lg border-0 px-3 py-1.5 text-xs font-semibold transition',
                        ledgerFilter === f.value ? 'bg-surface text-primary shadow-sm' : 'bg-transparent text-ink-muted hover:text-ink-heading'
                      )}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {loading ? (
                <SkeletonRows rows={5} />
              ) : ledger.length === 0 ? (
                <EmptyState
                  icon="wallet"
                  title="No activity yet"
                  text="Top up the balance or record a spending to start the ledger."
                  action={
                    <button type="button" className={btn('primary')} onClick={openNewFundModal}>
                      <Icon name="plus" /> Top up balance
                    </button>
                  }
                />
              ) : filteredLedger.length === 0 ? (
                <EmptyState
                  icon="search"
                  title="Nothing of this type"
                  text="Try another filter."
                  action={<button type="button" className={btn('secondary')} onClick={() => setLedgerFilter('all')}>Show all</button>}
                />
              ) : (
                <>
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full border-collapse text-sm">
                      <thead>
                        <tr className="border-y border-border bg-canvas">
                          <th className={cx(thClass, 'pl-5 text-left')}>Date</th>
                          <th className={cx(thClass, 'text-left')}>Type</th>
                          <th className={cx(thClass, 'text-left')}>Summary</th>
                          <th className={cx(thClass, 'text-right')}>Amount</th>
                          <th className={cx(thClass, 'pr-5 text-right')}><span className="sr-only">Actions</span></th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredLedger.map((entry) => (
                          <tr key={entry.id} className="group border-b border-border transition-colors last:border-b-0 hover:bg-[#fbfaf8]">
                            <td className="whitespace-nowrap py-3.5 pl-5 pr-4 text-ink-muted">{formatDateShort(entry.createdAt)}</td>
                            <td className="px-4 py-3.5"><KindBadge entry={entry} /></td>
                            <td className="max-w-0 w-full px-4 py-3.5">
                              <p className="m-0 truncate text-ink-heading" title={ledgerSummary(entry)}>{ledgerSummary(entry)}</p>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3.5 text-right"><SignedAmount entry={entry} /></td>
                            <td className="py-3.5 pl-4 pr-5">
                              <div className="flex justify-end gap-0.5 opacity-70 transition-opacity group-hover:opacity-100">
                                <IconButton icon="eye" label="View details" onClick={() => setLedgerDetail(entry)} />
                                <IconButton icon="edit" label="Edit entry" disabled={saving} onClick={() => openLedgerEdit(entry)} />
                                <IconButton icon="trash" tone="danger" label="Delete entry" disabled={saving} onClick={() => setDeleteTarget(entry)} />
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <ul className="m-0 list-none divide-y divide-border border-t border-border p-0 md:hidden">
                    {filteredLedger.map((entry) => (
                      <li key={entry.id} className="p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <KindBadge entry={entry} />
                              <span className="text-xs text-ink-muted">{formatDateShort(entry.createdAt)}</span>
                            </div>
                            <p className="m-0 mt-1.5 text-sm text-ink-heading">{ledgerSummary(entry)}</p>
                          </div>
                          <SignedAmount entry={entry} className="whitespace-nowrap" />
                        </div>
                        <div className="mt-2 flex justify-end gap-1">
                          <IconButton icon="eye" label="View details" onClick={() => setLedgerDetail(entry)} />
                          <IconButton icon="edit" label="Edit entry" disabled={saving} onClick={() => openLedgerEdit(entry)} />
                          <IconButton icon="trash" tone="danger" label="Delete entry" disabled={saving} onClick={() => setDeleteTarget(entry)} />
                        </div>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          ) : null}
        </section>
      </div>

      {/* ---------- Top up / edit top-up ---------- */}
      <Modal open={fundOpen} onClose={closeFund} labelledBy="pc-fund-title" size="max-w-md">
        <form onSubmit={onFundSubmit} className="flex min-h-0 flex-1 flex-col">
          <ModalHeader
            id="pc-fund-title"
            icon={editingLedgerEntry ? 'edit' : 'wallet'}
            title={editingLedgerEntry ? 'Edit top-up' : 'Top up daily expenses'}
            subtitle={editingLedgerEntry ? 'Update this ledger top-up entry.' : 'Add money to the office daily expenses float.'}
            onClose={closeFund}
          />
          <ModalBody>
            {dialogError ? <Alert>{dialogError}</Alert> : null}
            <Field label="Amount" required>
              <MoneyInput
                size="lg"
                min="1"
                step="1"
                value={fundAmount}
                onChange={(e) => setFundAmount(e.target.value)}
                required
                autoFocus
              />
            </Field>
            {!editingLedgerEntry ? (
              <div className="flex flex-wrap gap-2" aria-label="Quick amounts">
                {QUICK_TOP_UPS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setFundAmount(String(v))}
                    className={cx(
                      'cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold transition',
                      Number(fundAmount) === v
                        ? 'border-primary bg-primary text-white'
                        : 'border-border bg-surface text-ink-muted hover:border-primary-border hover:text-primary'
                    )}
                  >
                    {v.toLocaleString()}
                  </button>
                ))}
              </div>
            ) : null}
            <Field label="Notes (optional)">
              <textarea
                rows={3}
                value={fundNotes}
                onChange={(e) => setFundNotes(e.target.value)}
                placeholder="e.g. Withdrawn from main account"
                className={textareaMd}
              />
            </Field>
            <div className="flex items-center justify-between rounded-rma bg-primary-soft px-4 py-3">
              <span className="text-sm font-medium text-primary-hover">New balance</span>
              <span className="text-base font-bold tabular-nums text-primary-hover">{rwf(fundBalanceAfter)}</span>
            </div>
          </ModalBody>
          <ModalFooter>
            <button type="button" className={btn('secondary')} onClick={closeFund} disabled={saving}>Cancel</button>
            <button type="submit" className={btn('primary')} disabled={saving}>
              {saving ? <Spinner /> : <Icon name="plus" />}
              {saving ? 'Saving…' : editingLedgerEntry ? 'Save changes' : 'Add to balance'}
            </button>
          </ModalFooter>
        </form>
      </Modal>

      {/* ---------- Record / edit daily spending ---------- */}
      <Modal open={spendingOpen} onClose={closeSpending} labelledBy="pc-spending-title" size="max-w-3xl">
        <form onSubmit={onSpendingSubmit} className="flex min-h-0 flex-1 flex-col">
          <ModalHeader
            id="pc-spending-title"
            icon={editingLedgerEntry ? 'edit' : 'cart'}
            title={editingLedgerEntry ? 'Edit spending' : 'Record daily spending'}
            subtitle={
              editingLedgerEntry
                ? 'Update this direct spending ledger entry.'
                : 'Log what was purchased directly from the daily expenses float.'
            }
            onClose={closeSpending}
          />
          <ModalBody className="space-y-6">
            {spendingError ? <Alert>{spendingError}</Alert> : null}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Purchase date" required>
                <input
                  type="date"
                  value={spendingForm.spendingDate}
                  onChange={(e) => setSpendingField('spendingDate', e.target.value)}
                  required
                  className={inputMd}
                />
              </Field>
              <Field label="Paid to" required>
                <input
                  type="text"
                  value={spendingForm.paidTo}
                  onChange={(e) => setSpendingField('paidTo', e.target.value)}
                  placeholder="e.g. Simba supermarket, fuel station"
                  maxLength={200}
                  required
                  className={inputMd}
                />
              </Field>
            </div>

            {/* Line items */}
            <div>
              <SectionLabel
                action={
                  <button type="button" className={btn('soft', 'sm')} onClick={addSpendingLine} disabled={saving}>
                    <Icon name="plus" /> Add line
                  </button>
                }
              >
                Items purchased
              </SectionLabel>
              <div className="overflow-hidden rounded-rma border border-border">
                <div className="hidden grid-cols-[2rem_1fr_11rem_2.5rem] gap-3 border-b border-border bg-canvas px-3 py-2 text-xs font-semibold uppercase tracking-wide text-ink-muted sm:grid">
                  <span>#</span>
                  <span>Item</span>
                  <span className="text-right">Amount</span>
                  <span />
                </div>
                <ul className="m-0 list-none divide-y divide-border p-0">
                  {spendingForm.items.map((line, index) => (
                    <li
                      key={`spending-line-${index}`}
                      className="grid grid-cols-[1fr_2.5rem] items-center gap-2 p-3 sm:grid-cols-[2rem_1fr_11rem_2.5rem] sm:gap-3"
                    >
                      <span className="hidden text-sm font-semibold text-ink-faint sm:block">{index + 1}</span>
                      <input
                        value={line.label}
                        onChange={(e) => setSpendingLineField(index, 'label', e.target.value)}
                        placeholder="e.g. Water, Milk, Pens"
                        maxLength={200}
                        required
                        aria-label={`Item ${index + 1}`}
                        className={cx(inputBase, 'h-10 px-3')}
                      />
                      <div className="order-3 col-span-1 sm:order-none">
                        <span className="relative block">
                          <input
                            type="number"
                            inputMode="decimal"
                            min="0.01"
                            step="0.01"
                            value={line.amount}
                            onChange={(e) => setSpendingLineField(index, 'amount', e.target.value)}
                            placeholder="0"
                            required
                            aria-label={`Amount for item ${index + 1}`}
                            className={cx(inputBase, 'h-10 pl-3 pr-12 text-right tabular-nums')}
                          />
                          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs font-semibold text-ink-faint">Rwf</span>
                        </span>
                      </div>
                      <div className="row-span-2 flex justify-center sm:row-span-1">
                        <IconButton
                          icon="trash"
                          tone="danger"
                          label={`Remove item ${index + 1}`}
                          onClick={() => removeSpendingLine(index)}
                          disabled={spendingForm.items.length <= 1 || saving}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Payment details */}
            <div>
              <SectionLabel>Mobile money (optional)</SectionLabel>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="MTN MoMo code">
                  <input
                    type="text"
                    value={spendingForm.momoCode}
                    onChange={(e) => setSpendingField('momoCode', e.target.value)}
                    placeholder="Merchant or payment code"
                    maxLength={64}
                    className={inputMd}
                  />
                </Field>
                <Field label="MTN transaction charges" hint="Mobile money fee, if any. Added to the total.">
                  <MoneyInput min="0" step="1" value={spendingForm.mtnCharges} onChange={(e) => setSpendingField('mtnCharges', e.target.value)} />
                </Field>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Description">
                <textarea
                  rows={2}
                  value={spendingForm.description}
                  onChange={(e) => setSpendingField('description', e.target.value)}
                  maxLength={500}
                  placeholder="Briefly describe the purchase…"
                  className={textareaMd}
                />
              </Field>
              <Field label="Notes (optional)">
                <textarea
                  rows={2}
                  value={spendingForm.notes}
                  onChange={(e) => setSpendingField('notes', e.target.value)}
                  maxLength={500}
                  placeholder="Internal note for finance records"
                  className={textareaMd}
                />
              </Field>
            </div>

            <BalanceImpact
              balance={balance}
              deduction={spendingGrandTotal}
              rows={[
                { label: 'Items subtotal', value: rwf(spendingLineTotal) },
                ...(spendingMtnCharges > 0 ? [{ label: 'MTN charges', value: rwf(spendingMtnCharges) }] : []),
              ]}
            />
          </ModalBody>
          <ModalFooter>
            <button type="button" className={btn('secondary')} onClick={closeSpending} disabled={saving}>Cancel</button>
            <button type="submit" className={btn('primary')} disabled={saving || spendingGrandTotal <= 0}>
              {saving ? <Spinner /> : <Icon name="tick" />}
              {saving ? 'Saving…' : editingLedgerEntry ? 'Save changes' : `Record ${rwf(spendingGrandTotal)}`}
            </button>
          </ModalFooter>
        </form>
      </Modal>

      {/* ---------- Pay an approved request ---------- */}
      <Modal open={Boolean(disburseTarget)} onClose={() => !saving && setDisburseTarget(null)} labelledBy="pc-pay-title">
        {disburseTarget ? (
          <>
            <ModalHeader
              id="pc-pay-title"
              icon="card"
              title="Record payment"
              subtitle={`Request #${disburseTarget.id} · ${disburseTarget.staffName || 'Staff'}`}
              onClose={() => !saving && setDisburseTarget(null)}
            />
            <ModalBody>
              {dialogError ? <Alert>{dialogError}</Alert> : null}
              <BalanceImpact
                balance={balance}
                deduction={disburseTotal}
                rows={[
                  { label: 'Payment amount', value: formatExpenseAmount(disburseTarget.amount, disburseTarget.currency) },
                  ...(disburseMtn > 0 ? [{ label: 'MTN charges', value: rwf(disburseMtn) }] : []),
                ]}
              />
              {balance < disburseTotal ? (
                <Alert tone="warning">Current balance is too low. Close this dialog and top up first.</Alert>
              ) : null}
              <PaymentFields
                paidTo={disbursePaidTo}
                momoCode={disburseMomoCode}
                mtnCharges={disburseMtnCharges}
                notes={disburseNotes}
                paidToPlaceholder="e.g. Nakumatt supermarket, John Doe"
                onChange={(field, value) => {
                  if (field === 'paidTo') setDisbursePaidTo(value);
                  if (field === 'momoCode') setDisburseMomoCode(value);
                  if (field === 'mtnCharges') setDisburseMtnCharges(value);
                  if (field === 'notes') setDisburseNotes(value);
                }}
              />
            </ModalBody>
            <ModalFooter>
              <button type="button" className={btn('secondary')} onClick={() => setDisburseTarget(null)} disabled={saving}>Cancel</button>
              <button type="button" className={btn('primary')} onClick={onDisburseConfirm} disabled={saving || balance < disburseTotal}>
                {saving ? <Spinner /> : <Icon name="tick" />}
                {saving ? 'Recording…' : 'Confirm payment'}
              </button>
            </ModalFooter>
          </>
        ) : null}
      </Modal>

      {/* ---------- Edit a recorded payment ---------- */}
      <Modal open={Boolean(ledgerPaymentEdit)} onClose={() => !saving && setLedgerPaymentEdit(null)} labelledBy="pc-payedit-title">
        {ledgerPaymentEdit ? (() => {
          const entry = ledgerPaymentEdit.entry;
          const mtnCharges = parseMtnCharges(ledgerPaymentEdit.mtnCharges);
          const paymentAmount = Math.max(0, (Number(entry.amount) || 0) - mtnCharges);
          return (
            <>
              <ModalHeader
                id="pc-payedit-title"
                icon="edit"
                title="Edit payment"
                subtitle={`Payee, MoMo code or charges for expense request #${entry.expenseId}.`}
                onClose={() => !saving && setLedgerPaymentEdit(null)}
              />
              <ModalBody>
                {dialogError ? <Alert>{dialogError}</Alert> : null}
                <PaymentFields
                  paidTo={ledgerPaymentEdit.paidTo}
                  momoCode={ledgerPaymentEdit.momoCode}
                  mtnCharges={ledgerPaymentEdit.mtnCharges}
                  notes={ledgerPaymentEdit.notes}
                  paidToPlaceholder="Who received the payment"
                  onChange={(field, value) => setLedgerPaymentEdit((prev) => ({ ...prev, [field]: value }))}
                />
                <div className="rounded-rma border border-border bg-canvas px-4 py-2">
                  <SummaryRow label="Payment amount" value={rwf(paymentAmount)} />
                  {mtnCharges > 0 ? <SummaryRow label="MTN charges" value={rwf(mtnCharges)} /> : null}
                  <SummaryRow label="Total deducted" value={rwf(paymentAmount + mtnCharges)} strong />
                </div>
              </ModalBody>
              <ModalFooter>
                <button type="button" className={btn('secondary')} onClick={() => setLedgerPaymentEdit(null)} disabled={saving}>Cancel</button>
                <button type="button" className={btn('primary')} onClick={onLedgerPaymentEditConfirm} disabled={saving}>
                  {saving ? <Spinner /> : null}
                  {saving ? 'Saving…' : 'Save changes'}
                </button>
              </ModalFooter>
            </>
          );
        })() : null}
      </Modal>

      {/* ---------- Insufficient balance (request payment) ---------- */}
      {(() => {
        const t = insufficientFundsTarget;
        const paymentAmount = Number(t?.amount) || 0;
        const mtnCharges = parseMtnCharges(t?.mtnCharges);
        const totalRequired = t?.totalDeduction || paymentAmount + mtnCharges;
        return (
          <ShortfallDialog
            open={Boolean(t)}
            busy={saving}
            title="Not enough balance"
            subtitle={t ? `Request #${t.id} can't be paid until the float is topped up.` : ''}
            onClose={() => setInsufficientFundsTarget(null)}
            onTopUp={openTopUpForShortfall}
            rows={[
              { label: 'Current balance', value: rwf(balance) },
              { label: 'Payment required', value: t ? formatExpenseAmount(t.amount, t.currency) : '—' },
              ...(mtnCharges > 0 ? [{ label: 'MTN charges', value: rwf(mtnCharges) }] : []),
              { label: 'Total required', value: rwf(totalRequired), strong: true },
              { label: 'Additional funds needed', value: rwf(Math.max(0, totalRequired - balance)), strong: true, tone: 'danger' },
            ]}
          />
        );
      })()}

      {/* ---------- Insufficient balance (direct spending) ---------- */}
      <ShortfallDialog
        open={Boolean(spendingShortfall)}
        busy={saving}
        title="Not enough balance"
        subtitle="Top up the float before recording this spending."
        onClose={() => setSpendingShortfall(null)}
        onTopUp={openTopUpForSpendingShortfall}
        rows={[
          { label: 'Current balance', value: rwf(balance) },
          { label: 'Spending total', value: rwf(spendingShortfall?.total || 0) },
          ...(spendingShortfall?.payload?.mtnCharges
            ? [{ label: 'Includes MTN charges', value: rwf(spendingShortfall.payload.mtnCharges) }]
            : []),
          {
            label: 'Additional funds needed',
            value: rwf(Math.max(0, (spendingShortfall?.total || 0) - balance)),
            strong: true,
            tone: 'danger',
          },
        ]}
      />

      {/* ---------- Approved request details ---------- */}
      <Modal open={Boolean(queueDetail)} onClose={() => setQueueDetail(null)} labelledBy="pc-queue-detail-title" size="max-w-2xl">
        {queueDetail ? (() => {
          const items = Array.isArray(queueDetail.items) ? queueDetail.items : [];
          const approvedAt = queueDetail.exsecApprovedAt || queueDetail.financeApprovedAt;
          return (
            <>
              <ModalHeader
                id="pc-queue-detail-title"
                icon="receipt"
                title={`Request #${queueDetail.id}`}
                subtitle={categoryLabel(queueDetail.category)}
                onClose={() => setQueueDetail(null)}
                aside={
                  <span className="self-center whitespace-nowrap text-lg font-bold tabular-nums text-ink-heading">
                    {formatExpenseAmount(queueDetail.amount, queueDetail.currency)}
                  </span>
                }
              />
              <ModalBody>
                <DetailGrid>
                  <DetailItem label="Requester">{queueDetail.staffName || '—'}</DetailItem>
                  <DetailItem label="Expense date">{formatDateShort(queueDetail.expenseDate)}</DetailItem>
                  <DetailItem label="Approved">{formatDateShort(approvedAt)}</DetailItem>
                  <DetailItem label="Status">
                    <Badge tone="success" className="capitalize">
                      {String(queueDetail.status || 'APPROVED').replace(/_/g, ' ').toLowerCase()}
                    </Badge>
                  </DetailItem>
                  {queueDetail.financeApproverName ? <DetailItem label="Finance approver">{queueDetail.financeApproverName}</DetailItem> : null}
                  {queueDetail.exsecApproverName ? <DetailItem label={`${ES_LABEL} approver`}>{queueDetail.exsecApproverName}</DetailItem> : null}
                </DetailGrid>
                {queueDetail.description ? (
                  <div>
                    <SectionLabel>Description</SectionLabel>
                    <p className="m-0 whitespace-pre-wrap rounded-rma bg-canvas px-4 py-3 text-sm text-ink-heading">{queueDetail.description}</p>
                  </div>
                ) : null}
                {items.length > 0 ? (
                  <div>
                    <SectionLabel>Line items</SectionLabel>
                    <ItemsTable
                      items={items}
                      footer={[{ label: 'Total', value: formatExpenseAmount(queueDetail.amount, queueDetail.currency), strong: true }]}
                    />
                  </div>
                ) : null}
              </ModalBody>
              <ModalFooter>
                <button type="button" className={btn('secondary')} onClick={() => setQueueDetail(null)}>Close</button>
                <button
                  type="button"
                  className={btn('primary')}
                  disabled={saving}
                  onClick={() => {
                    const row = queueDetail;
                    setQueueDetail(null);
                    tryRecordPayment(row);
                  }}
                >
                  <Icon name="card" /> Record payment
                </button>
              </ModalFooter>
            </>
          );
        })() : null}
      </Modal>

      {/* ---------- Ledger entry details ---------- */}
      <Modal open={Boolean(ledgerDetail)} onClose={() => setLedgerDetail(null)} labelledBy="pc-ledger-detail-title" size="max-w-2xl">
        {ledgerDetail ? (() => {
          const isFunding = ledgerDetail.entryType === 'FUNDING';
          const items = Array.isArray(ledgerDetail.items) ? ledgerDetail.items : [];
          const mtnCharges = entryMtnCharges(ledgerDetail);
          const itemsSubtotal = items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
          const primaryAmount = items.length > 0 ? itemsSubtotal : Math.max(0, (Number(ledgerDetail.amount) || 0) - mtnCharges);
          return (
            <>
              <ModalHeader
                id="pc-ledger-detail-title"
                icon={isFunding ? 'arrowDown' : 'arrowUp'}
                tone={isFunding ? 'success' : 'danger'}
                title="Ledger entry"
                subtitle={<KindBadge entry={ledgerDetail} />}
                onClose={() => setLedgerDetail(null)}
                aside={<SignedAmount entry={ledgerDetail} className="self-center whitespace-nowrap text-lg" />}
              />
              <ModalBody>
                <DetailGrid>
                  <DetailItem label="Recorded">{formatDateTime(ledgerDetail.createdAt)}</DetailItem>
                  <DetailItem label="Recorded by">{ledgerDetail.createdByName || '—'}</DetailItem>
                  <DetailItem label="Balance after">{rwf(ledgerDetail.balanceAfter)}</DetailItem>
                  {ledgerDetail.spendingDate ? <DetailItem label="Purchase date">{formatDateShort(ledgerDetail.spendingDate)}</DetailItem> : null}
                  {ledgerDetail.expenseId ? (
                    <DetailItem label="Expense request">
                      #{ledgerDetail.expenseId}
                      {ledgerDetail.expenseStaffName ? ` · ${ledgerDetail.expenseStaffName}` : ''}
                    </DetailItem>
                  ) : null}
                  {ledgerDetail.paidTo ? <DetailItem label="Paid to">{ledgerDetail.paidTo}</DetailItem> : null}
                  {ledgerDetail.momoCode ? <DetailItem label="MTN MoMo code">{ledgerDetail.momoCode}</DetailItem> : null}
                  {mtnCharges > 0 ? <DetailItem label="MTN charges">{rwf(mtnCharges)}</DetailItem> : null}
                  {ledgerDetail.category ? <DetailItem label="Category">{categoryLabel(ledgerDetail.category)}</DetailItem> : null}
                </DetailGrid>

                {ledgerDetail.description ? (
                  <div>
                    <SectionLabel>Description</SectionLabel>
                    <p className="m-0 whitespace-pre-wrap rounded-rma bg-canvas px-4 py-3 text-sm text-ink-heading">{ledgerDetail.description}</p>
                  </div>
                ) : null}

                {items.length > 0 ? (
                  <div>
                    <SectionLabel>Line items</SectionLabel>
                    <ItemsTable
                      items={items}
                      footer={[
                        { label: 'Subtotal', value: rwf(itemsSubtotal) },
                        ...(mtnCharges > 0 ? [{ label: 'MTN charges', value: rwf(mtnCharges) }] : []),
                        { label: 'Total deducted', value: rwf(ledgerDetail.amount), strong: true },
                      ]}
                    />
                  </div>
                ) : !isFunding && (ledgerDetail.expenseId || mtnCharges > 0) ? (
                  <div>
                    <SectionLabel>Amount breakdown</SectionLabel>
                    <div className="rounded-rma border border-border bg-canvas px-4 py-2">
                      <SummaryRow label={ledgerDetail.expenseId ? 'Payment' : 'Spending'} value={rwf(primaryAmount)} />
                      {mtnCharges > 0 ? <SummaryRow label="MTN charges" value={rwf(mtnCharges)} /> : null}
                      <SummaryRow label="Total deducted" value={rwf(ledgerDetail.amount)} strong />
                    </div>
                  </div>
                ) : null}
              </ModalBody>
              <ModalFooter className="sm:justify-between">
                <button type="button" className={btn('dangerGhost')} disabled={saving} onClick={() => setDeleteTarget(ledgerDetail)}>
                  <Icon name="trash" /> Delete
                </button>
                <div className="flex flex-col-reverse gap-2 sm:flex-row">
                  <button type="button" className={btn('secondary')} onClick={() => setLedgerDetail(null)}>Close</button>
                  <button type="button" className={btn('primary')} disabled={saving} onClick={() => openLedgerEdit(ledgerDetail)}>
                    <Icon name="edit" /> Edit
                  </button>
                </div>
              </ModalFooter>
            </>
          );
        })() : null}
      </Modal>

      {/* ---------- Delete confirmation (replaces window.confirm) ---------- */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        busy={saving}
        title={deleteTarget ? `Delete this ${ledgerEntryKind(deleteTarget).label.toLowerCase()}?` : ''}
        message={
          deleteTarget?.expenseId
            ? `Expense request #${deleteTarget.expenseId} will return to awaiting payment.`
            : 'The daily expenses balance will be recalculated.'
        }
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDeleteLedgerEntry}
      />
    </main>
  );
}
