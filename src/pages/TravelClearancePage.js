import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { clearStoredToken } from '../auth/authStorage';
import { ApiError } from '../services/userService';
import {
  createTravelClearance,
  deleteTravelClearance,
  listTravelClearances,
  reviewTravelClearance,
  updateTravelClearance,
} from '../services/travelClearanceService';
import PdfViewerModal from '../components/PdfViewerModal';
import FeedbackModal from '../components/FeedbackModal';
import { useFeedbackModal } from '../hooks/useFeedbackModal';
import {
  computeTravelDays,
  downloadTravelClearanceFormPdf,
  generateTravelClearancePdf,
} from '../utils/travelClearancePdf';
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
  RuleInput,
} from '../components/ui/tw';

/* Styled with Tailwind — shared pieces live in components/ui/tw.js. */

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

/** Where an approved trip stands today: upcoming / on the trip / completed. */
function tripPhase(request, todayIso) {
  if (request.status !== 'APPROVED' || !request.departureDate || !request.returnDate) return null;
  const dep = String(request.departureDate).slice(0, 10);
  const ret = String(request.returnDate).slice(0, 10);
  if (todayIso < dep) return { label: 'Upcoming', tone: 'primary' };
  if (todayIso > ret) return { label: 'Completed', tone: 'neutral' };
  return { label: 'On trip', tone: 'success' };
}

function normalizeError(error) {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Your session expired. Please sign in again.';
    if (error.status === 403) return 'You do not have permission to manage travel clearance requests.';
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
    authorizedDestination: '',
    purpose: '',
    sponsor: '',
    departureDate: '',
    returnDate: '',
    days: 0,
  };
}

function buildTravelPdfForm(request) {
  return {
    name: request.name,
    title: request.title,
    authorizedDestination: request.authorizedDestination,
    purpose: request.purpose,
    sponsor: request.sponsor,
    departureDate: request.departureDate,
    returnDate: request.returnDate,
    days: request.days,
  };
}

function buildTravelPdfOptions(request) {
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

function TravelClearanceViewModal({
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
    <Modal open onClose={close} labelledBy="tc-view-title" size="max-w-2xl">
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
        <p className="m-0 text-xs font-semibold uppercase tracking-wide text-white/70">Travel clearance · Request #{request.id}</p>
        <h3 id="tc-view-title" className="m-0 mt-1 pr-10 text-xl font-bold">{request.name}</h3>
        {request.title ? <p className="m-0 text-sm text-white/80">{request.title}</p> : null}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <StatusBadge status={request.status} long />
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
            <Icon name="pin" className="h-3.5 w-3.5" /> {request.authorizedDestination || 'No destination'}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
            <Icon name="calendar" className="h-3.5 w-3.5" /> {formatShortDate(request.departureDate)} – {formatDate(request.returnDate)} · {daysLabel(request.days)}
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

        <DetailGroup title="Traveler">
          <Detail label="Full name" value={request.name} />
          <Detail label="Title / position" value={request.title} />
          {showStaff ? <Detail label="Submitted by" value={formatPersonName(request.staffName)} /> : null}
        </DetailGroup>

        <DetailGroup title="Trip">
          <Detail label="Authorized destination" value={request.authorizedDestination} />
          <Detail label="Sponsor" value={request.sponsor} />
          <Detail label="Purpose of travel" value={request.purpose} wide />
          <Detail label="Departure date" value={formatDate(request.departureDate)} />
          <Detail label="Return date" value={formatDate(request.returnDate)} />
          <Detail label="Total days" value={daysLabel(request.days)} />
        </DetailGroup>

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
          <h4 className="m-0 mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Travel clearance form</h4>
          {request.hasPdf ? (
            <div className="flex flex-col gap-3 rounded-rma border border-border bg-canvas p-3 sm:flex-row sm:items-center">
              <span className="grid h-11 w-10 shrink-0 place-items-center rounded-lg bg-danger-bg text-[10px] font-extrabold tracking-wide text-danger">PDF</span>
              <div className="min-w-0 flex-1">
                <p className="m-0 truncate text-sm font-semibold text-ink-heading">{request.pdfFileName || 'travel-clearance.pdf'}</p>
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

export default function TravelClearancePage({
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
    await downloadTravelClearanceFormPdf(buildTravelPdfForm(request), buildTravelPdfOptions(request));
  }

  async function openSavedPdfViewer(request) {
    const fileName = request.pdfFileName || 'travel-clearance.pdf';
    setPdfViewer({
      title: `${request.name || 'Travel clearance'} — ${formatStatus(request.status)}`,
      fileName,
      blobUrl: null,
      loading: true,
      error: '',
      download: () => downloadRequestPdf(request),
    });
    try {
      const pdf = await generateTravelClearancePdf(buildTravelPdfForm(request), buildTravelPdfOptions(request));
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
      const data = await listTravelClearances();
      setRequests(Array.isArray(data) ? data : []);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        clearStoredToken();
        window.location.assign('/login');
        return;
      }
      showFeedback(normalizeError(e), 'Could not load travel clearance requests');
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
        r.authorizedDestination,
        r.purpose,
        r.sponsor,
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
      authorizedDestination: request.authorizedDestination || '',
      purpose: request.purpose || '',
      sponsor: request.sponsor || '',
      departureDate: request.departureDate || '',
      returnDate: request.returnDate || '',
      days: request.days ?? computeTravelDays(request.departureDate, request.returnDate),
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
      if (name === 'departureDate' || name === 'returnDate') {
        next.days = computeTravelDays(
          name === 'departureDate' ? value : prev.departureDate,
          name === 'returnDate' ? value : prev.returnDate
        );
      }
      return next;
    });
  }

  function validateForm() {
    if (!form.name.trim()) return 'Name is required.';
    if (!form.title.trim()) return 'Title is required.';
    if (!form.authorizedDestination.trim()) return 'Authorized destination is required.';
    if (!form.purpose.trim()) return 'Purpose is required.';
    if (!form.sponsor.trim()) return 'Sponsor is required.';
    if (!form.departureDate) return 'Departure date is required.';
    if (!form.returnDate) return 'Date of return is required.';
    if (form.returnDate < form.departureDate) return 'Date of return must be on or after departure date.';
    if (!form.days || form.days < 1) return 'Days must match the travel period.';
    return null;
  }

  async function buildPayload() {
    const pdf = await generateTravelClearancePdf(form, {
      doneAtKigaliOn: editingRequest?.doneAtKigaliOn || doneAtKigaliOn,
      status: editingRequest?.status || 'PENDING',
      reviewerName: editingRequest?.reviewerName,
      reviewedAt: editingRequest?.reviewedAt,
      rejectionReason: editingRequest?.rejectionReason,
    });
    return {
      name: form.name.trim(),
      title: form.title.trim(),
      authorizedDestination: form.authorizedDestination.trim(),
      purpose: form.purpose.trim(),
      sponsor: form.sponsor.trim(),
      departureDate: form.departureDate,
      returnDate: form.returnDate,
      days: form.days,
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
        await updateTravelClearance(String(editingRequest.id), payload);
      } else {
        await createTravelClearance(payload);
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
      await downloadTravelClearanceFormPdf(form, {
        doneAtKigaliOn: editingRequest?.doneAtKigaliOn || doneAtKigaliOn,
        status: editingRequest?.status || 'PENDING',
        reviewerName: editingRequest?.reviewerName,
        reviewedAt: editingRequest?.reviewedAt,
        rejectionReason: editingRequest?.rejectionReason,
      });
    } catch (err) {
      setFormError('Could not generate the PDF. Please try again.');
    } finally {
      setDownloading(false);
    }
  }

  async function onDelete(request) {
    setDeleting(true);
    try {
      await deleteTravelClearance(String(request.id));
      setDeleteTarget(null);
      await fetchData();
    } catch (e) {
      setDeleteTarget(null);
      showFeedback(normalizeError(e), 'Could not delete travel clearance');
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
      await reviewTravelClearance(String(request.id), { approved: true });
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
      await reviewTravelClearance(String(rejectTarget.id), {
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
  const formTitle = isRevising ? 'Revise travel clearance' : editingRequest ? 'Edit travel clearance' : 'New travel clearance request';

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
              <h2 className="m-0 text-2xl font-bold tracking-tight text-ink-heading">Travel clearance</h2>
              <p className="m-0 mt-1 max-w-2xl text-sm text-ink-muted">
                {isReviewer
                  ? 'Review staff travel requests. Approve them or return them with feedback.'
                  : 'Request clearance before official travel and follow the approval. The official form PDF is generated for you.'}
              </p>
            </div>
            {canSubmit ? (
              <button type="button" className={btn('primary', 'md', 'shrink-0 self-start sm:self-auto')} onClick={openCreateModal}>
                <Icon name="plus" /> New request
              </button>
            ) : null}
          </header>

          {/* Stats (click to filter) */}
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Travel clearance statistics">
            <StatTile icon="clock" tone={stats.pending ? 'warning' : 'default'} label="Pending" value={loading ? '…' : stats.pending} onClick={() => toggleFilter('PENDING')} active={statusFilter === 'PENDING'} />
            <StatTile icon="check" tone="success" label="Approved" value={loading ? '…' : stats.approved} onClick={() => toggleFilter('APPROVED')} active={statusFilter === 'APPROVED'} />
            <StatTile icon="back" tone={stats.rejected ? 'danger' : 'default'} label="Returned" value={loading ? '…' : stats.rejected} onClick={() => toggleFilter('REJECTED')} active={statusFilter === 'REJECTED'} />
            <StatTile icon="plane" label={isReviewer ? 'Total requests' : 'My requests'} value={loading ? '…' : stats.total} onClick={() => setStatusFilter('ALL')} active={statusFilter === 'ALL'} />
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
                  placeholder="Search name, destination, purpose, sponsor…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="Search travel clearance requests"
                  className={cx(inputBase, 'h-10 pl-10 pr-3.5')}
                />
              </div>
            </div>

            {loading ? (
              <SkeletonRows rows={5} />
            ) : filteredRequests.length === 0 ? (
              <EmptyState
                icon={hasFilters ? 'search' : 'plane'}
                title={hasFilters ? 'No requests match your filters' : 'No travel clearance requests yet'}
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
                        <th className={cx(thClass, 'pl-5')}>Traveler</th>
                        <th className={thClass}>Destination</th>
                        <th className={thClass}>Travel dates</th>
                        <th className={thClass}>Status</th>
                        <th className={cx(thClass, 'pr-5 text-right')}><span className="sr-only">Actions</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRequests.map((r) => {
                        const phase = tripPhase(r, todayIso);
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
                                  <p className="m-0 max-w-[220px] truncate text-xs text-ink-muted">{r.title || '—'}</p>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3.5 align-top">
                              <p className="m-0 flex max-w-[260px] items-center gap-1.5 font-medium text-ink-heading" title={r.authorizedDestination}>
                                <Icon name="pin" className="h-3.5 w-3.5 shrink-0 text-ink-faint" />
                                <span className="truncate">{r.authorizedDestination || '—'}</span>
                              </p>
                              <p className="m-0 max-w-[260px] truncate text-xs text-ink-muted" title={r.purpose}>{r.purpose || ''}</p>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3.5 align-top">
                              <p className="m-0 text-ink-heading">
                                <time dateTime={r.departureDate || undefined}>{formatShortDate(r.departureDate)}</time>
                                {' – '}
                                <time dateTime={r.returnDate || undefined}>{formatDate(r.returnDate)}</time>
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
                    const phase = tripPhase(r, todayIso);
                    const reviewable = isReviewer && r.status === 'PENDING';
                    return (
                      <li key={r.id} className="p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="m-0 truncate font-semibold text-ink-heading">{r.name}</p>
                            <p className="m-0 truncate text-xs text-ink-muted">{r.title || '—'}</p>
                          </div>
                          <StatusBadge status={r.status} />
                        </div>
                        <div className="mt-3 space-y-1.5 rounded-rma bg-canvas px-3 py-2.5 text-sm">
                          <p className="m-0 flex items-center gap-2 text-ink-heading">
                            <Icon name="pin" className="h-3.5 w-3.5 shrink-0 text-ink-faint" />
                            <span className="truncate">{r.authorizedDestination || '—'}</span>
                          </p>
                          <p className="m-0 flex flex-wrap items-center gap-2 text-ink-heading">
                            <Icon name="calendar" className="h-3.5 w-3.5 shrink-0 text-ink-faint" />
                            {formatShortDate(r.departureDate)} – {formatDate(r.returnDate)}
                            <span className="text-xs text-ink-muted">· {daysLabel(r.days)}</span>
                            {phase ? <Badge tone={phase.tone}>{phase.label}</Badge> : null}
                          </p>
                        </div>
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
      <Modal open={isModalOpen} onClose={closeModal} labelledBy="travel-clearance-modal-title" size="max-w-2xl">
        <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
          <ModalHeader
            id="travel-clearance-modal-title"
            icon="plane"
            title={formTitle}
            subtitle={
              isRevising
                ? 'Address the reviewer feedback, update the form, then resubmit.'
                : 'Fill in the official travel clearance form. Days are counted from your dates.'
            }
            onClose={closeModal}
          />
          <ModalBody>
            {isRevising && editingRequest.rejectionReason ? (
              <FeedbackQuote title="Reviewer feedback" reason={editingRequest.rejectionReason} />
            ) : null}

            {formError ? <Alert onDismiss={() => setFormError('')}>{formError}</Alert> : null}

            {/* Traveler */}
            <section>
              <h4 className="m-0 mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                <span className="grid h-5 w-5 place-items-center rounded-full bg-primary text-[10px] text-white">1</span>
                Traveler
              </h4>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Full name" required>
                  <RuleInput rule="personName" name="name" value={form.name} onChange={onFieldChange} placeholder="Full name" required />
                </Field>
                <Field label="Title / position" required>
                  <input name="title" value={form.title} onChange={onFieldChange} placeholder="e.g. Mine Engineer" required className={inputMd} />
                </Field>
              </div>
            </section>

            {/* Trip */}
            <section>
              <h4 className="m-0 mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                <span className="grid h-5 w-5 place-items-center rounded-full bg-primary text-[10px] text-white">2</span>
                Trip
              </h4>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Authorized to travel to" required>
                  <input
                    name="authorizedDestination"
                    value={form.authorizedDestination}
                    onChange={onFieldChange}
                    placeholder="Country, city or region"
                    required
                    className={inputMd}
                  />
                </Field>
                <Field label="Sponsor" required>
                  <input name="sponsor" value={form.sponsor} onChange={onFieldChange} placeholder="Sponsoring department or organisation" required className={inputMd} />
                </Field>
                <Field label="Purpose of travel" required className="sm:col-span-2">
                  <textarea name="purpose" rows={3} value={form.purpose} onChange={onFieldChange} placeholder="Describe the reason for travel" required className={textareaMd} />
                </Field>
              </div>
            </section>

            {/* Dates */}
            <section>
              <h4 className="m-0 mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                <span className="grid h-5 w-5 place-items-center rounded-full bg-primary text-[10px] text-white">3</span>
                Travel dates
              </h4>
              <div className="grid grid-cols-1 gap-4 rounded-rma border border-border bg-canvas p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                <Field label="Departure date" required>
                  <input type="date" name="departureDate" value={form.departureDate} onChange={onFieldChange} required className={inputMd} />
                </Field>
                <Field label="Date of return" required>
                  <input
                    type="date"
                    name="returnDate"
                    value={form.returnDate}
                    min={form.departureDate || undefined}
                    onChange={onFieldChange}
                    required
                    className={inputMd}
                  />
                </Field>
                <div
                  className={cx(
                    'flex h-11 min-w-[110px] items-center justify-center gap-1.5 rounded-[10px] border px-4 text-sm font-bold',
                    form.days > 0 ? 'border-primary-border bg-primary-soft text-primary-hover' : 'border-border bg-surface text-ink-faint'
                  )}
                  aria-live="polite"
                >
                  <Icon name="calendar" />
                  {form.days > 0 ? daysLabel(form.days) : '— days'}
                </div>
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
      <TravelClearanceViewModal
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
      <Modal open={Boolean(rejectTarget)} onClose={() => !reviewing && setRejectTarget(null)} labelledBy="tc-reject-title">
        <form onSubmit={submitRejection} className="flex min-h-0 flex-1 flex-col">
          <ModalHeader
            id="tc-reject-title"
            icon="back"
            tone="danger"
            title="Return request to staff"
            subtitle={rejectTarget ? `${rejectTarget.name} · ${rejectTarget.authorizedDestination || ''}` : ''}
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
        title="Delete travel clearance?"
        message={
          deleteTarget ? (
            <>
              The request for <span className="font-semibold text-ink-heading">{deleteTarget.name}</span>
              {deleteTarget.authorizedDestination ? <> to {deleteTarget.authorizedDestination}</> : null} will be
              permanently removed.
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
