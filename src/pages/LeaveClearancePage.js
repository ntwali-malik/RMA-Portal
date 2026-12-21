import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { clearStoredToken } from '../auth/authStorage';
import { ApiError } from '../services/userService';
import {
  createLeaveClearance,
  deleteLeaveClearance,
  listLeaveClearances,
  reviewLeaveClearance,
  updateLeaveClearance,
} from '../services/leaveClearanceService';
import PdfViewerModal from '../components/PdfViewerModal';
import FeedbackModal from '../components/FeedbackModal';
import { useFeedbackModal } from '../hooks/useFeedbackModal';
import {
  LEAVE_TYPE_LABELS,
  computeLeaveDays,
  downloadLeaveClearanceFormPdf,
  formatLeaveType,
  generateLeaveClearancePdf,
} from '../utils/leaveClearancePdf';
import {
  Alert,
  Badge,
  ConfirmDialog,
  EmptyState,
  Field,
  Icon,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  SkeletonRows,
  Spinner,
  btn,
  cx,
  inputBase,
  inputMd,
  textareaMd,
} from '../components/ui/tw';

/* Styled with Tailwind — shared pieces live in components/ui/tw.js. */

const LEAVE_TYPE_OPTIONS = Object.entries(LEAVE_TYPE_LABELS).map(([value, label]) => ({ value, label }));

const STATUS_FILTERS = [
  { id: 'ALL', label: 'All' },
  { id: 'PENDING', label: 'Pending review' },
  { id: 'APPROVED', label: 'Approved' },
  { id: 'REJECTED', label: 'Returned' },
];

const STATUS_META = {
  PENDING: { tone: 'warning', icon: 'clock' },
  APPROVED: { tone: 'success', icon: 'tick' },
  REJECTED: { tone: 'danger', icon: 'back' },
};

function formatSubmittedAt(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDate(value) {
  if (!value) return '—';
  const d = new Date(`${String(value).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 10);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatShortDate(value) {
  if (!value) return '—';
  const d = new Date(`${String(value).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 10);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

function formatPersonName(name) {
  if (!name) return '—';
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
}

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

function formatStatus(status) {
  const key = String(status || '').trim().toUpperCase();
  if (key === 'PENDING') return 'Pending review';
  if (key === 'APPROVED') return 'Approved';
  if (key === 'REJECTED') return 'Returned';
  return key.replace(/_/g, ' ') || '—';
}

function formatStatusShort(status) {
  const key = String(status || '').trim().toUpperCase();
  if (key === 'PENDING') return 'Pending';
  if (key === 'APPROVED') return 'Approved';
  if (key === 'REJECTED') return 'Returned';
  return key.replace(/_/g, ' ') || '—';
}

function daysLabel(days) {
  if (days == null || days === '' || Number(days) < 1) return '—';
  return `${days} ${Number(days) === 1 ? 'day' : 'days'}`;
}

function getKigaliTodayIso() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Kigali',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

/** Where an approved leave stands today: upcoming / on leave / back at work. */
function leavePhase(request, todayIso) {
  if (request.status !== 'APPROVED' || !request.startDate || !request.endDate) return null;
  const start = String(request.startDate).slice(0, 10);
  const end = String(request.endDate).slice(0, 10);
  if (todayIso < start) return { label: 'Upcoming', tone: 'primary' };
  if (todayIso > end) return { label: 'Completed', tone: 'neutral' };
  return { label: 'On leave', tone: 'success' };
}

function normalizeError(error) {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Your session expired. Please sign in again.';
    if (error.status === 403) return 'You do not have permission to manage leave clearance requests.';
    if (typeof error.body === 'string' && error.body) return error.body;
    if (error.body && typeof error.body === 'object') {
      if (typeof error.body.error === 'string' && error.body.error) return error.body.error;
      if (typeof error.body.message === 'string' && error.body.message) return error.body.message;
    }
    return error.message || 'Request failed';
  }
  return 'Unexpected error. Please try again.';
}

function buildEmptyForm(currentUser) {
  const first = currentUser?.firstName?.trim() || '';
  const last = currentUser?.lastName?.trim() || '';
  return {
    name: [first, last].filter(Boolean).join(' '),
    title: '',
    department: '',
    leaveType: 'ANNUAL',
    reason: '',
    startDate: '',
    endDate: '',
    resumptionDate: '',
    days: 0,
    relievingOfficer: '',
    handoverNotes: '',
    contactPhone: '',
    contactAddress: '',
  };
}

function buildLeavePdfForm(request) {
  return {
    name: request.name,
    title: request.title,
    department: request.department,
    leaveType: request.leaveType,
    reason: request.reason,
    startDate: request.startDate,
    endDate: request.endDate,
    resumptionDate: request.resumptionDate,
    days: request.days,
    relievingOfficer: request.relievingOfficer,
    handoverNotes: request.handoverNotes,
    contactPhone: request.contactPhone,
    contactAddress: request.contactAddress,
  };
}

function buildLeavePdfOptions(request) {
  return {
    doneAtKigaliOn: request.doneAtKigaliOn,
    status: request.status,
    reviewerName: request.reviewerName,
    reviewedAt: request.reviewedAt,
    rejectionReason: request.rejectionReason,
  };
}

/* ---------- small pieces ---------- */

function StatusBadge({ status, long = false }) {
  const key = String(status || '').toUpperCase();
  const meta = STATUS_META[key] || { tone: 'neutral' };
  return <Badge tone={meta.tone} icon={meta.icon}>{long ? formatStatus(status) : formatStatusShort(status)}</Badge>;
}

function StatTile({ label, value, icon, tone = 'default', onClick, active = false }) {
  const tones = {
    default: { value: 'text-ink-heading', icon: 'bg-primary-soft text-primary' },
    success: { value: 'text-success', icon: 'bg-success-bg text-success' },
    warning: { value: 'text-warning', icon: 'bg-warning-bg text-warning' },
    danger: { value: 'text-danger', icon: 'bg-danger-bg text-danger' },
  }[tone];
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cx(
        'flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-rma border bg-surface p-4 text-left shadow-rma transition hover:border-border-strong',
        'focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/20',
        active ? 'border-primary ring-4 ring-primary/10' : 'border-border'
      )}
    >
      <span className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-xl', tones.icon)}>
        <Icon name={icon} className="h-5 w-5" />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-xs font-semibold uppercase tracking-wide text-ink-muted">{label}</span>
        <span className={cx('mt-0.5 block text-2xl font-bold tabular-nums', tones.value)}>{value}</span>
      </span>
    </button>
  );
}

function FeedbackQuote({ title, intro, reason, hint }) {
  return (
    <div role="alert" className="rounded-rma border border-danger-border bg-danger-bg px-4 py-3 text-sm">
      <p className="m-0 flex items-center gap-2 font-bold text-danger">
        <Icon name="alert" /> {title}
      </p>
      {intro ? <p className="m-0 mt-1 text-ink">{intro}</p> : null}
      <blockquote className="m-0 mt-2 whitespace-pre-wrap rounded-lg border-0 border-l-4 border-solid border-danger bg-surface px-3 py-2 text-ink-heading">
        {reason}
      </blockquote>
      {hint ? <p className="m-0 mt-2 text-xs font-semibold text-danger">{hint}</p> : null}
    </div>
  );
}

function DetailGroup({ title, children }) {
  return (
    <section>
      <h4 className="m-0 mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">{title}</h4>
      <dl className="m-0 grid grid-cols-1 gap-x-6 gap-y-3 rounded-rma border border-border p-4 sm:grid-cols-2">{children}</dl>
    </section>
  );
}

function Detail({ label, value, wide = false }) {
  return (
    <div className={cx('min-w-0', wide && 'sm:col-span-2')}>
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className="m-0 mt-0.5 whitespace-pre-wrap break-words text-sm font-medium text-ink-heading">{value || '—'}</dd>
    </div>
  );
}

function StepTitle({ n, children, optional = false }) {
  return (
    <h4 className="m-0 mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
      <span className="grid h-5 w-5 place-items-center rounded-full bg-primary text-[10px] text-white">{n}</span>
      {children}
      {optional ? <span className="font-medium normal-case tracking-normal text-ink-faint">· optional</span> : null}
    </h4>
  );
}

function LeaveClearanceViewModal({
  request,
  showStaff,
  reviewing,
  onClose,
  onViewPdf,
  onEdit,
  onApprove,
  onReject,
  onDelete,
  canMutate,
  canRevise,
  canReview,
}) {
  const close = () => !reviewing && onClose();
  if (!request) return null;

  const hasReviewSection = request.status === 'APPROVED' || request.status === 'REJECTED';
  const hasReviewActions = canReview && request.status === 'PENDING';
  const isReturned = request.status === 'REJECTED';

  return (
    <Modal open onClose={close} labelledBy="lc-view-title" size="max-w-2xl">
      {/* Hero */}
      <div className="relative bg-gradient-to-br from-primary to-primary-hover px-6 pb-5 pt-5 text-white">
        <button
          type="button"
          onClick={close}
          disabled={reviewing}
          aria-label="Close"
          className="absolute right-4 top-4 grid h-9 w-9 cursor-pointer place-items-center rounded-lg border-0 bg-white/10 text-white transition hover:bg-white/20"
        >
          <Icon name="close" className="h-5 w-5" />
        </button>
        <p className="m-0 text-xs font-semibold uppercase tracking-wide text-white/70">Leave clearance · Request #{request.id}</p>
        <h3 id="lc-view-title" className="m-0 mt-1 pr-10 text-xl font-bold">{request.name}</h3>
        {request.title || request.department ? (
          <p className="m-0 text-sm text-white/80">{[request.title, request.department].filter(Boolean).join(' · ')}</p>
        ) : null}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <StatusBadge status={request.status} long />
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
            <Icon name="leaf" className="h-3.5 w-3.5" /> {formatLeaveType(request.leaveType)}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
            <Icon name="calendar" className="h-3.5 w-3.5" /> {formatShortDate(request.startDate)} – {formatDate(request.endDate)} · {daysLabel(request.days)}
          </span>
        </div>
      </div>

      <ModalBody>
        {isReturned && request.rejectionReason ? (
          <FeedbackQuote
            title="Returned to staff for revision"
            intro={request.reviewerName
              ? `${formatPersonName(request.reviewerName)} requested the following changes before this can be approved:`
              : 'Please address the following feedback before resubmitting:'}
            reason={request.rejectionReason}
            hint={canRevise ? 'Revise the request and resubmit it for review.' : null}
          />
        ) : null}

        <DetailGroup title="Employee">
          <Detail label="Full name" value={request.name} />
          <Detail label="Title / position" value={request.title} />
          <Detail label="Department / unit" value={request.department} />
          {showStaff ? <Detail label="Submitted by" value={formatPersonName(request.staffName)} /> : null}
        </DetailGroup>

        <DetailGroup title="Leave">
          <Detail label="Type of leave" value={formatLeaveType(request.leaveType)} />
          <Detail label="Total days" value={daysLabel(request.days)} />
          <Detail label="Reason" value={request.reason} wide />
          <Detail label="Start date" value={formatDate(request.startDate)} />
          <Detail label="End date" value={formatDate(request.endDate)} />
          <Detail label="Resumption date" value={formatDate(request.resumptionDate)} />
        </DetailGroup>

        <DetailGroup title="Handover">
          <Detail label="Relieving officer" value={request.relievingOfficer} />
          <Detail label="Handover notes" value={request.handoverNotes} wide />
        </DetailGroup>

        {request.contactPhone || request.contactAddress ? (
          <DetailGroup title="Contact while on leave">
            <Detail label="Phone" value={request.contactPhone} />
            <Detail label="Address" value={request.contactAddress} />
          </DetailGroup>
        ) : null}

        <DetailGroup title="Official record">
          <Detail label="Done at Kigali on" value={formatDate(request.doneAtKigaliOn)} />
          <Detail label="Request submitted" value={formatSubmittedAt(request.createdAt)} />
          <Detail label="Last updated" value={formatSubmittedAt(request.updatedAt)} />
        </DetailGroup>

        {hasReviewSection ? (
          <DetailGroup title="Review outcome">
            <Detail label="Decision" value={request.status === 'APPROVED' ? 'Approved' : 'Returned for revision'} />
            <Detail label="Reviewed by" value={formatPersonName(request.reviewerName)} />
            <Detail label="Reviewed on" value={formatSubmittedAt(request.reviewedAt)} />
          </DetailGroup>
        ) : null}

        <section>
          <h4 className="m-0 mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Leave clearance form</h4>
          {request.hasPdf ? (
            <div className="flex flex-col gap-3 rounded-rma border border-border bg-canvas p-3 sm:flex-row sm:items-center">
              <span className="grid h-11 w-10 shrink-0 place-items-center rounded-lg bg-danger-bg text-[10px] font-extrabold tracking-wide text-danger">PDF</span>
              <div className="min-w-0 flex-1">
                <p className="m-0 truncate text-sm font-semibold text-ink-heading">{request.pdfFileName || 'leave-clearance.pdf'}</p>
                <p className="m-0 text-xs text-ink-muted">Official form, generated with the latest status</p>
              </div>
              <button type="button" className={btn('soft', 'sm')} onClick={onViewPdf}>
                <Icon name="eye" /> Open PDF
              </button>
            </div>
          ) : (
            <p className="m-0 text-sm italic text-ink-faint">No PDF attached.</p>
          )}
        </section>
      </ModalBody>

      <ModalFooter className="sm:justify-between">
        <button type="button" className={btn('secondary')} onClick={close} disabled={reviewing}>Close</button>
        {canMutate || hasReviewActions ? (
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            {canMutate ? (
              <>
                <button type="button" className={btn('dangerGhost')} onClick={onDelete} disabled={reviewing}>
                  <Icon name="trash" /> Delete
                </button>
                <button type="button" className={btn(hasReviewActions ? 'secondary' : 'primary')} onClick={onEdit} disabled={reviewing}>
                  <Icon name="edit" /> {canRevise ? 'Revise & resubmit' : 'Edit'}
                </button>
              </>
            ) : null}
            {hasReviewActions ? (
              <>
                <button type="button" className={btn('danger')} disabled={reviewing} onClick={onReject}>
                  <Icon name="back" /> Return to staff
                </button>
                <button type="button" className={btn('primary')} disabled={reviewing} onClick={onApprove}>
                  {reviewing ? <Spinner /> : <Icon name="tick" />} Approve
                </button>
              </>
            ) : null}
          </div>
        ) : null}
      </ModalFooter>
    </Modal>
  );
}

/* ---------- page ---------- */

export default function LeaveClearancePage({
  embedded = false,
  currentUserId = null,
  currentUser = null,
  isReviewer = false,
  canSubmit = true,
}) {
  const [searchParams] = useSearchParams();
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const { feedback, showFeedback, clearFeedback } = useFeedbackModal();
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState(() => {
    const fromUrl = String(searchParams.get('status') || '').trim().toUpperCase();
    if (fromUrl === 'PENDING' || fromUrl === 'APPROVED' || fromUrl === 'REJECTED' || fromUrl === 'ALL') {
      return fromUrl;
    }
    return isReviewer ? 'PENDING' : 'ALL';
  });
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingRequest, setEditingRequest] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [actionTarget, setActionTarget] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState('');
  const [reviewing, setReviewing] = useState(false);
  const [form, setForm] = useState(() => buildEmptyForm(currentUser));
  const [pdfViewer, setPdfViewer] = useState(null);

  const doneAtKigaliOn = useMemo(() => getKigaliTodayIso(), []);

  function closePdfViewer() {
    setPdfViewer((prev) => {
      if (prev?.blobUrl) URL.revokeObjectURL(prev.blobUrl);
      return null;
    });
  }

  async function downloadRequestPdf(request) {
    await downloadLeaveClearanceFormPdf(buildLeavePdfForm(request), buildLeavePdfOptions(request));
  }

  async function openSavedPdfViewer(request) {
    const fileName = request.pdfFileName || 'leave-clearance.pdf';
    setPdfViewer({
      title: `${request.name || 'Leave clearance'} — ${formatStatus(request.status)}`,
      fileName,
      blobUrl: null,
      loading: true,
      error: '',
      download: () => downloadRequestPdf(request),
    });
    try {
      const pdf = await generateLeaveClearancePdf(buildLeavePdfForm(request), buildLeavePdfOptions(request));
      const blob = pdf.blob;
      const blobUrl = URL.createObjectURL(blob);
      setPdfViewer((prev) => (prev ? { ...prev, blobUrl, loading: false } : null));
    } catch (e) {
      setPdfViewer((prev) => (prev ? { ...prev, loading: false, error: normalizeError(e) } : null));
    }
  }

  const fetchData = useCallback(async () => {
    setLoading(true);
    clearFeedback();
    try {
      const data = await listLeaveClearances();
      setRequests(Array.isArray(data) ? data : []);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        clearStoredToken();
        window.location.assign('/login');
        return;
      }
      showFeedback(normalizeError(e), 'Could not load leave clearance requests');
      setRequests([]);
    } finally {
      setLoading(false);
    }
  }, [clearFeedback, showFeedback]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    const fromUrl = String(searchParams.get('status') || '').trim().toUpperCase();
    if (fromUrl === 'PENDING' || fromUrl === 'APPROVED' || fromUrl === 'REJECTED' || fromUrl === 'ALL') {
      setStatusFilter(fromUrl);
    }
  }, [searchParams]);

  const stats = useMemo(() => {
    const total = requests.length;
    const pending = requests.filter((r) => r.status === 'PENDING').length;
    const approved = requests.filter((r) => r.status === 'APPROVED').length;
    const rejected = requests.filter((r) => r.status === 'REJECTED').length;
    return { total, pending, approved, rejected };
  }, [requests]);

  const statusCounts = { ALL: stats.total, PENDING: stats.pending, APPROVED: stats.approved, REJECTED: stats.rejected };

  const filteredRequests = useMemo(() => {
    let rows = requests;
    if (statusFilter !== 'ALL') {
      rows = rows.filter((r) => r.status === statusFilter);
    }
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      [
        r.name,
        r.title,
        r.department,
        r.leaveType,
        formatLeaveType(r.leaveType),
        r.reason,
        r.relievingOfficer,
        r.staffName,
        r.status,
        formatStatus(r.status),
      ]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(q))
    );
  }, [requests, query, statusFilter]);

  function openCreateModal() {
    setEditingRequest(null);
    setForm(buildEmptyForm(currentUser));
    setFormError('');
    clearFeedback();
    setIsModalOpen(true);
  }

  function openEditModal(request) {
    setEditingRequest(request);
    setForm({
      name: request.name || '',
      title: request.title || '',
      department: request.department || '',
      leaveType: request.leaveType || 'ANNUAL',
      reason: request.reason || '',
      startDate: request.startDate || '',
      endDate: request.endDate || '',
      resumptionDate: request.resumptionDate || '',
      days: request.days ?? computeLeaveDays(request.startDate, request.endDate),
      relievingOfficer: request.relievingOfficer || '',
      handoverNotes: request.handoverNotes || '',
      contactPhone: request.contactPhone || '',
      contactAddress: request.contactAddress || '',
    });
    setFormError('');
    clearFeedback();
    setIsModalOpen(true);
  }

  function closeModal() {
    if (saving) return;
    setIsModalOpen(false);
  }

  function onFieldChange(e) {
    const { name, value } = e.target;
    setForm((prev) => {
      const next = { ...prev, [name]: value };
      if (name === 'startDate' || name === 'endDate') {
        next.days = computeLeaveDays(
          name === 'startDate' ? value : prev.startDate,
          name === 'endDate' ? value : prev.endDate
        );
      }
      return next;
    });
  }

  function validateForm() {
    if (!form.name.trim()) return 'Name is required.';
    if (!form.title.trim()) return 'Title is required.';
    if (!form.leaveType) return 'Type of leave is required.';
    if (!form.reason.trim()) return 'Reason is required.';
    if (!form.startDate) return 'Start date is required.';
    if (!form.endDate) return 'End date is required.';
    if (form.endDate < form.startDate) return 'End date must be on or after start date.';
    if (form.resumptionDate && form.resumptionDate < form.endDate) {
      return 'Resumption date must be on or after end date.';
    }
    if (!form.days || form.days < 1) return 'Days must match the leave period.';
    if (!form.relievingOfficer.trim()) return 'Relieving officer is required.';
    return null;
  }

  async function buildPayload() {
    const pdf = await generateLeaveClearancePdf(form, {
      doneAtKigaliOn: editingRequest?.doneAtKigaliOn || doneAtKigaliOn,
      status: editingRequest?.status || 'PENDING',
      reviewerName: editingRequest?.reviewerName,
      reviewedAt: editingRequest?.reviewedAt,
      rejectionReason: editingRequest?.rejectionReason,
    });
    return {
      name: form.name.trim(),
      title: form.title.trim(),
      department: form.department.trim() || null,
      leaveType: form.leaveType,
      reason: form.reason.trim(),
      startDate: form.startDate,
      endDate: form.endDate,
      resumptionDate: form.resumptionDate || null,
      days: form.days,
      relievingOfficer: form.relievingOfficer.trim(),
      handoverNotes: form.handoverNotes.trim() || null,
      contactPhone: form.contactPhone.trim() || null,
      contactAddress: form.contactAddress.trim() || null,
      pdfFileName: pdf.fileName,
      pdfContentType: pdf.contentType,
      pdfBase64: pdf.pdfBase64,
    };
  }

  async function onSubmit(e) {
    e.preventDefault();
    setFormError('');
    const validationError = validateForm();
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setSaving(true);
    try {
      const payload = await buildPayload();
      if (editingRequest?.id != null) {
        await updateLeaveClearance(String(editingRequest.id), payload);
      } else {
        await createLeaveClearance(payload);
      }
      setIsModalOpen(false);
      await fetchData();
    } catch (err) {
      setFormError(normalizeError(err));
    } finally {
      setSaving(false);
    }
  }

  async function onDownloadDraft() {
    setFormError('');
    const validationError = validateForm();
    if (validationError) {
      setFormError(validationError);
      return;
    }
    setDownloading(true);
    try {
      await downloadLeaveClearanceFormPdf(form, {
        doneAtKigaliOn: editingRequest?.doneAtKigaliOn || doneAtKigaliOn,
        status: editingRequest?.status || 'PENDING',
        reviewerName: editingRequest?.reviewerName,
        reviewedAt: editingRequest?.reviewedAt,
        rejectionReason: editingRequest?.rejectionReason,
      });
    } catch {
      setFormError('Could not generate the PDF. Please try again.');
    } finally {
      setDownloading(false);
    }
  }

  async function onDelete(request) {
    setDeleting(true);
    try {
      await deleteLeaveClearance(String(request.id));
      setDeleteTarget(null);
      await fetchData();
    } catch (e) {
      setDeleteTarget(null);
      showFeedback(normalizeError(e), 'Could not delete leave clearance');
    } finally {
      setDeleting(false);
    }
  }

  function canMutateRequest(request) {
    if (currentUser?.role === 'ADMIN') return true;
    if (request.status === 'APPROVED') return false;
    const isOwner = Number(request.staffId) === Number(currentUserId);
    if (request.status === 'REJECTED' || request.status === 'PENDING') return isOwner;
    return false;
  }

  function canReviseRequest(request) {
    return canMutateRequest(request) && request.status === 'REJECTED';
  }

  async function onApprove(request) {
    setReviewing(true);
    clearFeedback();
    try {
      await reviewLeaveClearance(String(request.id), { approved: true });
      setActionTarget(null);
      await fetchData();
    } catch (e) {
      showFeedback(normalizeError(e), 'Could not approve request');
    } finally {
      setReviewing(false);
    }
  }

  async function submitRejection(e) {
    e.preventDefault();
    setRejectError('');
    if (!rejectReason.trim()) {
      setRejectError('Feedback is required when returning a request to staff.');
      return;
    }
    if (rejectReason.trim().length < 10) {
      setRejectError('Please explain what must be changed (at least 10 characters).');
      return;
    }
    setReviewing(true);
    try {
      await reviewLeaveClearance(String(rejectTarget.id), {
        approved: false,
        rejectionReason: rejectReason.trim(),
      });
      setRejectTarget(null);
      setRejectReason('');
      setActionTarget(null);
      await fetchData();
    } catch (err) {
      setRejectError(normalizeError(err));
    } finally {
      setReviewing(false);
    }
  }

  const todayIso = doneAtKigaliOn;
  const hasFilters = query.trim() !== '' || statusFilter !== 'ALL';
  const thClass = 'whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-ink-muted';
  const isRevising = editingRequest?.status === 'REJECTED';
  const formTitle = isRevising ? 'Revise leave clearance' : editingRequest ? 'Edit leave clearance' : 'New leave clearance request';

  function toggleFilter(id) {
    setStatusFilter((prev) => (prev === id ? 'ALL' : id));
  }

  return (
    <>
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
            <div className="min-w-0">
              <h2 className="m-0 text-2xl font-bold tracking-tight text-ink-heading">Leave clearance</h2>
              <p className="m-0 mt-1 max-w-2xl text-sm text-ink-muted">
                {isReviewer
                  ? 'Review staff leave requests. Approve them or return them with feedback.'
                  : 'Request leave and follow the approval. The official leave clearance form PDF is generated for you.'}
              </p>
            </div>
            {canSubmit ? (
              <button type="button" className={btn('primary', 'md', 'shrink-0 self-start sm:self-auto')} onClick={openCreateModal}>
                <Icon name="plus" /> New request
              </button>
            ) : null}
          </header>

          {/* Stats (click to filter) */}
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Leave clearance statistics">
            <StatTile icon="clock" tone={stats.pending ? 'warning' : 'default'} label="Pending" value={loading ? '…' : stats.pending} onClick={() => toggleFilter('PENDING')} active={statusFilter === 'PENDING'} />
            <StatTile icon="check" tone="success" label="Approved" value={loading ? '…' : stats.approved} onClick={() => toggleFilter('APPROVED')} active={statusFilter === 'APPROVED'} />
            <StatTile icon="back" tone={stats.rejected ? 'danger' : 'default'} label="Returned" value={loading ? '…' : stats.rejected} onClick={() => toggleFilter('REJECTED')} active={statusFilter === 'REJECTED'} />
            <StatTile icon="calendar" label={isReviewer ? 'Total requests' : 'My requests'} value={loading ? '…' : stats.total} onClick={() => setStatusFilter('ALL')} active={statusFilter === 'ALL'} />
          </section>

          {/* Table */}
          <section className="overflow-hidden rounded-rma-lg border border-border bg-surface shadow-rma">
            <div className="flex flex-col gap-3 border-b border-border p-4 md:flex-row md:items-center md:justify-between">
              <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5" role="group" aria-label="Filter by status">
                {STATUS_FILTERS.map((f) => {
                  const active = statusFilter === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setStatusFilter(f.id)}
                      aria-pressed={active}
                      className={cx(
                        'inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold transition',
                        active ? 'border-primary bg-primary text-white' : 'border-border bg-surface text-ink-muted hover:border-border-strong hover:text-ink-heading'
                      )}
                    >
                      {f.label}
                      <span className={cx('rounded-full px-1.5 text-[10px] tabular-nums', active ? 'bg-white/20' : 'bg-canvas')}>
                        {loading ? '·' : statusCounts[f.id]}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="relative w-full md:max-w-xs">
                <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-ink-faint">
                  <Icon name="search" />
                </span>
                <input
                  type="search"
                  placeholder="Search name, leave type, reason, officer…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="Search leave clearance requests"
                  className={cx(inputBase, 'h-10 pl-10 pr-3.5')}
                />
              </div>
            </div>

            {loading ? (
              <SkeletonRows rows={5} />
            ) : filteredRequests.length === 0 ? (
              <EmptyState
                icon={hasFilters ? 'search' : 'calendar'}
                title={hasFilters ? 'No requests match your filters' : 'No leave clearance requests yet'}
                text={
                  hasFilters
                    ? 'Try a different search or status.'
                    : canSubmit
                      ? 'Submit your first request. You can download the official PDF before sending it for review.'
                      : 'Requests will appear here once staff submit them.'
                }
                action={
                  hasFilters ? (
                    <button type="button" className={btn('secondary')} onClick={() => { setQuery(''); setStatusFilter('ALL'); }}>
                      Clear filters
                    </button>
                  ) : canSubmit ? (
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
                        <th className={cx(thClass, 'pl-5')}>Employee</th>
                        <th className={thClass}>Leave</th>
                        <th className={thClass}>Dates</th>
                        <th className={thClass}>Status</th>
                        <th className={cx(thClass, 'pr-5 text-right')}><span className="sr-only">Actions</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRequests.map((r) => {
                        const phase = leavePhase(r, todayIso);
                        const reviewable = isReviewer && r.status === 'PENDING';
                        return (
                          <tr key={r.id} className="border-b border-border transition-colors last:border-b-0 hover:bg-[#fbfaf8]">
                            <td className="py-3.5 pl-5 pr-4 align-top">
                              <div className="flex items-center gap-3">
                                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary-soft text-xs font-bold text-primary" aria-hidden="true">
                                  {initialsOf(r.name)}
                                </span>
                                <div className="min-w-0">
                                  <p className="m-0 max-w-[220px] truncate font-semibold text-ink-heading" title={r.name}>{r.name}</p>
                                  <p className="m-0 max-w-[220px] truncate text-xs text-ink-muted">
                                    {[r.title, r.department].filter(Boolean).join(' · ') || '—'}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3.5 align-top">
                              <p className="m-0 font-medium text-ink-heading">{formatLeaveType(r.leaveType)}</p>
                              <p className="m-0 max-w-[260px] truncate text-xs text-ink-muted" title={r.reason}>{r.reason || ''}</p>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3.5 align-top">
                              <p className="m-0 text-ink-heading">
                                <time dateTime={r.startDate || undefined}>{formatShortDate(r.startDate)}</time>
                                {' – '}
                                <time dateTime={r.endDate || undefined}>{formatDate(r.endDate)}</time>
                              </p>
                              <p className="m-0 flex items-center gap-1.5 text-xs text-ink-muted">
                                {daysLabel(r.days)}
                                {phase ? <Badge tone={phase.tone}>{phase.label}</Badge> : null}
                              </p>
                            </td>
                            <td className="px-4 py-3.5 align-top">
                              <StatusBadge status={r.status} />
                              {isReviewer && r.staffName ? (
                                <p className="m-0 mt-1 truncate text-xs text-ink-muted">by {formatPersonName(r.staffName)}</p>
                              ) : null}
                            </td>
                            <td className="py-3.5 pl-4 pr-5 text-right align-top">
                              <button type="button" className={btn(reviewable ? 'soft' : 'secondary', 'sm')} onClick={() => setActionTarget(r)}>
                                <Icon name={reviewable ? 'check' : 'eye'} /> {reviewable ? 'Review' : 'View'}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile cards */}
                <ul className="m-0 list-none divide-y divide-border p-0 md:hidden">
                  {filteredRequests.map((r) => {
                    const phase = leavePhase(r, todayIso);
                    const reviewable = isReviewer && r.status === 'PENDING';
                    return (
                      <li key={r.id} className="p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="m-0 truncate font-semibold text-ink-heading">{r.name}</p>
                            <p className="m-0 truncate text-xs text-ink-muted">{formatLeaveType(r.leaveType)}</p>
                          </div>
                          <StatusBadge status={r.status} />
                        </div>
                        <p className="m-0 mt-3 flex flex-wrap items-center gap-2 rounded-rma bg-canvas px-3 py-2.5 text-sm text-ink-heading">
                          <Icon name="calendar" className="h-3.5 w-3.5 shrink-0 text-ink-faint" />
                          {formatShortDate(r.startDate)} – {formatDate(r.endDate)}
                          <span className="text-xs text-ink-muted">· {daysLabel(r.days)}</span>
                          {phase ? <Badge tone={phase.tone}>{phase.label}</Badge> : null}
                        </p>
                        <button type="button" className={btn(reviewable ? 'soft' : 'secondary', 'sm', 'mt-3 w-full')} onClick={() => setActionTarget(r)}>
                          <Icon name={reviewable ? 'check' : 'eye'} /> {reviewable ? 'Review request' : 'View details'}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </section>
        </div>
      </main>

      {/* ======================= New / edit request ======================= */}
      <Modal open={isModalOpen} onClose={closeModal} labelledBy="leave-clearance-modal-title" size="max-w-2xl">
        <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
          <ModalHeader
            id="leave-clearance-modal-title"
            icon="calendar"
            title={formTitle}
            subtitle={
              isRevising
                ? 'Address the reviewer feedback, update the form, then resubmit.'
                : 'Fill in the official leave clearance form. Days are counted from your dates.'
            }
            onClose={closeModal}
          />
          <ModalBody>
            {isRevising && editingRequest.rejectionReason ? (
              <FeedbackQuote title="Reviewer feedback" reason={editingRequest.rejectionReason} />
            ) : null}

            {formError ? <Alert onDismiss={() => setFormError('')}>{formError}</Alert> : null}

            {/* 1. Employee */}
            <section>
              <StepTitle n={1}>Employee</StepTitle>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Full name" required>
                  <input name="name" value={form.name} onChange={onFieldChange} placeholder="Full name" required className={inputMd} />
                </Field>
                <Field label="Title / position" required>
                  <input name="title" value={form.title} onChange={onFieldChange} placeholder="e.g. Accountant" required className={inputMd} />
                </Field>
                <Field label="Department / unit" className="sm:col-span-2">
                  <input name="department" value={form.department} onChange={onFieldChange} placeholder="Optional" className={inputMd} />
                </Field>
              </div>
            </section>

            {/* 2. Leave */}
            <section>
              <StepTitle n={2}>Leave</StepTitle>
              <p className="m-0 mb-2 text-sm font-medium text-ink-heading">
                Type of leave <span className="text-danger">*</span>
              </p>
              <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Type of leave">
                {LEAVE_TYPE_OPTIONS.map((opt) => {
                  const active = form.leaveType === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => onFieldChange({ target: { name: 'leaveType', value: opt.value } })}
                      className={cx(
                        'flex min-h-[40px] cursor-pointer items-center justify-center rounded-[10px] border px-2 py-2 text-center text-xs font-semibold transition',
                        'focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/20',
                        active ? 'border-primary bg-primary-soft text-primary-hover' : 'border-border bg-surface text-ink-muted hover:border-border-strong hover:text-ink-heading'
                      )}
                    >
                      {opt.label.replace(/ leave$/i, '')}
                    </button>
                  );
                })}
              </div>
              <Field label="Reason" required>
                <textarea name="reason" rows={3} value={form.reason} onChange={onFieldChange} placeholder="Describe the reason for leave" required className={textareaMd} />
              </Field>

              <div className="mt-4 grid grid-cols-1 gap-4 rounded-rma border border-border bg-canvas p-4 sm:grid-cols-2">
                <Field label="Start date" required>
                  <input type="date" name="startDate" value={form.startDate} onChange={onFieldChange} required className={inputMd} />
                </Field>
                <Field label="End date" required>
                  <input
                    type="date"
                    name="endDate"
                    value={form.endDate}
                    min={form.startDate || undefined}
                    onChange={onFieldChange}
                    required
                    className={inputMd}
                  />
                </Field>
                <Field label="Resumption date" hint="The day you are back at work (optional)">
                  <input
                    type="date"
                    name="resumptionDate"
                    value={form.resumptionDate}
                    min={form.endDate || undefined}
                    onChange={onFieldChange}
                    className={inputMd}
                  />
                </Field>
                <div>
                  <span className="mb-1.5 block text-sm font-medium text-ink-heading">Total days</span>
                  <div
                    className={cx(
                      'flex h-11 items-center gap-2 rounded-[10px] border px-3.5 text-sm font-bold',
                      form.days > 0 ? 'border-primary-border bg-primary-soft text-primary-hover' : 'border-border bg-surface text-ink-faint'
                    )}
                    aria-live="polite"
                  >
                    <Icon name="calendar" />
                    {form.days > 0 ? daysLabel(form.days) : 'Pick start and end dates'}
                  </div>
                </div>
              </div>
            </section>

            {/* 3. Handover */}
            <section>
              <StepTitle n={3}>Handover</StepTitle>
              <div className="grid grid-cols-1 gap-4">
                <Field label="Relieving officer" required>
                  <input name="relievingOfficer" value={form.relievingOfficer} onChange={onFieldChange} placeholder="Name of the person covering your duties" required className={inputMd} />
                </Field>
                <Field label="Handover notes">
                  <textarea name="handoverNotes" rows={2} value={form.handoverNotes} onChange={onFieldChange} placeholder="Optional notes on work handover" className={textareaMd} />
                </Field>
              </div>
            </section>

            {/* 4. Contact */}
            <section>
              <StepTitle n={4} optional>Contact while on leave</StepTitle>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Phone">
                  <input name="contactPhone" type="tel" value={form.contactPhone} onChange={onFieldChange} placeholder="e.g. 078…" className={inputMd} />
                </Field>
                <Field label="Address">
                  <input name="contactAddress" value={form.contactAddress} onChange={onFieldChange} placeholder="Where you can be reached" className={inputMd} />
                </Field>
              </div>
            </section>

            <p className="m-0 flex items-start gap-2 rounded-rma bg-primary-soft px-4 py-3 text-sm text-primary-hover">
              <Icon name="pin" className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Done at Kigali on <strong>{formatDate(editingRequest?.doneAtKigaliOn || doneAtKigaliOn)}</strong> — added
                automatically to the official form, which is stored with your request.
              </span>
            </p>
          </ModalBody>
          <ModalFooter className="sm:justify-between">
            <button type="button" className={btn('secondary')} onClick={onDownloadDraft} disabled={saving || downloading}>
              {downloading ? <Spinner className="h-4 w-4 border-border-strong border-t-primary" /> : <Icon name="download" />}
              Download PDF
            </button>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <button type="button" className={btn('secondary')} onClick={closeModal} disabled={saving}>Cancel</button>
              <button type="submit" className={btn('primary')} disabled={saving}>
                {saving ? <Spinner /> : <Icon name="send" />}
                {saving
                  ? 'Saving…'
                  : isRevising ? 'Resubmit for review' : editingRequest ? 'Update request' : 'Submit request'}
              </button>
            </div>
          </ModalFooter>
        </form>
      </Modal>

      {/* ======================= View / review ======================= */}
      <LeaveClearanceViewModal
        request={actionTarget}
        showStaff={isReviewer}
        reviewing={reviewing}
        onClose={() => setActionTarget(null)}
        onViewPdf={() => openSavedPdfViewer(actionTarget)}
        onEdit={() => { setActionTarget(null); openEditModal(actionTarget); }}
        onApprove={() => onApprove(actionTarget)}
        onReject={() => {
          setRejectTarget(actionTarget);
          setRejectReason('');
          setRejectError('');
          setActionTarget(null);
        }}
        onDelete={() => { setDeleteTarget(actionTarget); setActionTarget(null); }}
        canMutate={actionTarget ? canMutateRequest(actionTarget) : false}
        canRevise={actionTarget ? canReviseRequest(actionTarget) : false}
        canReview={isReviewer}
      />

      {/* ======================= Return to staff ======================= */}
      <Modal open={Boolean(rejectTarget)} onClose={() => !reviewing && setRejectTarget(null)} labelledBy="lc-reject-title">
        <form onSubmit={submitRejection} className="flex min-h-0 flex-1 flex-col">
          <ModalHeader
            id="lc-reject-title"
            icon="back"
            tone="danger"
            title="Return request to staff"
            subtitle={rejectTarget ? `${rejectTarget.name} · ${formatLeaveType(rejectTarget.leaveType)}` : ''}
            onClose={() => !reviewing && setRejectTarget(null)}
          />
          <ModalBody>
            <p className="m-0 text-sm text-ink-muted">
              Explain what the staff member must change. The request goes back to them to revise and resubmit.
            </p>
            {rejectError ? <Alert>{rejectError}</Alert> : null}
            <Field label="Feedback for staff" required hint={`${rejectReason.trim().length} characters · at least 10`}>
              <textarea
                rows={4}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Describe what needs to be corrected before approval…"
                required
                autoFocus
                className={textareaMd}
              />
            </Field>
          </ModalBody>
          <ModalFooter>
            <button type="button" className={btn('secondary')} onClick={() => !reviewing && setRejectTarget(null)} disabled={reviewing}>
              Cancel
            </button>
            <button type="submit" className={btn('danger')} disabled={reviewing}>
              {reviewing ? <Spinner /> : <Icon name="back" />}
              {reviewing ? 'Returning…' : 'Return to staff'}
            </button>
          </ModalFooter>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        busy={deleting}
        title="Delete leave clearance?"
        message={
          deleteTarget ? (
            <>
              The {formatLeaveType(deleteTarget.leaveType).toLowerCase()} request for{' '}
              <span className="font-semibold text-ink-heading">{deleteTarget.name}</span> will be permanently removed.
            </>
          ) : ''
        }
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => onDelete(deleteTarget)}
      />

      {pdfViewer ? (
        <PdfViewerModal
          title={pdfViewer.title}
          fileName={pdfViewer.fileName}
          blobUrl={pdfViewer.blobUrl}
          loading={pdfViewer.loading}
          error={pdfViewer.error}
          onClose={closePdfViewer}
          onDownload={pdfViewer.download}
        />
      ) : null}

      <FeedbackModal
        open={!!feedback?.message}
        title={feedback?.title}
        message={feedback?.message}
        variant={feedback?.variant || 'error'}
        onClose={clearFeedback}
      />
    </>
  );
}
