import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { findAllUsers, getCurrentUser, ApiError } from '../services/userService';
import {
  createExpense,
  chairmanReviewExpense,
  exsecReviewExpense,
  financeReviewExpense,
  deleteExpense,
  downloadExpenseAttachment,
  listExpenses,
  updateExpense,
} from '../services/expenseService';
import { listActiveEmployees } from '../services/employeeService';
import { getPettyCashWallet, listPettyCashLedger } from '../services/pettyCashService';
import { getCurrentRole, parseJwtPayload } from '../auth/authSession';
import { getStoredToken } from '../auth/authStorage';
import { ES_LABEL, formatExpenseStatusLabel, formatRoleLabel } from '../utils/roleLabels';
import { requiresChairmanApproval } from '../utils/expenseApproval';
import { formatExpenseAmount, formatRwf, normalizeCurrencyCode } from '../utils/currencyFormat';
import { canPrintExpenseProof, exportExpenseProofPdf } from '../utils/expenseProofPdf';
import { buildDailyExpensesReportPdfBlob } from '../utils/dailyExpensesReportPdf';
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

/** Today as yyyy-mm-dd in the user's local time zone (toISOString would use UTC). */
function todayIso() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const CATEGORIES = [
  'TRANSPORT',
  'INTERNET',
  'UTILITIES',
  'MAINTENANCE',
  'SALARY',
  'PETTY_CASH',
  'FUND',
  'OTHER',
];

/** Only finance (and admin) may submit these categories. */
const FINANCE_ONLY_CATEGORIES = new Set(['SALARY', 'PETTY_CASH', 'FUND']);

/** Single lump-sum expenses — no line-items table in the form. */
const SIMPLE_CATEGORIES = new Set(['TRANSPORT', 'INTERNET', 'UTILITIES', 'PETTY_CASH', 'FUND']);

function isSimpleCategory(category) {
  return SIMPLE_CATEGORIES.has(category);
}

function categoryLabel(category) {
  if (category === 'PETTY_CASH') return 'Petty Cash';
  if (category === 'FUND') return 'Fund';
  return String(category || '').replace(/_/g, ' ');
}

function isPettyCashCategory(category) {
  return category === 'PETTY_CASH';
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function emptyLine() {
  return { label: '', amount: '', employeeId: '', salaryAmount: '', transportAmount: '', communicationAmount: '' };
}

function salaryLineTotal(line) {
  const salary = Number(line.salaryAmount);
  const transport = Number(line.transportAmount);
  const comm = Number(line.communicationAmount);
  const s = Number.isFinite(salary) ? salary : 0;
  const t = Number.isFinite(transport) ? transport : 0;
  const c = Number.isFinite(comm) ? comm : 0;
  return s + t + c;
}

const emptyForm = {
  expenseDate: todayIso(),
  category: 'TRANSPORT',
  description: '',
  staffId: '',
  items: [emptyLine()],
  reportDateFrom: '',
  reportDateTo: '',
  attachmentFile: null,
};

function linesFromExpense(expense) {
  const items = Array.isArray(expense?.items) ? expense.items : [];
  if (items.length === 0) {
    return [
      {
        label: expense?.description || expense?.category || 'Expense',
        amount: expense?.amount != null ? String(expense.amount) : '',
        employeeId: '',
      },
    ];
  }
  return items.map((item) => {
    const comm = item.communicationAmount != null ? Number(item.communicationAmount) : 0;
    const transport = item.transportAmount != null ? Number(item.transportAmount) : 0;
    const total = item.amount != null ? Number(item.amount) : 0;
    const salary = Number.isFinite(total) ? total - comm - transport : total;
    return {
      label: item.label || '',
      amount: item.amount != null ? String(item.amount) : '',
      employeeId: item.employeeId != null ? String(item.employeeId) : '',
      salaryAmount: Number.isFinite(salary) && salary > 0 ? String(salary) : (item.amount != null ? String(item.amount) : ''),
      transportAmount: transport > 0 ? String(transport) : '',
      communicationAmount: comm > 0 ? String(comm) : '',
    };
  });
}

function itemsForForm(category, lines) {
  if (!isSimpleCategory(category)) {
    return lines.length > 0 ? lines : [emptyLine()];
  }
  const amount = lines.reduce((sum, line) => {
    const n = Number(line.amount);
    return sum + (Number.isFinite(n) ? n : 0);
  }, 0);
  return [{ label: '', amount: amount > 0 ? String(amount) : lines[0]?.amount || '', employeeId: '' }];
}

async function buildExpensePayload(form, currentUserId, attachmentFile) {
  let items;

  if (isSimpleCategory(form.category)) {
    const amount = Number(form.items[0]?.amount);
    const description = form.description.trim();
    const label = description || categoryLabel(form.category);
    if (Number.isFinite(amount) && amount > 0 && label) {
      items = [{ label, amount }];
    } else {
      items = [];
    }
  } else {
    items = form.items
      .map((line) => {
        const amount = form.category === 'SALARY' ? salaryLineTotal(line) : Number(line.amount);
        const base = {
          label: String(line.label || '').trim(),
          amount,
          ...(line.employeeId ? { employeeId: Number(line.employeeId) } : {}),
        };
        if (form.category === 'SALARY') {
          base.communicationAmount = Number(line.communicationAmount) || 0;
          base.transportAmount = Number(line.transportAmount) || 0;
        }
        return base;
      })
      .filter((line) => line.label && Number.isFinite(line.amount) && line.amount > 0);
  }

  const payload = {
    expenseDate: form.expenseDate,
    category: form.category,
    description: form.description.trim(),
    items,
    staffId: form.staffId ? Number(form.staffId) : (Number.isFinite(currentUserId) ? currentUserId : null),
  };

  if (attachmentFile) {
    payload.attachmentFileName = attachmentFile.name;
    payload.attachmentContentType = attachmentFile.type || 'application/pdf';
    payload.attachmentBase64 = await fileToBase64(attachmentFile);
  }

  return payload;
}

function normalizeError(error) {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Your session expired. Please sign in again.';
    if (error.status === 403) return 'You are not allowed to do this expense action.';
    return (typeof error.body === 'string' && error.body) || error.message || 'Request failed';
  }
  return 'Unexpected error. Please try again.';
}

function fullName(user) {
  return `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.email || `User #${user.id}`;
}

function formatStatusLabel(status) {
  return formatExpenseStatusLabel(status) || 'Pending';
}

function formatDateShort(input) {
  if (!input) return '—';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return String(input).slice(0, 10);
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: '2-digit' });
}

const APPROVAL_STEP_STATUS_LABEL = {
  done: 'Completed',
  pending: 'In progress',
  idle: 'Upcoming',
  rejected: 'Declined',
};

export default function ExpensesPage({ embedded = false }) {
  const [searchParams] = useSearchParams();
  const currentRole = getCurrentRole();
  const isAdmin = currentRole === 'ADMIN';
  const isFinanceUser = currentRole === 'FINANCE';
  const isExsecUser = currentRole === 'EXSEC';
  const isOpMgrUser = currentRole === 'OPMGR';
  const canCreateOrEdit = currentRole === 'STAFF' || currentRole === 'FINANCE' || isExsecUser || isOpMgrUser || isAdmin;
  const canFinance = currentRole === 'FINANCE' || isAdmin;
  const canExsec = currentRole === 'EXSEC' || isAdmin;
  const canChairman = currentRole === 'CHAIRMAN' || isAdmin;
  const isChairmanUser = currentRole === 'CHAIRMAN' && !isAdmin;

  function canEditOwnExpense(row) {
    if (!canCreateOrEdit || !row) return false;
    if (row.status === 'APPROVED' || row.status === 'REJECTED') return false;
    if (isAdmin) return true;
    const isOwner = Number(row.staffId) === currentUserId;
    if ((currentRole === 'STAFF' || isExsecUser || isOpMgrUser) && isOwner) {
      return row.status === 'PENDING_FINANCE';
    }
    if (isFinanceUser && isOwner) {
      return row.status === 'PENDING_EXSEC';
    }
    return false;
  }

  function canDeleteOwnExpense(row) {
    if (!canCreateOrEdit || !row) return false;
    if (isAdmin) return true;
    const isOwner = Number(row.staffId) === currentUserId;
    if ((currentRole === 'STAFF' || isExsecUser || isOpMgrUser) && isOwner) {
      return row.status === 'PENDING_FINANCE';
    }
    if (isFinanceUser && isOwner) {
      return row.status === 'PENDING_EXSEC';
    }
    return false;
  }

  const [rows, setRows] = useState([]);
  const [users, setUsers] = useState([]);
  const [currentUserName, setCurrentUserName] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState(() => {
    const fromUrl = String(searchParams.get('status') || '').trim().toUpperCase();
    if (fromUrl) return fromUrl;
    return getCurrentRole() === 'CHAIRMAN' ? 'PENDING_CHAIRMAN' : '';
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [actionTarget, setActionTarget] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null); // { row, type: 'finance' | 'exsec' | 'chairman' }
  const [rejectReason, setRejectReason] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [viewTarget, setViewTarget] = useState(null);
  const [loadingPayroll, setLoadingPayroll] = useState(false);
  const [exportingProofId, setExportingProofId] = useState(null);
  const [generatingReport, setGeneratingReport] = useState(false);
  const [downloadingAttachmentId, setDownloadingAttachmentId] = useState(null);
  const authPayload = useMemo(() => parseJwtPayload(getStoredToken()), []);
  const currentUserId = Number(authPayload?.sub);
  const currentUserEmail = typeof authPayload?.email === 'string' ? authPayload.email : '';

  const categoryOptions = useMemo(() => {
    if (isFinanceUser || isAdmin) return CATEGORIES;
    return CATEGORIES.filter((c) => !FINANCE_ONLY_CATEGORIES.has(c));
  }, [isAdmin, isFinanceUser]);

  const fetchPageData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const requests = [listExpenses(), getCurrentUser().catch(() => null)];
      if (isAdmin) {
        requests.push(findAllUsers());
      }
      const [expenseData, meData, usersData] = await Promise.all(requests);
      setRows(Array.isArray(expenseData) ? expenseData : []);
      const fetchedName = meData?.user ? fullName(meData.user) : '';
      setCurrentUserName(fetchedName);
      setUsers(Array.isArray(usersData) ? usersData : []);
    } catch (e) {
      setError(normalizeError(e));
      setRows([]);
      setUsers([]);
      setCurrentUserName('');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    fetchPageData();
  }, [fetchPageData]);

  useEffect(() => {
    const fromUrl = String(searchParams.get('status') || '').trim().toUpperCase();
    if (fromUrl) setStatusFilter(fromUrl);
  }, [searchParams]);

  const userOptions = useMemo(
    () => users.map((u) => ({ id: u.id, label: fullName(u), email: u.email })),
    [users]
  );
  const currentUserLabel = useMemo(() => {
    if (Number.isFinite(currentUserId)) {
      const match = userOptions.find((u) => Number(u.id) === currentUserId);
      if (match) return match.label;
    }
    if (currentUserName) return currentUserName;
    const tokenName = `${authPayload?.firstName || ''} ${authPayload?.lastName || ''}`.trim();
    if (tokenName) return tokenName;
    if (currentUserEmail) return currentUserEmail;
    return 'Current logged in user';
  }, [authPayload?.firstName, authPayload?.lastName, currentUserEmail, currentUserId, currentUserName, userOptions]);

  function openCreateModal() {
    if (!canCreateOrEdit) return;
    setEditing(null);
    setForm({
      ...emptyForm,
      expenseDate: todayIso(),
      staffId: Number.isFinite(currentUserId) ? String(currentUserId) : '',
      items: [emptyLine()],
    });
    setError('');
    setIsModalOpen(true);
  }

  function openEditModal(expense) {
    if (!canCreateOrEdit) return;
    setEditing(expense);
    setForm({
      expenseDate: expense.expenseDate || '',
      category: expense.category || 'TRANSPORT',
      description: expense.description || '',
      staffId: expense.staffId != null ? String(expense.staffId) : '',
      items: itemsForForm(expense.category || 'TRANSPORT', linesFromExpense(expense)),
      reportDateFrom: '',
      reportDateTo: '',
      attachmentFile: null,
    });
    setError('');
    setIsModalOpen(true);
  }

  function closeModal() {
    if (saving) return;
    setIsModalOpen(false);
  }

  const isSimpleForm = isSimpleCategory(form.category);
  const isPettyCashForm = isPettyCashCategory(form.category);

  async function generatePettyCashReport() {
    setGeneratingReport(true);
    setError('');
    try {
      const [wallet, ledger] = await Promise.all([getPettyCashWallet(), listPettyCashLedger()]);
      const blob = await buildDailyExpensesReportPdfBlob({
        wallet,
        ledger,
        dateFrom: form.reportDateFrom,
        dateTo: form.reportDateTo,
        preparerName: currentUserLabel,
      });
      const datePart = form.reportDateTo || form.reportDateFrom || todayIso();
      const file = new File([blob], `RMA_Daily_Expenses_Report_${datePart}.pdf`, { type: 'application/pdf' });
      setForm((prev) => ({ ...prev, attachmentFile: file }));
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setGeneratingReport(false);
    }
  }

  function onAttachmentPick(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type && file.type !== 'application/pdf') {
      setError('Please attach a PDF report.');
      return;
    }
    setForm((prev) => ({ ...prev, attachmentFile: file }));
    setError('');
    e.target.value = '';
  }

  async function handleDownloadAttachment(expense) {
    if (!expense?.id) return;
    setDownloadingAttachmentId(expense.id);
    setError('');
    try {
      await downloadExpenseAttachment(expense.id, expense.attachmentFileName || 'daily-expenses-report.pdf');
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setDownloadingAttachmentId(null);
    }
  }

  const lineTotal = useMemo(
    () =>
      form.items.reduce((sum, line) => {
        const n = form.category === 'SALARY' ? salaryLineTotal(line) : Number(line.amount);
        return sum + (Number.isFinite(n) ? n : 0);
      }, 0),
    [form.category, form.items]
  );

  function onFieldChange(e) {
    const { name, value } = e.target;
    setForm((prev) => {
      if (name !== 'category') {
        return { ...prev, [name]: value };
      }
      const next = { ...prev, category: value };
      const wasSimple = isSimpleCategory(prev.category);
      const nowSimple = isSimpleCategory(value);
      if (value === 'SALARY') {
        return next;
      }
      if (value === 'PETTY_CASH') {
        return {
          ...next,
          description: prev.description || 'Petty cash float replenishment',
          attachmentFile: null,
        };
      }
      if (wasSimple !== nowSimple) {
        return { ...next, items: itemsForForm(value, prev.items) };
      }
      return next;
    });
  }

  async function loadPayrollLines() {
    setLoadingPayroll(true);
    setError('');
    try {
      const employees = await listActiveEmployees();
      const list = Array.isArray(employees) ? employees : [];
      if (list.length === 0) {
        setError('No active employees available to pre-fill salary lines.');
        return;
      }
      setForm((prev) => ({
        ...prev,
        category: 'SALARY',
        description: prev.description || `Salaries — ${prev.expenseDate?.slice(0, 7) || 'period'}`,
        items: list.map((emp) => {
          const salary = emp.defaultSalary != null ? String(emp.defaultSalary) : '';
          const transport = emp.defaultTransport != null ? String(emp.defaultTransport) : '';
          const communication = emp.defaultCommunication != null ? String(emp.defaultCommunication) : '';
          const total = salaryLineTotal({
            salaryAmount: salary,
            transportAmount: transport,
            communicationAmount: communication,
          });
          return {
            label: emp.fullName || '',
            employeeId: String(emp.id),
            salaryAmount: salary,
            transportAmount: transport,
            communicationAmount: communication,
            amount: total > 0 ? String(total) : salary,
          };
        }),
      }));
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setLoadingPayroll(false);
    }
  }

  function setLineField(index, field, value) {
    setForm((prev) => ({
      ...prev,
      items: prev.items.map((line, i) => {
        if (i !== index) return line;
        const next = { ...line, [field]: value };
        if (prev.category === 'SALARY' && (field === 'salaryAmount' || field === 'transportAmount' || field === 'communicationAmount')) {
          next.amount = String(salaryLineTotal(next));
        }
        return next;
      }),
    }));
  }

  function addLine() {
    setForm((prev) => ({ ...prev, items: [...prev.items, emptyLine()] }));
  }

  function removeLine(index) {
    setForm((prev) => ({
      ...prev,
      items: prev.items.length <= 1 ? prev.items : prev.items.filter((_, i) => i !== index),
    }));
  }

  async function onSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (isPettyCashForm && (isFinanceUser || isAdmin) && !form.attachmentFile && !editing?.hasAttachment) {
        setError('Attach the completed daily expenses report before submitting a petty cash request.');
        setSaving(false);
        return;
      }

      const payload = await buildExpensePayload(form, currentUserId, form.attachmentFile);
      if (payload.items.length === 0) {
        setError(
          isSimpleCategory(form.category)
            ? 'Enter a description and an amount greater than zero.'
            : 'Add at least one line item with a name and amount greater than zero.'
        );
        setSaving(false);
        return;
      }

      if (editing?.id != null) {
        await updateExpense(editing.id, payload);
      } else {
        await createExpense(payload);
      }
      setIsModalOpen(false);
      await fetchPageData();
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(row) {
    try {
      await deleteExpense(row.id);
      setDeleteTarget(null);
      await fetchPageData();
    } catch (err) {
      setError(normalizeError(err));
    }
  }

  async function handleFinanceReview(row, approved) {
    if (!approved) {
      setRejectReason('');
      setRejectTarget({ row, type: 'finance' });
      return;
    }
    setError('');
    try {
      await financeReviewExpense(row.id, { approved: true, rejectionReason: null });
      await fetchPageData();
    } catch (err) {
      setError(normalizeError(err));
    }
  }

  async function handleExsecReview(row, approved) {
    if (!approved) {
      setRejectReason('');
      setRejectTarget({ row, type: 'exsec' });
      return;
    }
    setError('');
    try {
      await exsecReviewExpense(row.id, { approved: true, rejectionReason: null });
      await fetchPageData();
    } catch (err) {
      setError(normalizeError(err));
    }
  }

  async function handleChairmanReview(row, approved) {
    if (!approved) {
      setRejectReason('');
      setRejectTarget({ row, type: 'chairman' });
      return;
    }
    setError('');
    try {
      await chairmanReviewExpense(row.id, { approved: true, rejectionReason: null });
      await fetchPageData();
    } catch (err) {
      setError(normalizeError(err));
    }
  }

  async function submitRejection(e) {
    e.preventDefault();
    if (!rejectReason.trim()) return;
    setRejecting(true);
    setError('');
    try {
      const { row, type } = rejectTarget;
      if (type === 'finance') {
        await financeReviewExpense(row.id, { approved: false, rejectionReason: rejectReason.trim() });
      } else if (type === 'exsec') {
        await exsecReviewExpense(row.id, { approved: false, rejectionReason: rejectReason.trim() });
      } else {
        await chairmanReviewExpense(row.id, { approved: false, rejectionReason: rejectReason.trim() });
      }
      setRejectTarget(null);
      setRejectReason('');
      await fetchPageData();
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setRejecting(false);
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = rows;
    if (statusFilter) {
      list = list.filter((r) => String(r.status || '').toUpperCase() === statusFilter);
    }
    if (!q) return list;
    return list.filter((r) =>
      [
        r.description,
        r.category,
        r.itemCount,
        r.currency,
        r.amount,
        r.status,
        r.staffName,
        r.financeApproverName,
        r.exsecApproverName,
        r.chairmanApproverName,
        r.rejectionReason,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [rows, query, statusFilter]);

  function getDisbursementBadge(row) {
    if (row.status !== 'APPROVED') {
      return { label: '—', tone: 'idle' };
    }
    if (row.paid) {
      return { label: 'Paid from daily expenses', tone: 'paid' };
    }
    return { label: 'Awaiting payment', tone: 'pending' };
  }

  async function handlePrintProof(expense) {
    if (!canPrintExpenseProof(expense)) return;
    setExportingProofId(expense.id);
    setError('');
    try {
      await exportExpenseProofPdf(expense, { preparerName: currentUserLabel });
    } catch {
      setError('Could not generate the expense PDF. Please try again.');
    } finally {
      setExportingProofId(null);
    }
  }

  /* ======================= Tailwind UI ======================= */

  const [deleting, setDeleting] = useState(false);

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onDelete(deleteTarget);
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  }

  const stats = useMemo(() => {
    const pending = rows.filter((r) => String(r.status || '').startsWith('PENDING'));
    const approved = rows.filter((r) => r.status === 'APPROVED');
    const awaitingPayment = approved.filter((r) => !r.paid);
    const sum = (list) => list.reduce((s, r) => s + (Number(r.amount) || 0), 0);
    return {
      total: rows.length,
      pending: pending.length,
      pendingAmount: sum(pending),
      approved: approved.length,
      approvedAmount: sum(approved),
      awaitingPayment: awaitingPayment.length,
      awaitingPaymentAmount: sum(awaitingPayment),
    };
  }, [rows]);

  const statusCounts = useMemo(() => {
    const counts = {};
    rows.forEach((r) => {
      const key = String(r.status || '').toUpperCase();
      counts[key] = (counts[key] || 0) + 1;
    });
    return counts;
  }, [rows]);

  const statusFilters = [
    { value: '', label: 'All', count: rows.length },
    { value: 'PENDING_FINANCE', label: 'Pending Finance' },
    { value: 'PENDING_EXSEC', label: `Pending ${ES_LABEL}` },
    { value: 'PENDING_CHAIRMAN', label: isChairmanUser ? 'Awaiting my approval' : 'Pending Chairman' },
    { value: 'APPROVED', label: 'Approved' },
    { value: 'REJECTED', label: 'Rejected' },
  ].map((f) => ({ ...f, count: f.count ?? statusCounts[f.value] ?? 0 }));

  const hasFilters = query.trim() !== '' || statusFilter !== '';
  const isSalaryForm = form.category === 'SALARY';
  const thClass = 'px-4 py-3 text-xs font-semibold uppercase tracking-wide text-ink-muted';

  function openActions(row) {
    setActionTarget(row);
  }

  return (
    <main
      className={cx(
        'tw w-full font-sans text-ink',
        // Embedded: fill the dashboard column under the top bar and scroll on its own.
        embedded ? 'min-h-0 min-w-0 flex-1 overflow-y-auto p-3 sm:p-5' : 'min-h-screen bg-canvas p-4 sm:p-7'
      )}
    >
      <div className="mx-auto flex max-w-[1200px] flex-col gap-5">
        {/* Header */}
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="m-0 text-2xl font-bold tracking-tight text-ink-heading">Expense requests</h2>
            <p className="m-0 mt-1 text-sm text-ink-muted">
              {isChairmanUser
                ? 'High-value requests waiting for your final approval.'
                : `Submit expenses and follow them through Finance, ${ES_LABEL} and Chairman approval.`}
            </p>
          </div>
          {canCreateOrEdit ? (
            <button type="button" className={btn('primary', 'md', 'self-start sm:self-auto')} onClick={openCreateModal}>
              <Icon name="plus" /> New request
            </button>
          ) : null}
        </header>

        {/* Stats */}
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Expense summary">
          <StatTile icon="receipt" label="All requests" value={loading ? '…' : stats.total} hint="Visible to you" />
          <StatTile
            icon="clock"
            tone="warning"
            label="In approval"
            value={loading ? '…' : stats.pending}
            hint={loading ? '' : formatRwf(stats.pendingAmount)}
          />
          <StatTile
            icon="check"
            tone="success"
            label="Approved"
            value={loading ? '…' : stats.approved}
            hint={loading ? '' : formatRwf(stats.approvedAmount)}
          />
          <StatTile
            icon="wallet"
            tone="info"
            label="Awaiting payment"
            value={loading ? '…' : stats.awaitingPayment}
            hint={loading ? '' : formatRwf(stats.awaitingPaymentAmount)}
          />
        </section>

        {error && !isModalOpen ? <Alert onDismiss={() => setError('')}>{error}</Alert> : null}

        {/* Table card */}
        <section className="overflow-hidden rounded-rma-lg border border-border bg-surface shadow-rma">
          <div className="flex flex-col gap-3 border-b border-border p-4">
            <div className="relative w-full md:max-w-md">
              <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-ink-faint">
                <Icon name="search" />
              </span>
              <input
                type="search"
                placeholder="Search by category, staff, status, amount…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search expense requests"
                className={cx(inputBase, 'h-10 pl-10 pr-3.5')}
              />
            </div>
            <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5" role="group" aria-label="Filter by status">
              {statusFilters.map((f) => {
                const active = statusFilter === f.value;
                return (
                  <button
                    key={f.value || 'all'}
                    type="button"
                    onClick={() => setStatusFilter(f.value)}
                    aria-pressed={active}
                    className={cx(
                      'inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold transition',
                      active
                        ? 'border-primary bg-primary text-white'
                        : 'border-border bg-surface text-ink-muted hover:border-border-strong hover:text-ink-heading'
                    )}
                  >
                    {f.label}
                    <span className={cx('rounded-full px-1.5 text-[10px] tabular-nums', active ? 'bg-white/20' : 'bg-canvas')}>
                      {loading ? '·' : f.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {loading ? (
            <SkeletonRows rows={6} />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={hasFilters ? 'search' : 'receipt'}
              title={hasFilters ? 'No requests match your filters' : 'No expense requests yet'}
              text={hasFilters ? 'Try a different search or status.' : 'New requests you submit or need to review will appear here.'}
              action={
                hasFilters ? (
                  <button type="button" className={btn('secondary')} onClick={() => { setQuery(''); setStatusFilter(''); }}>
                    Clear filters
                  </button>
                ) : canCreateOrEdit ? (
                  <button type="button" className={btn('primary')} onClick={openCreateModal}>
                    <Icon name="plus" /> New request
                  </button>
                ) : null
              }
            />
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-border bg-canvas">
                      <th className={cx(thClass, 'pl-5 text-left')}>Request</th>
                      <th className={cx(thClass, 'text-left')}>Submitted by</th>
                      <th className={cx(thClass, 'text-right')}>Amount</th>
                      <th className={cx(thClass, 'text-left')}>Status</th>
                      <th className={cx(thClass, 'text-left')}>Disbursement</th>
                      <th className={cx(thClass, 'pr-5 text-right')}><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((r) => {
                      const rejected = r.status === 'REJECTED';
                      return (
                        <tr
                          key={r.id}
                          className={cx(
                            'group border-b border-border transition-colors last:border-b-0',
                            rejected ? 'hover:bg-[#fdf6f6]' : 'hover:bg-[#fbfaf8]'
                          )}
                        >
                          <td className="py-3.5 pl-5 pr-4">
                            <div className="flex items-center gap-3">
                              <CategoryIcon category={r.category} muted={rejected} />
                              <div className="min-w-0">
                                <p className={cx('m-0 font-semibold', rejected ? 'text-ink-muted' : 'text-ink-heading')}>
                                  {categoryLabel(r.category) || '—'}
                                </p>
                                <p className="m-0 text-xs text-ink-muted">
                                  {formatDateShort(r.expenseDate)} · #{r.id}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3.5 text-ink">{r.staffName || '—'}</td>
                          <td className={cx('px-4 py-3.5 text-right font-semibold tabular-nums', rejected ? 'text-ink-muted line-through decoration-ink-faint' : 'text-ink-heading')}>
                            {formatExpenseAmount(r.amount, r.currency)}
                          </td>
                          <td className="px-4 py-3.5"><StatusBadge status={r.status} /></td>
                          <td className="px-4 py-3.5"><DisbursementBadge badge={getDisbursementBadge(r)} /></td>
                          <td className="py-3.5 pl-4 pr-5">
                            <div className="flex justify-end gap-0.5">
                              <IconButton icon="eye" label={`View request #${r.id}`} onClick={() => setViewTarget(r)} />
                              <IconButton icon="more" label={`Actions for request #${r.id}`} onClick={() => openActions(r)} />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile cards */}
              <ul className="m-0 list-none divide-y divide-border p-0 md:hidden">
                {filtered.map((r) => (
                  <li key={r.id} className="p-4">
                    <div className="flex items-start gap-3">
                      <CategoryIcon category={r.category} muted={r.status === 'REJECTED'} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="m-0 font-semibold text-ink-heading">{categoryLabel(r.category) || '—'}</p>
                            <p className="m-0 text-xs text-ink-muted">
                              {formatDateShort(r.expenseDate)} · #{r.id} · {r.staffName || '—'}
                            </p>
                          </div>
                          <span className="whitespace-nowrap font-bold tabular-nums text-ink-heading">
                            {formatExpenseAmount(r.amount, r.currency)}
                          </span>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <StatusBadge status={r.status} />
                          {r.status === 'APPROVED' ? <DisbursementBadge badge={getDisbursementBadge(r)} /> : null}
                        </div>
                        <div className="mt-3 flex gap-2">
                          <button type="button" className={btn('secondary', 'sm', 'flex-1')} onClick={() => setViewTarget(r)}>
                            <Icon name="eye" /> View
                          </button>
                          <button type="button" className={btn('secondary', 'sm', 'flex-1')} onClick={() => openActions(r)}>
                            <Icon name="more" /> Actions
                          </button>
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>

      {/* ======================= New / edit request ======================= */}
      <Modal open={isModalOpen && canCreateOrEdit} onClose={closeModal} labelledBy="emc-title" size="max-w-3xl">
        <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
          <ModalHeader
            id="emc-title"
            icon={editing ? 'edit' : 'receipt'}
            title={editing ? 'Update expense request' : 'New expense request'}
            subtitle={editing ? `Request #${editing.id}` : 'Fill in the details below and submit it for approval.'}
            onClose={closeModal}
          />
          <ModalBody className="space-y-6">
            {error ? <Alert>{error}</Alert> : null}

            {/* Category */}
            <div>
              <SectionLabel>Category</SectionLabel>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Category">
                {categoryOptions.map((c) => {
                  const active = form.category === c;
                  return (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => onFieldChange({ target: { name: 'category', value: c } })}
                      disabled={saving}
                      className={cx(
                        'flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm font-semibold transition',
                        'focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/20',
                        active
                          ? 'border-primary bg-primary-soft text-primary-hover shadow-sm'
                          : 'border-border bg-surface text-ink-heading hover:border-border-strong hover:bg-canvas'
                      )}
                    >
                      <span
                        className={cx(
                          'grid h-7 w-7 shrink-0 place-items-center rounded-lg',
                          active ? 'bg-primary text-white' : 'bg-canvas text-ink-muted'
                        )}
                      >
                        <Icon name={CATEGORY_ICONS[c] || 'receipt'} className="h-3.5 w-3.5" />
                      </span>
                      <span className="truncate">{categoryLabel(c)}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Expense date" required>
                <input
                  type="date"
                  name="expenseDate"
                  value={form.expenseDate}
                  onChange={onFieldChange}
                  required
                  className={inputMd}
                />
              </Field>
              {isSimpleForm ? (
                <Field label="Amount" required hint={`One total for ${categoryLabel(form.category).toLowerCase()} — no line items needed.`}>
                  <MoneyInput
                    min="0.01"
                    step="0.01"
                    value={form.items[0]?.amount ?? ''}
                    onChange={(e) => setLineField(0, 'amount', e.target.value)}
                    required
                  />
                </Field>
              ) : null}
            </div>

            {/* Line items */}
            {!isSimpleForm ? (
              <div>
                <SectionLabel
                  action={
                    <div className="flex gap-2">
                      {isSalaryForm ? (
                        <button type="button" className={btn('secondary', 'sm')} onClick={loadPayrollLines} disabled={loadingPayroll || saving}>
                          {loadingPayroll ? <Spinner className="h-3.5 w-3.5 border-ink-faint/40 border-t-primary" /> : <Icon name="users" />}
                          {loadingPayroll ? 'Loading…' : 'Load employees'}
                        </button>
                      ) : null}
                      <button type="button" className={btn('soft', 'sm')} onClick={addLine} disabled={saving}>
                        <Icon name="plus" /> Add line
                      </button>
                    </div>
                  }
                >
                  {isSalaryForm ? 'Payroll lines' : 'Line items'}
                </SectionLabel>

                <div className="overflow-hidden rounded-rma border border-border">
                  <div className="overflow-x-auto">
                    <table className={cx('w-full border-collapse text-sm', isSalaryForm ? 'min-w-[760px]' : 'min-w-[420px]')}>
                      <thead>
                        <tr className="border-b border-border bg-canvas">
                          <th className="w-10 px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-ink-muted">#</th>
                          <th className="px-2 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-ink-muted">
                            {isSalaryForm ? 'Employee' : 'Item'}
                          </th>
                          {isSalaryForm ? (
                            <>
                              <th className="w-32 px-2 py-2.5 text-right text-xs font-semibold uppercase tracking-wide text-ink-muted">Salary</th>
                              <th className="w-28 px-2 py-2.5 text-right text-xs font-semibold uppercase tracking-wide text-ink-muted">Transport</th>
                              <th className="w-28 px-2 py-2.5 text-right text-xs font-semibold uppercase tracking-wide text-ink-muted">Comm.</th>
                              <th className="w-32 px-2 py-2.5 text-right text-xs font-semibold uppercase tracking-wide text-ink-muted">Total</th>
                            </>
                          ) : (
                            <th className="w-44 px-2 py-2.5 text-right text-xs font-semibold uppercase tracking-wide text-ink-muted">Amount</th>
                          )}
                          <th className="w-12 px-2 py-2.5"><span className="sr-only">Remove</span></th>
                        </tr>
                      </thead>
                      <tbody>
                        {form.items.map((line, index) => (
                          <tr key={`line-${index}`} className="border-b border-border">
                            <td className="px-3 py-2 text-sm font-semibold text-ink-faint">{index + 1}</td>
                            <td className="px-2 py-2">
                              <input
                                className={cx(inputBase, 'h-10 px-3')}
                                value={line.label}
                                onChange={(e) => setLineField(index, 'label', e.target.value)}
                                placeholder={isSalaryForm ? 'Employee name' : 'e.g. Water, Milk'}
                                maxLength={200}
                                required
                                aria-label={`${isSalaryForm ? 'Employee' : 'Item'} ${index + 1}`}
                              />
                            </td>
                            {isSalaryForm ? (
                              <>
                                <td className="px-2 py-2">
                                  <CellMoney value={line.salaryAmount} onChange={(v) => setLineField(index, 'salaryAmount', v)} min="0" placeholder="Base" required label={`Salary ${index + 1}`} />
                                </td>
                                <td className="px-2 py-2">
                                  <CellMoney value={line.transportAmount} onChange={(v) => setLineField(index, 'transportAmount', v)} min="0" label={`Transport ${index + 1}`} />
                                </td>
                                <td className="px-2 py-2">
                                  <CellMoney value={line.communicationAmount} onChange={(v) => setLineField(index, 'communicationAmount', v)} min="0" label={`Communication ${index + 1}`} />
                                </td>
                                <td className="whitespace-nowrap px-2 py-2 text-right font-semibold tabular-nums text-ink-heading">
                                  {formatRwf(salaryLineTotal(line))}
                                </td>
                              </>
                            ) : (
                              <td className="px-2 py-2">
                                <CellMoney value={line.amount} onChange={(v) => setLineField(index, 'amount', v)} min="0.01" required label={`Amount ${index + 1}`} />
                              </td>
                            )}
                            <td className="px-2 py-2 text-center">
                              <IconButton
                                icon="trash"
                                tone="danger"
                                label={`Remove line ${index + 1}`}
                                onClick={() => removeLine(index)}
                                disabled={form.items.length <= 1 || saving}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="bg-primary-soft">
                          <td colSpan={isSalaryForm ? 5 : 2} className="px-3 py-3 text-right text-sm font-semibold text-primary-hover">
                            Total
                          </td>
                          <td className="whitespace-nowrap px-2 py-3 text-right text-base font-bold tabular-nums text-primary-hover">
                            {formatRwf(lineTotal)}
                          </td>
                          <td />
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              </div>
            ) : null}

            {/* Description */}
            <Field label="Description" required>
              <textarea
                name="description"
                value={form.description}
                onChange={onFieldChange}
                maxLength={500}
                rows={3}
                required
                className={textareaMd}
                placeholder={
                  isPettyCashForm
                    ? 'Explain why the petty cash float needs replenishment…'
                    : 'Briefly describe the purpose of this expense…'
                }
              />
              <span className="mt-1 block text-right text-xs tabular-nums text-ink-faint">{form.description.length} / 500</span>
            </Field>

            {/* Petty cash report (finance / admin) */}
            {isPettyCashForm && (isFinanceUser || isAdmin) ? (
              <div className="rounded-rma border border-primary-border p-4 ring-1 ring-inset ring-primary-border">
                <div className="mb-4 flex items-start gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary">
                    <Icon name="file" />
                  </span>
                  <div>
                    <p className="m-0 text-sm font-semibold text-ink-heading">
                      Daily expenses report <span className="text-danger">*</span>
                    </p>
                    <p className="m-0 mt-0.5 text-xs text-ink-muted">
                      Generate or upload the completed report for {ES_LABEL} and Chairman review.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Report period from">
                    <input
                      type="date"
                      className={inputMd}
                      value={form.reportDateFrom}
                      onChange={(e) => setForm((prev) => ({ ...prev, reportDateFrom: e.target.value }))}
                      disabled={saving || generatingReport}
                    />
                  </Field>
                  <Field label="Report period to">
                    <input
                      type="date"
                      className={inputMd}
                      min={form.reportDateFrom || undefined}
                      value={form.reportDateTo}
                      onChange={(e) => setForm((prev) => ({ ...prev, reportDateTo: e.target.value }))}
                      disabled={saving || generatingReport}
                    />
                  </Field>
                </div>
                <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                  <button
                    type="button"
                    className={btn('secondary', 'md', 'flex-1')}
                    onClick={generatePettyCashReport}
                    disabled={saving || generatingReport}
                  >
                    {generatingReport ? <Spinner className="h-4 w-4 border-ink-faint/40 border-t-primary" /> : <Icon name="list" />}
                    {generatingReport ? 'Generating…' : 'Generate from ledger'}
                  </button>
                  <label className={btn('secondary', 'md', 'flex-1')}>
                    <Icon name="upload" /> Upload PDF
                    <input
                      type="file"
                      accept="application/pdf,.pdf"
                      hidden
                      onChange={onAttachmentPick}
                      disabled={saving || generatingReport}
                    />
                  </label>
                </div>
                <div className="mt-3">
                  {form.attachmentFile ? (
                    <Badge tone="success" icon="tick">Attached: {form.attachmentFile.name}</Badge>
                  ) : editing?.hasAttachment ? (
                    <p className="m-0 text-xs text-ink-muted">
                      Current report: <strong className="text-ink-heading">{editing.attachmentFileName || 'daily-expenses-report.pdf'}</strong>
                      {' · '}upload a new file to replace it
                    </p>
                  ) : (
                    <Badge tone="warning" icon="alert">No report attached yet</Badge>
                  )}
                </div>
              </div>
            ) : null}

            {/* Submitter + workflow */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
              <div className="flex items-center gap-3 rounded-rma border border-border bg-canvas px-4 py-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-white">
                  {initialsOf(currentUserLabel)}
                </span>
                <div className="min-w-0">
                  <p className="m-0 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Submitting as</p>
                  <p className="m-0 truncate text-sm font-semibold text-ink-heading">{currentUserLabel}</p>
                  <p className="m-0 text-xs text-ink-muted">{formatRoleLabel(currentRole)}</p>
                </div>
              </div>
              <div className="rounded-rma border border-border bg-canvas px-4 py-3">
                <p className="m-0 mb-2 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Approval route</p>
                <ol className="m-0 flex list-none flex-wrap items-center gap-1.5 p-0">
                  {(isFinanceUser || isAdmin
                    ? [`${ES_LABEL} review`, 'Chairman review']
                    : ['Finance review', `${ES_LABEL} review`, 'Chairman review']
                  ).map((step, i, all) => (
                    <li key={step} className="flex items-center gap-1.5">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-2.5 py-1 text-xs font-semibold text-ink-heading shadow-sm">
                        <span className="grid h-4 w-4 place-items-center rounded-full bg-primary text-[10px] text-white">{i + 1}</span>
                        {step}
                      </span>
                      {i < all.length - 1 ? <Icon name="chevron" className="h-3 w-3 text-ink-faint" /> : null}
                    </li>
                  ))}
                </ol>
                <p className="m-0 mt-2 text-xs text-ink-muted">Chairman review applies to high-value requests only.</p>
              </div>
            </div>
          </ModalBody>
          <ModalFooter className="sm:items-center sm:justify-between">
            <span className="hidden text-sm text-ink-muted sm:block">
              Total <strong className="ml-1 tabular-nums text-ink-heading">{formatRwf(lineTotal)}</strong>
            </span>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <button type="button" className={btn('secondary')} onClick={closeModal} disabled={saving}>Cancel</button>
              <button type="submit" className={btn('primary')} disabled={saving}>
                {saving ? <Spinner /> : <Icon name="tick" />}
                {saving ? 'Saving…' : editing ? 'Update request' : 'Submit request'}
              </button>
            </div>
          </ModalFooter>
        </form>
      </Modal>

      {/* ======================= Delete ======================= */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        busy={deleting}
        title="Delete expense request?"
        message={deleteTarget ? `Request #${deleteTarget.id} (${categoryLabel(deleteTarget.category)}, ${formatExpenseAmount(deleteTarget.amount, deleteTarget.currency)}) will be permanently removed.` : ''}
        confirmLabel="Yes, delete"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />

      {/* ======================= Row actions ======================= */}
      <Modal open={Boolean(actionTarget)} onClose={() => setActionTarget(null)} labelledBy="act-title" size="max-w-lg">
        {actionTarget ? (() => {
          const row = actionTarget;
          const canEditRow = canEditOwnExpense(row);
          const canDeleteRow = canDeleteOwnExpense(row);
          const canFinanceReviewRow = canFinance && row.status === 'PENDING_FINANCE';
          const canExsecReviewRow = canExsec && row.status === 'PENDING_EXSEC' && Number(row.staffId) !== currentUserId;
          const canChairmanReviewRow = canChairman && row.status === 'PENDING_CHAIRMAN';
          const needsChairman = requiresChairmanApproval(row.amount);
          const canPrintProof = canPrintExpenseProof(row);
          const printingProof = exportingProofId === row.id;
          const hasReportAttachment = Boolean(row.hasAttachment);
          const downloadingAttachment = downloadingAttachmentId === row.id;
          const close = () => setActionTarget(null);

          const review = canFinanceReviewRow
            ? {
                title: 'Finance review',
                badge: 'Awaiting your review',
                approveText: 'Forward to executive review',
                onApprove: () => handleFinanceReview(row, true),
                onReject: () => handleFinanceReview(row, false),
              }
            : canExsecReviewRow
              ? {
                  title: `${ES_LABEL} review`,
                  badge: needsChairman ? 'Chairman approval required next' : 'Final approval',
                  approveText: needsChairman ? 'Forward to Chairman for final approval' : 'Grant final approval',
                  onApprove: () => handleExsecReview(row, true),
                  onReject: () => handleExsecReview(row, false),
                }
              : canChairmanReviewRow
                ? {
                    title: 'Chairman review',
                    badge: 'Final approval',
                    approveText: 'Grant final approval for this high-value request',
                    onApprove: () => handleChairmanReview(row, true),
                    onReject: () => handleChairmanReview(row, false),
                  }
                : null;

          return (
            <>
              <ModalHeader
                id="act-title"
                icon={CATEGORY_ICONS[row.category] || 'receipt'}
                title={categoryLabel(row.category) || 'Request'}
                subtitle={`${formatDateShort(row.expenseDate)} · Ref #${row.id} · ${row.staffName || '—'}`}
                onClose={close}
              />
              <ModalBody>
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-rma bg-canvas px-4 py-3">
                  <span className="text-xl font-bold tabular-nums text-ink-heading">{formatExpenseAmount(row.amount, row.currency)}</span>
                  <div className="flex flex-wrap gap-1.5">
                    <StatusBadge status={row.status} />
                    {row.status === 'APPROVED' ? <DisbursementBadge badge={getDisbursementBadge(row)} /> : null}
                  </div>
                </div>

                {review ? (
                  <div className="rounded-rma border border-warning-border bg-warning-bg p-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <p className="m-0 text-sm font-bold text-ink-heading">{review.title}</p>
                      <Badge tone="warning">{review.badge}</Badge>
                    </div>
                    <p className="m-0 mb-3 text-xs text-ink-muted">Approve: {review.approveText}.</p>
                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" className={btn('dangerGhost')} onClick={() => { review.onReject(); close(); }}>
                        <Icon name="close" /> Reject
                      </button>
                      <button type="button" className={btn('primary')} onClick={() => { review.onApprove(); close(); }}>
                        <Icon name="tick" /> Approve
                      </button>
                    </div>
                  </div>
                ) : null}

                <div className="space-y-2">
                  <ActionItem icon="eye" title="View request" text="Open the full expense details" onClick={() => { setViewTarget(row); close(); }} />
                  {canEditRow ? (
                    <ActionItem icon="edit" title="Edit request" text="Update the details of this request" onClick={() => { openEditModal(row); close(); }} />
                  ) : null}
                  {hasReportAttachment ? (
                    <ActionItem
                      icon="download"
                      title={downloadingAttachment ? 'Downloading…' : 'Download attached report'}
                      text={row.attachmentFileName || 'Daily expenses PDF for review'}
                      onClick={() => handleDownloadAttachment(row)}
                      disabled={downloadingAttachment}
                    />
                  ) : null}
                  {canPrintProof ? (
                    <ActionItem
                      icon="file"
                      title={printingProof ? 'Generating PDF…' : 'Download approval PDF'}
                      text="Official record after full approval"
                      onClick={() => handlePrintProof(row)}
                      disabled={printingProof}
                    />
                  ) : null}
                  {canDeleteRow ? (
                    <ActionItem icon="trash" tone="danger" title="Delete request" text="Permanently remove this request" onClick={() => { setDeleteTarget(row); close(); }} />
                  ) : null}
                </div>
                {!review && !canEditRow && !canDeleteRow && !hasReportAttachment && !canPrintProof ? (
                  <p className="m-0 text-center text-xs text-ink-muted">No further actions are available for this request.</p>
                ) : null}
              </ModalBody>
              <ModalFooter>
                <button type="button" className={btn('secondary')} onClick={close}>Close</button>
              </ModalFooter>
            </>
          );
        })() : null}
      </Modal>

      {/* ======================= View request ======================= */}
      <Modal open={Boolean(viewTarget)} onClose={() => setViewTarget(null)} labelledBy="exp-view-title" size="max-w-3xl">
        {viewTarget ? (() => {
          const v = viewTarget;
          const disbursement = getDisbursementBadge(v);
          const rejectionReason = String(v.rejectionReason || '').trim();
          const itemList = Array.isArray(v.items) ? v.items : [];
          const itemCount = v.itemCount != null ? v.itemCount : itemList.length;
          const isSalary = v.category === 'SALARY';

          const financeState = v.financeApprovedAt ? 'done' : v.status === 'PENDING_FINANCE' ? 'pending' : 'idle';
          const financeText = v.financeApprovedAt
            ? `Approved by ${v.financeApproverName || 'Finance'}`
            : v.status === 'PENDING_FINANCE'
              ? 'Awaiting review'
              : v.status === 'REJECTED' && !v.financeApprovedAt
                ? 'Not completed'
                : 'Not required yet';

          const exsecState = v.exsecApprovedAt ? 'done' : v.financeApprovedAt && v.status === 'PENDING_EXSEC' ? 'pending' : 'idle';
          const exsecText = v.exsecApprovedAt
            ? `Approved by ${v.exsecApproverName || ES_LABEL}`
            : v.financeApprovedAt && v.status === 'PENDING_EXSEC'
              ? 'Awaiting review'
              : 'Not required yet';

          const needsChairmanStep = requiresChairmanApproval(v.amount);
          const chairmanState = !needsChairmanStep
            ? null
            : v.chairmanApprovedAt
              ? 'done'
              : v.status === 'PENDING_CHAIRMAN'
                ? 'pending'
                : v.status === 'REJECTED' && v.exsecApprovedAt && !v.chairmanApprovedAt
                  ? 'rejected'
                  : 'idle';
          const chairmanText = !needsChairmanStep
            ? null
            : v.chairmanApprovedAt
              ? `Approved by ${v.chairmanApproverName || 'Chairman'}`
              : v.status === 'PENDING_CHAIRMAN'
                ? 'Awaiting review'
                : v.status === 'REJECTED' && v.exsecApprovedAt && !v.chairmanApprovedAt
                  ? 'Declined at this stage'
                  : v.exsecApprovedAt
                    ? 'Upcoming'
                    : `Required after ${ES_LABEL} approval`;

          const steps = [
            { title: 'Finance review', state: financeState, text: financeText },
            { title: `${ES_LABEL} review`, state: exsecState, text: exsecText },
            ...(needsChairmanStep ? [{ title: 'Chairman review', state: chairmanState, text: chairmanText }] : []),
            ...(v.status === 'REJECTED'
              ? [{ title: 'Rejection reason', state: 'rejected', text: rejectionReason || 'No reason recorded.' }]
              : []),
          ];

          return (
            <>
              <ModalHeader
                id="exp-view-title"
                icon={CATEGORY_ICONS[v.category] || 'receipt'}
                title={categoryLabel(v.category) || 'Expense'}
                subtitle={`${formatDateShort(v.expenseDate)} · Ref #${v.id}`}
                onClose={() => setViewTarget(null)}
                aside={
                  <div className="hidden text-right sm:block">
                    <p className="m-0 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Total amount</p>
                    <p className="m-0 text-xl font-bold tabular-nums text-ink-heading">{formatExpenseAmount(v.amount, v.currency)}</p>
                    <p className="m-0 text-[11px] text-ink-faint">{v.currency ? normalizeCurrencyCode(v.currency) : 'Rwf'}</p>
                  </div>
                }
              />
              <ModalBody className="space-y-6">
                <p className="m-0 text-2xl font-bold tabular-nums text-ink-heading sm:hidden">{formatExpenseAmount(v.amount, v.currency)}</p>

                <dl className="m-0 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[
                    { label: 'Submitted by', value: v.staffName || '—' },
                    { label: 'Status', value: <StatusBadge status={v.status} /> },
                    { label: 'Disbursement', value: v.status === 'APPROVED' ? <DisbursementBadge badge={disbursement} /> : '—' },
                    { label: 'Line items', value: itemCount },
                  ].map((s) => (
                    <div key={s.label} className="rounded-rma border border-border px-3.5 py-3">
                      <dt className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">{s.label}</dt>
                      <dd className="m-0 mt-1 text-sm font-semibold text-ink-heading">{s.value}</dd>
                    </div>
                  ))}
                </dl>

                <div>
                  <SectionLabel>Description</SectionLabel>
                  <p className={cx('m-0 whitespace-pre-wrap rounded-rma bg-canvas px-4 py-3 text-sm', v.description?.trim() ? 'text-ink-heading' : 'italic text-ink-faint')}>
                    {v.description?.trim() || 'No description provided.'}
                  </p>
                </div>

                {v.hasAttachment ? (
                  <div className="flex flex-col gap-3 rounded-rma border border-border p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-3">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary"><Icon name="file" /></span>
                      <div className="min-w-0">
                        <p className="m-0 text-sm font-semibold text-ink-heading">{v.attachmentFileName || 'Attached report'}</p>
                        <p className="m-0 text-xs text-ink-muted">Daily expenses report for {ES_LABEL} and Chairman review</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      className={btn('secondary', 'sm')}
                      onClick={() => handleDownloadAttachment(v)}
                      disabled={downloadingAttachmentId === v.id}
                    >
                      <Icon name="download" /> {downloadingAttachmentId === v.id ? 'Downloading…' : 'Download'}
                    </button>
                  </div>
                ) : null}

                <div>
                  <SectionLabel>Approval workflow</SectionLabel>
                  <ol className="m-0 list-none space-y-0 p-0">
                    {steps.map((s, i) => (
                      <WorkflowStep key={s.title} step={s} last={i === steps.length - 1} />
                    ))}
                  </ol>
                </div>

                <div>
                  <SectionLabel action={<span className="text-xs text-ink-muted">{itemCount} item{itemCount === 1 ? '' : 's'}</span>}>
                    Line items
                  </SectionLabel>
                  <div className="overflow-x-auto rounded-rma border border-border">
                    <table className={cx('w-full border-collapse text-sm', isSalary ? 'min-w-[620px]' : '')}>
                      <thead>
                        <tr className="border-b border-border bg-canvas">
                          <th className="w-10 px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-ink-muted">#</th>
                          <th className="px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-ink-muted">{isSalary ? 'Employee' : 'Description'}</th>
                          {isSalary ? (
                            <>
                              <th className="px-4 py-2.5 text-right text-xs font-semibold uppercase tracking-wide text-ink-muted">Salary</th>
                              <th className="px-4 py-2.5 text-right text-xs font-semibold uppercase tracking-wide text-ink-muted">Transport</th>
                              <th className="px-4 py-2.5 text-right text-xs font-semibold uppercase tracking-wide text-ink-muted">Comm.</th>
                            </>
                          ) : null}
                          <th className="px-4 py-2.5 text-right text-xs font-semibold uppercase tracking-wide text-ink-muted">{isSalary ? 'Total' : 'Amount'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {itemList.length === 0 ? (
                          <tr>
                            <td colSpan={isSalary ? 6 : 3} className="px-4 py-6 text-center text-sm italic text-ink-faint">No line items recorded.</td>
                          </tr>
                        ) : (
                          itemList.map((item, idx) => {
                            const comm = Number(item.communicationAmount) || 0;
                            const transport = Number(item.transportAmount) || 0;
                            const total = Number(item.amount) || 0;
                            const salary = total - comm - transport;
                            return (
                              <tr key={item.id ?? idx} className="border-b border-border">
                                <td className="px-4 py-2.5 text-ink-faint">{idx + 1}</td>
                                <td className="whitespace-normal px-4 py-2.5 text-ink-heading">{item.employeeName || item.label || '—'}</td>
                                {isSalary ? (
                                  <>
                                    <td className="px-4 py-2.5 text-right tabular-nums">{formatExpenseAmount(salary, v.currency)}</td>
                                    <td className="px-4 py-2.5 text-right tabular-nums">{formatExpenseAmount(transport, v.currency)}</td>
                                    <td className="px-4 py-2.5 text-right tabular-nums">{formatExpenseAmount(comm, v.currency)}</td>
                                    <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{formatExpenseAmount(total, v.currency)}</td>
                                  </>
                                ) : (
                                  <td className="px-4 py-2.5 text-right tabular-nums">{formatExpenseAmount(item.amount, v.currency)}</td>
                                )}
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                      <tfoot>
                        <tr className="bg-canvas">
                          <td colSpan={isSalary ? 5 : 2} className="px-4 py-2.5 text-right font-semibold text-ink-heading">Total</td>
                          <td className="px-4 py-2.5 text-right font-bold tabular-nums text-ink-heading">{formatExpenseAmount(v.amount, v.currency)}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              </ModalBody>
              <ModalFooter>
                {canPrintExpenseProof(v) ? (
                  <button type="button" className={btn('secondary')} onClick={() => handlePrintProof(v)} disabled={exportingProofId === v.id}>
                    <Icon name="file" /> {exportingProofId === v.id ? 'Generating PDF…' : 'Download approval PDF'}
                  </button>
                ) : null}
                <button type="button" className={btn('primary')} onClick={() => setViewTarget(null)}>Close</button>
              </ModalFooter>
            </>
          );
        })() : null}
      </Modal>

      {/* ======================= Reject ======================= */}
      <Modal open={Boolean(rejectTarget)} onClose={() => !rejecting && setRejectTarget(null)} labelledBy="rej-title" size="max-w-md">
        {rejectTarget ? (
          <form onSubmit={submitRejection} className="flex min-h-0 flex-1 flex-col">
            <ModalHeader
              id="rej-title"
              icon="alert"
              tone="danger"
              title="Reject expense request"
              subtitle={
                rejectTarget.type === 'finance'
                  ? 'Finance review'
                  : rejectTarget.type === 'exsec'
                    ? `${ES_LABEL} review`
                    : 'Chairman review'
              }
              onClose={() => !rejecting && setRejectTarget(null)}
            />
            <ModalBody>
              {error ? <Alert>{error}</Alert> : null}
              <div className="rounded-rma border border-border bg-canvas px-4 py-2">
                <SummaryRow label="Category" value={categoryLabel(rejectTarget.row.category)} />
                <SummaryRow label="Submitted by" value={rejectTarget.row.staffName || '—'} />
                <SummaryRow label="Amount" value={formatExpenseAmount(rejectTarget.row.amount, rejectTarget.row.currency)} strong />
              </div>
              <Field label="Reason for rejection" required>
                <textarea
                  className={textareaMd}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Explain why this expense is being rejected…"
                  rows={4}
                  maxLength={500}
                  required
                  disabled={rejecting}
                  autoFocus
                />
                <span className="mt-1 block text-right text-xs tabular-nums text-ink-faint">{rejectReason.length} / 500</span>
              </Field>
              <p className="m-0 text-xs text-ink-muted">The requester will see this reason on their request.</p>
            </ModalBody>
            <ModalFooter>
              <button type="button" className={btn('secondary')} onClick={() => setRejectTarget(null)} disabled={rejecting}>Cancel</button>
              <button type="submit" className={btn('danger')} disabled={rejecting || !rejectReason.trim()}>
                {rejecting ? <Spinner /> : <Icon name="close" />}
                {rejecting ? 'Rejecting…' : 'Confirm rejection'}
              </button>
            </ModalFooter>
          </form>
        ) : null}
      </Modal>
    </main>
  );
}

/* ======================= presentational helpers ======================= */

const CATEGORY_ICONS = {
  TRANSPORT: 'truck',
  INTERNET: 'wifi',
  UTILITIES: 'bolt',
  MAINTENANCE: 'tool',
  SALARY: 'users',
  PETTY_CASH: 'wallet',
  FUND: 'bank',
  OTHER: 'receipt',
};

function initialsOf(name) {
  return (
    String(name || '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join('') || '?'
  );
}

function CategoryIcon({ category, muted = false }) {
  return (
    <span
      className={cx(
        'grid h-9 w-9 shrink-0 place-items-center rounded-xl',
        muted ? 'bg-canvas text-ink-faint' : 'bg-primary-soft text-primary'
      )}
      aria-hidden="true"
    >
      <Icon name={CATEGORY_ICONS[category] || 'receipt'} />
    </span>
  );
}

const STATUS_TONES = {
  PENDING_FINANCE: { tone: 'warning', icon: 'clock' },
  PENDING_EXSEC: { tone: 'warning', icon: 'clock' },
  PENDING_CHAIRMAN: { tone: 'primary', icon: 'clock' },
  APPROVED: { tone: 'success', icon: 'tick' },
  REJECTED: { tone: 'danger', icon: 'close' },
};

function StatusBadge({ status }) {
  const key = String(status || '').toUpperCase();
  const s = STATUS_TONES[key] || { tone: 'neutral' };
  return (
    <Badge tone={s.tone} icon={s.icon}>
      {formatStatusLabel(status)}
    </Badge>
  );
}

function DisbursementBadge({ badge }) {
  if (badge.tone === 'idle') return <span className="text-ink-faint">—</span>;
  if (badge.tone === 'paid') return <Badge tone="success" icon="wallet">Paid</Badge>;
  return <Badge tone="warning" dot>{badge.label}</Badge>;
}

function StatTile({ icon, label, value, hint, tone = 'primary' }) {
  const tones = {
    primary: 'bg-primary-soft text-primary',
    success: 'bg-success-bg text-success',
    warning: 'bg-warning-bg text-warning',
    info: 'bg-[#eef4fb] text-[#2f6fb0]',
  };
  return (
    <div className="flex items-center gap-4 rounded-rma border border-border bg-surface p-4 shadow-rma">
      <span className={cx('grid h-11 w-11 shrink-0 place-items-center rounded-xl', tones[tone])}>
        <Icon name={icon} className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <p className="m-0 text-xs font-semibold uppercase tracking-wide text-ink-muted">{label}</p>
        <p className="m-0 mt-0.5 text-xl font-bold tabular-nums text-ink-heading">{value}</p>
        {hint ? <p className="m-0 truncate text-xs tabular-nums text-ink-muted">{hint}</p> : null}
      </div>
    </div>
  );
}

/** Compact money input used inside line-item tables. */
function CellMoney({ value, onChange, min = '0', placeholder = '0', required = false, label }) {
  return (
    <input
      type="number"
      inputMode="decimal"
      min={min}
      step="0.01"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      required={required}
      aria-label={label}
      className={cx(inputBase, 'h-10 px-3 text-right tabular-nums')}
    />
  );
}

function ActionItem({ icon, title, text, onClick, tone = 'default', disabled = false }) {
  const danger = tone === 'danger';
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cx(
        'flex w-full cursor-pointer items-center gap-3 rounded-rma border bg-surface px-3.5 py-3 text-left transition',
        'focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/20 disabled:cursor-wait disabled:opacity-60',
        danger ? 'border-border hover:border-danger-border hover:bg-danger-bg' : 'border-border hover:border-primary-border hover:bg-[#fafdfc]'
      )}
    >
      <span className={cx('grid h-9 w-9 shrink-0 place-items-center rounded-lg', danger ? 'bg-danger-bg text-danger' : 'bg-primary-soft text-primary')}>
        <Icon name={icon} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cx('block text-sm font-semibold', danger ? 'text-danger' : 'text-ink-heading')}>{title}</span>
        <span className="block truncate text-xs text-ink-muted">{text}</span>
      </span>
      <Icon name="chevron" className="h-4 w-4 text-ink-faint" />
    </button>
  );
}

const STEP_STYLES = {
  done: { dot: 'bg-success text-white', icon: 'tick', badge: 'success', line: 'bg-success' },
  pending: { dot: 'bg-warning text-white', icon: 'clock', badge: 'warning', line: 'bg-border' },
  idle: { dot: 'bg-canvas text-ink-faint ring-1 ring-inset ring-border-strong', icon: null, badge: 'neutral', line: 'bg-border' },
  rejected: { dot: 'bg-danger text-white', icon: 'close', badge: 'danger', line: 'bg-border' },
};

function WorkflowStep({ step, last }) {
  const s = STEP_STYLES[step.state] || STEP_STYLES.idle;
  return (
    <li className="relative flex gap-3 pb-4 last:pb-0">
      {!last ? <span className={cx('absolute left-[13px] top-7 h-[calc(100%-1.75rem)] w-0.5', s.line)} aria-hidden="true" /> : null}
      <span className={cx('relative z-[1] grid h-7 w-7 shrink-0 place-items-center rounded-full', s.dot)} aria-hidden="true">
        {s.icon ? <Icon name={s.icon} className="h-3.5 w-3.5" strokeWidth={2.6} /> : <span className="h-1.5 w-1.5 rounded-full bg-ink-faint" />}
      </span>
      <div className="min-w-0 flex-1 pt-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-ink-heading">{step.title}</span>
          <Badge tone={s.badge}>{APPROVAL_STEP_STATUS_LABEL[step.state]}</Badge>
        </div>
        <p className="m-0 mt-0.5 whitespace-pre-wrap text-sm text-ink-muted">{step.text}</p>
      </div>
    </li>
  );
}
