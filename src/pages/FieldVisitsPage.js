import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { clearStoredToken } from '../auth/authStorage';
import { ApiError } from '../services/userService';
import {
  createFieldVisit,
  deleteFieldVisit,
  downloadFieldVisitPdf,
  fetchFieldVisitPdfBlob,
  listFieldVisitMemberOptions,
  listFieldVisits,
  reviewFieldVisit,
  updateFieldVisit,
} from '../services/fieldVisitService';
import PdfViewerModal from '../components/PdfViewerModal';
import FeedbackModal from '../components/FeedbackModal';
import StaffReportReturnModal from '../components/StaffReportReturnModal';
import { canMutateOwnReport, canReviseOwnReport, formatSubmissionStatusShort } from '../utils/staffReportStatus';
import { useFeedbackModal } from '../hooks/useFeedbackModal';
import { captureDeviceGps, formatGps } from '../utils/deviceGps';
import { extractCoordinatesFromPdf } from '../utils/pdfCoordinates';
import { exportReportToExcel, exportReportToPdf } from '../utils/reportExport';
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

const NOTES_MAX = 2000;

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

/** Today as yyyy-mm-dd in local time (toISOString would use UTC). */
function todayIso() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const emptyForm = {
  memberId: '',
  visitDate: todayIso(),
  notes: '',
  gpsLat: '',
  gpsLng: '',
};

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

function normalizeError(error) {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Your session expired. Please sign in again.';
    if (typeof error.body === 'string' && error.body) return error.body;
    if (error.body && typeof error.body === 'object') {
      if (typeof error.body.error === 'string' && error.body.error) return error.body.error;
      if (typeof error.body.message === 'string' && error.body.message) return error.body.message;
    }
    if (error.status === 403) return 'You do not have permission to manage this field visit.';
    return error.message || 'Request failed';
  }
  return 'Unexpected error. Please try again.';
}

function formatDate(value) {
  if (!value) return '—';
  const d = new Date(`${String(value).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatWeekday(value) {
  if (!value) return '';
  const d = new Date(`${String(value).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', { weekday: 'long' });
}

function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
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

function hasCoords(lat, lng) {
  return lat != null && lat !== '' && lng != null && lng !== '' && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng));
}

function mapsUrl(lat, lng) {
  return `https://www.google.com/maps?q=${Number(lat)},${Number(lng)}`;
}

/* ---------- small pieces ---------- */

function StatusBadge({ status }) {
  const key = String(status || '').toUpperCase();
  const meta = STATUS_META[key] || { tone: 'neutral' };
  return <Badge tone={meta.tone} icon={meta.icon}>{formatSubmissionStatusShort(status)}</Badge>;
}

function StatTile({ label, value, hint, icon, tone = 'default', onClick, active = false }) {
  const tones = {
    default: { value: 'text-ink-heading', icon: 'bg-primary-soft text-primary' },
    success: { value: 'text-success', icon: 'bg-success-bg text-success' },
    warning: { value: 'text-warning', icon: 'bg-warning-bg text-warning' },
    danger: { value: 'text-danger', icon: 'bg-danger-bg text-danger' },
  }[tone];
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      aria-pressed={onClick ? active : undefined}
      className={cx(
        'flex w-full min-w-0 items-center gap-3 rounded-rma border bg-surface p-4 text-left shadow-rma transition',
        active ? 'border-primary ring-4 ring-primary/10' : 'border-border',
        onClick && 'cursor-pointer hover:border-border-strong focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/20'
      )}
    >
      <span className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-xl', tones.icon)}>
        <Icon name={icon} className="h-5 w-5" />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-xs font-semibold uppercase tracking-wide text-ink-muted">{label}</span>
        <span className={cx('mt-0.5 block truncate text-lg font-bold tabular-nums', tones.value)}>{value}</span>
        {hint ? <span className="block truncate text-xs text-ink-muted">{hint}</span> : null}
      </span>
    </Tag>
  );
}

function Coordinates({ lat, lng, className = '' }) {
  if (!hasCoords(lat, lng)) return <span className="text-ink-faint">No GPS</span>;
  return (
    <a
      href={mapsUrl(lat, lng)}
      target="_blank"
      rel="noopener noreferrer"
      title="Open in Google Maps"
      className={cx('inline-flex items-center gap-1.5 font-mono text-xs text-primary no-underline hover:underline', className)}
    >
      <Icon name="pin" className="h-3.5 w-3.5 shrink-0" />
      {formatGps(lat, lng)}
    </a>
  );
}

function PdfChip({ name, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={name || 'Open geology report'}
      className="inline-flex max-w-full cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface py-1 pl-1 pr-2.5 text-xs font-semibold text-ink-heading transition hover:border-primary-border hover:bg-primary-soft hover:text-primary-hover"
    >
      <span className="grid h-6 w-8 shrink-0 place-items-center rounded-md bg-danger-bg text-[9px] font-extrabold tracking-wide text-danger">PDF</span>
      <span className="truncate">{name || 'Geology report'}</span>
    </button>
  );
}

function RejectionNotice({ reviewerName, rejectionReason, canRevise }) {
  if (!rejectionReason) return null;
  return (
    <div role="alert" className="rounded-rma border border-danger-border bg-danger-bg px-4 py-3 text-sm">
      <p className="m-0 flex items-center gap-2 font-bold text-danger">
        <Icon name="alert" /> Returned to staff for revision
      </p>
      <p className="m-0 mt-1 text-ink">
        {reviewerName
          ? `${reviewerName} requested the following changes before this report can be approved:`
          : 'Please address the following feedback before resubmitting:'}
      </p>
      <blockquote className="m-0 mt-2 whitespace-pre-wrap rounded-lg border-0 border-l-4 border-solid border-danger bg-surface px-3 py-2 text-ink-heading">
        {rejectionReason}
      </blockquote>
      {canRevise ? <p className="m-0 mt-2 text-xs font-semibold text-danger">Revise the visit and resubmit it for review.</p> : null}
    </div>
  );
}

function Detail({ label, children, wide = false }) {
  return (
    <div className={cx('min-w-0', wide && 'sm:col-span-2')}>
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className="m-0 mt-0.5 break-words text-sm font-medium text-ink-heading">{children}</dd>
    </div>
  );
}

function FieldVisitViewModal({
  visit,
  siteName,
  reviewing = false,
  canMutate = false,
  canRevise = false,
  canReviewReports = false,
  onClose,
  onEdit,
  onDelete,
  onApprove,
  onReturn,
  onViewPdf,
  onDownloadPdf,
}) {
  const close = () => !reviewing && onClose();
  if (!visit) return null;
  const canReview = canReviewReports && visit.submissionStatus === 'PENDING';

  return (
    <Modal open onClose={close} labelledBy="fv-view-title" size="max-w-2xl">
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
        <p className="m-0 text-xs font-semibold uppercase tracking-wide text-white/70">
          Field visit · {formatWeekday(visit.visitDate)} {formatDate(visit.visitDate)}
        </p>
        <h3 id="fv-view-title" className="m-0 mt-1 pr-10 text-xl font-bold">{siteName}</h3>
        {visit.geologistName ? <p className="m-0 text-sm text-white/80">Recorded by {visit.geologistName}</p> : null}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <StatusBadge status={visit.submissionStatus} />
          {hasCoords(visit.gpsLat, visit.gpsLng) ? (
            <a
              href={mapsUrl(visit.gpsLat, visit.gpsLng)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 font-mono text-xs font-semibold text-white no-underline hover:bg-white/25"
            >
              <Icon name="pin" className="h-3.5 w-3.5" /> {formatGps(visit.gpsLat, visit.gpsLng)}
            </a>
          ) : null}
          {visit.hasPdf ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
              <Icon name="file" className="h-3.5 w-3.5" /> PDF attached
            </span>
          ) : null}
        </div>
      </div>

      <ModalBody>
        {visit.submissionStatus === 'REJECTED' ? (
          <RejectionNotice reviewerName={visit.reviewerName} rejectionReason={visit.rejectionReason} canRevise={canRevise} />
        ) : null}

        <section>
          <h4 className="m-0 mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Visit summary</h4>
          <dl className="m-0 grid grid-cols-1 gap-x-6 gap-y-3 rounded-rma border border-border p-4 sm:grid-cols-2">
            <Detail label="Visit date">{formatDate(visit.visitDate)}</Detail>
            <Detail label="Mining site">{siteName}</Detail>
            {visit.geologistName ? <Detail label="Geologist">{visit.geologistName}</Detail> : null}
            <Detail label="Coordinates"><Coordinates lat={visit.gpsLat} lng={visit.gpsLng} /></Detail>
            {visit.reviewerName ? <Detail label="Reviewed by">{visit.reviewerName}</Detail> : null}
          </dl>
        </section>

        <section>
          <h4 className="m-0 mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Notes</h4>
          <p
            className={cx(
              'm-0 whitespace-pre-wrap rounded-rma bg-canvas px-4 py-3 text-sm leading-relaxed',
              visit.notes?.trim() ? 'text-ink-heading' : 'italic text-ink-faint'
            )}
          >
            {visit.notes?.trim() || 'No notes recorded.'}
          </p>
        </section>

        <section>
          <h4 className="m-0 mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Geology report</h4>
          {visit.hasPdf ? (
            <div className="flex flex-col gap-3 rounded-rma border border-border bg-canvas p-3 sm:flex-row sm:items-center">
              <span className="grid h-11 w-10 shrink-0 place-items-center rounded-lg bg-danger-bg text-[10px] font-extrabold tracking-wide text-danger">PDF</span>
              <div className="min-w-0 flex-1">
                <p className="m-0 truncate text-sm font-semibold text-ink-heading">{visit.pdfFileName || 'geology-report.pdf'}</p>
                <p className="m-0 text-xs text-ink-muted">Attached geology report</p>
              </div>
              <div className="flex shrink-0 gap-1.5">
                <button type="button" className={btn('soft', 'sm')} onClick={onViewPdf} disabled={reviewing}>
                  <Icon name="eye" /> Open
                </button>
                <button type="button" className={btn('secondary', 'sm')} onClick={onDownloadPdf} disabled={reviewing}>
                  <Icon name="download" /> Download
                </button>
              </div>
            </div>
          ) : (
            <p className="m-0 text-sm italic text-ink-faint">No PDF attached.</p>
          )}
        </section>
      </ModalBody>

      <ModalFooter className="sm:justify-between">
        <button type="button" className={btn('secondary')} onClick={close} disabled={reviewing}>Close</button>
        {canMutate || canReview ? (
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            {canMutate ? (
              <>
                <button type="button" className={btn('dangerGhost')} onClick={onDelete} disabled={reviewing}>
                  <Icon name="trash" /> Delete
                </button>
                <button type="button" className={btn(canReview ? 'secondary' : 'primary')} onClick={onEdit} disabled={reviewing}>
                  <Icon name="edit" /> {visit.submissionStatus === 'REJECTED' ? 'Revise & resubmit' : 'Edit visit'}
                </button>
              </>
            ) : null}
            {canReview ? (
              <>
                <button type="button" className={btn('danger')} onClick={onReturn} disabled={reviewing}>
                  <Icon name="back" /> Return to staff
                </button>
                <button type="button" className={btn('primary')} onClick={onApprove} disabled={reviewing}>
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

export default function FieldVisitsPage({
  embedded = false,
  currentUserId = null,
  isReviewer = false,
  currentUser = null,
  canRecord = true,
  canReviewReports = false,
}) {
  const [visits, setVisits] = useState([]);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const { feedback, showFeedback, clearFeedback } = useFeedbackModal();
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingVisit, setEditingVisit] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [viewVisit, setViewVisit] = useState(null);
  const [returnTarget, setReturnTarget] = useState(null);
  const [reviewing, setReviewing] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [pdfFile, setPdfFile] = useState(null);
  const [pdfDragActive, setPdfDragActive] = useState(false);
  const [gpsMessage, setGpsMessage] = useState('');
  const [gpsSource, setGpsSource] = useState('');
  const [gpsLoading, setGpsLoading] = useState(false);
  const [pdfViewer, setPdfViewer] = useState(null);
  const pdfInputRef = useRef(null);

  function closePdfViewer() {
    setPdfViewer((prev) => {
      if (prev?.blobUrl) URL.revokeObjectURL(prev.blobUrl);
      return null;
    });
  }

  async function openSavedPdfViewer(visit) {
    const fileName = visit.pdfFileName || 'geology-report.pdf';
    setPdfViewer({
      title: visit.memberName || 'Field visit report',
      fileName,
      blobUrl: null,
      loading: true,
      error: '',
      download: () => downloadFieldVisitPdf(visit.id, fileName),
    });
    try {
      const blob = await fetchFieldVisitPdfBlob(visit.id);
      const blobUrl = URL.createObjectURL(blob);
      setPdfViewer((prev) => (prev ? { ...prev, blobUrl, loading: false } : null));
    } catch (e) {
      setPdfViewer((prev) => (prev ? { ...prev, loading: false, error: normalizeError(e) } : null));
    }
  }

  function openLocalPdfPreview(file) {
    if (!file) return;
    const blobUrl = URL.createObjectURL(file);
    setPdfViewer({
      title: 'Report preview',
      fileName: file.name,
      blobUrl,
      loading: false,
      error: '',
      download: () => {
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = file.name;
        document.body.appendChild(link);
        link.click();
        link.remove();
      },
    });
  }

  const fetchData = useCallback(async () => {
    setLoading(true);
    clearFeedback();
    try {
      const visitData = await listFieldVisits();
      setVisits(Array.isArray(visitData) ? visitData : []);
      try {
        const memberData = await listFieldVisitMemberOptions();
        setMembers(Array.isArray(memberData) ? memberData : []);
      } catch {
        setMembers([]);
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        clearStoredToken();
        window.location.assign('/login');
        return;
      }
      showFeedback(normalizeError(e), 'Could not load field visits');
      setVisits([]);
      setMembers([]);
    } finally {
      setLoading(false);
    }
  }, [clearFeedback, showFeedback]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const memberMap = useMemo(() => {
    const map = new Map();
    for (const m of members) map.set(String(m.id), m.companyName);
    return map;
  }, [members]);

  const siteNameOf = useCallback(
    (v) => v.memberName || memberMap.get(String(v.memberId)) || '—',
    [memberMap]
  );

  const stats = useMemo(() => {
    const now = new Date();
    const byStatus = { PENDING: 0, APPROVED: 0, REJECTED: 0 };
    const sites = new Set();
    let thisMonth = 0;
    let withGps = 0;
    visits.forEach((v) => {
      const key = String(v.submissionStatus || '').toUpperCase();
      if (byStatus[key] != null) byStatus[key] += 1;
      if (v.memberId != null) sites.add(String(v.memberId));
      if (hasCoords(v.gpsLat, v.gpsLng)) withGps += 1;
      if (v.visitDate) {
        const d = new Date(`${String(v.visitDate).slice(0, 10)}T12:00:00`);
        if (d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear()) thisMonth += 1;
      }
    });
    return { total: visits.length, byStatus, sites: sites.size, thisMonth, withGps };
  }, [visits]);

  const filteredVisits = useMemo(() => {
    const q = query.trim().toLowerCase();
    return visits.filter((v) => {
      if (statusFilter !== 'ALL' && String(v.submissionStatus || '').toUpperCase() !== statusFilter) return false;
      if (!q) return true;
      return [
        v.memberName,
        v.geologistName,
        v.notes,
        v.visitDate,
        formatGps(v.gpsLat, v.gpsLng),
      ]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(q));
    });
  }, [visits, query, statusFilter]);

  function resetFileState() {
    setPdfFile(null);
    setPdfDragActive(false);
    setGpsMessage('');
    setGpsSource('');
    setFormError('');
    if (pdfInputRef.current) pdfInputRef.current.value = '';
  }

  function openCreateModal() {
    setEditingVisit(null);
    setForm({ ...emptyForm, visitDate: todayIso() });
    resetFileState();
    clearFeedback();
    setIsModalOpen(true);
  }

  function openEditModal(visit) {
    setEditingVisit(visit);
    setForm({
      memberId: visit.memberId != null ? String(visit.memberId) : '',
      visitDate: visit.visitDate || todayIso(),
      notes: visit.notes || '',
      gpsLat: visit.gpsLat != null ? String(visit.gpsLat) : '',
      gpsLng: visit.gpsLng != null ? String(visit.gpsLng) : '',
    });
    resetFileState();
    if (hasCoords(visit.gpsLat, visit.gpsLng)) setGpsSource('saved');
    clearFeedback();
    setIsModalOpen(true);
  }

  function closeModal() {
    if (saving) return;
    setIsModalOpen(false);
  }

  function onFieldChange(e) {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  async function onPdfSelected(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setFormError('Please choose a PDF geology report.');
      e.target.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFormError('PDF must be 5 MB or smaller.');
      e.target.value = '';
      return;
    }
    setPdfFile(file);
    setFormError('');
    const fromPdf = await extractCoordinatesFromPdf(file);
    if (fromPdf) {
      setForm((prev) => ({
        ...prev,
        gpsLat: String(fromPdf.lat),
        gpsLng: String(fromPdf.lng),
      }));
      setGpsSource('pdf');
      setGpsMessage('Coordinates detected from the PDF.');
    } else {
      setGpsMessage('No coordinates found in the PDF — your device location will be used when you save.');
    }
  }

  function onPdfDrop(e) {
    e.preventDefault();
    setPdfDragActive(false);
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    onPdfSelected({ target: { files: [file], value: '' } });
  }

  function clearPdfSelection() {
    setPdfFile(null);
    if (pdfInputRef.current) pdfInputRef.current.value = '';
  }

  async function onCaptureGps() {
    setGpsLoading(true);
    setGpsMessage('');
    const { lat, lng, error: gpsError } = await captureDeviceGps();
    setGpsLoading(false);
    if (lat != null && lng != null) {
      setForm((prev) => ({ ...prev, gpsLat: String(lat), gpsLng: String(lng) }));
      setGpsSource('device');
      setGpsMessage('Device location captured.');
      return;
    }
    setGpsMessage(gpsError || 'Could not capture device location.');
  }

  async function buildPayload({ autoGps = false } = {}) {
    let gpsLat = form.gpsLat.trim() ? Number(form.gpsLat) : null;
    let gpsLng = form.gpsLng.trim() ? Number(form.gpsLng) : null;

    if (autoGps && (gpsLat == null || gpsLng == null || !Number.isFinite(gpsLat) || !Number.isFinite(gpsLng))) {
      const { lat, lng } = await captureDeviceGps();
      if (lat != null && lng != null) {
        gpsLat = lat;
        gpsLng = lng;
        setForm((prev) => ({ ...prev, gpsLat: String(lat), gpsLng: String(lng) }));
      }
    }

    const payload = {
      memberId: Number(form.memberId),
      visitDate: form.visitDate,
      notes: form.notes.trim() || null,
      gpsLat: Number.isFinite(gpsLat) ? gpsLat : null,
      gpsLng: Number.isFinite(gpsLng) ? gpsLng : null,
    };

    if (pdfFile) {
      payload.pdfFileName = pdfFile.name;
      payload.pdfContentType = pdfFile.type || 'application/pdf';
      payload.pdfBase64 = await fileToBase64(pdfFile);
    }

    return payload;
  }

  async function onSubmit(e) {
    e.preventDefault();
    setFormError('');

    if (!form.memberId) {
      setFormError('Select the mining site (member) you visited.');
      return;
    }
    if (!form.visitDate) {
      setFormError('Visit date is required.');
      return;
    }
    if (!editingVisit && !pdfFile) {
      setFormError('Attach the geology report PDF.');
      return;
    }

    setSaving(true);
    try {
      const payload = await buildPayload({ autoGps: true });
      if (editingVisit?.id != null) {
        await updateFieldVisit(String(editingVisit.id), payload);
      } else {
        await createFieldVisit(payload);
      }
      setIsModalOpen(false);
      await fetchData();
    } catch (err) {
      setFormError(normalizeError(err));
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(visit) {
    setDeleting(true);
    try {
      await deleteFieldVisit(String(visit.id));
      setDeleteTarget(null);
      await fetchData();
    } catch (e) {
      setDeleteTarget(null);
      showFeedback(normalizeError(e), 'Could not delete field visit');
    } finally {
      setDeleting(false);
    }
  }

  function canMutateVisit(visit) {
    return canMutateOwnReport(visit, currentUserId, 'geologistId', {
      isAdmin: currentUser?.role === 'ADMIN',
    });
  }

  async function onApprove(visit) {
    setReviewing(true);
    clearFeedback();
    try {
      await reviewFieldVisit(String(visit.id), { approved: true });
      setViewVisit(null);
      await fetchData();
    } catch (e) {
      showFeedback(normalizeError(e), 'Could not approve field visit');
    } finally {
      setReviewing(false);
    }
  }

  async function submitReturn(feedbackText) {
    if (!returnTarget) return;
    setReviewing(true);
    clearFeedback();
    try {
      await reviewFieldVisit(String(returnTarget.id), {
        approved: false,
        rejectionReason: feedbackText,
      });
      setReturnTarget(null);
      setViewVisit(null);
      await fetchData();
    } catch (e) {
      showFeedback(normalizeError(e), 'Could not return field visit');
    } finally {
      setReviewing(false);
    }
  }

  const exportRows = useMemo(
    () =>
      filteredVisits.map((v) => ({
        visitDate: v.visitDate || '—',
        memberName: siteNameOf(v),
        geologistName: v.geologistName || '—',
        coordinates: formatGps(v.gpsLat, v.gpsLng),
        report: v.hasPdf ? v.pdfFileName || 'Attached' : '—',
        status: formatSubmissionStatusShort(v.submissionStatus),
        notes: v.notes || '—',
      })),
    [filteredVisits, siteNameOf]
  );

  const exportColumns = useMemo(() => {
    const cols = [
      { key: 'visitDate', label: 'Visit date' },
      { key: 'memberName', label: 'Mining site' },
    ];
    if (isReviewer) cols.push({ key: 'geologistName', label: 'Geologist' });
    cols.push(
      { key: 'coordinates', label: 'GPS coordinates' },
      { key: 'report', label: 'Report PDF' },
      { key: 'status', label: 'Status' },
      { key: 'notes', label: 'Notes' }
    );
    return cols;
  }, [isReviewer]);

  const exportMeta = useMemo(() => {
    const filters = {};
    if (statusFilter !== 'ALL') filters.Status = STATUS_FILTERS.find((f) => f.id === statusFilter)?.label || statusFilter;
    if (query.trim()) filters.Search = query.trim();
    return {
      title: isReviewer ? 'Field visits register' : 'My field visits',
      subtitle: 'Geology site visits with GPS coordinates and uploaded report files.',
      generatedBy: {
        name: currentUser
          ? `${currentUser.firstName || ''} ${currentUser.lastName || ''}`.trim() || currentUser.email
          : '',
        email: currentUser?.email,
        role: currentUser?.role,
      },
      filters,
    };
  }, [currentUser, isReviewer, query, statusFilter]);

  function onExportExcel() {
    exportReportToExcel({
      ...exportMeta,
      columns: exportColumns,
      rows: exportRows,
      filename: isReviewer ? 'field_visits_register' : 'my_field_visits',
    });
  }

  async function onExportPdf() {
    await exportReportToPdf({
      ...exportMeta,
      columns: exportColumns,
      rows: exportRows,
      filename: isReviewer ? 'field_visits_register' : 'my_field_visits',
    });
  }

  const hasFilters = query.trim() !== '' || statusFilter !== 'ALL';
  const thClass = 'whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-ink-muted';
  const isRevising = editingVisit?.submissionStatus === 'REJECTED';
  const formTitle = isRevising ? 'Revise field visit' : editingVisit ? 'Update field visit' : 'Record field visit';
  const formHasGps = hasCoords(form.gpsLat, form.gpsLng);
  const gpsSourceLabel = { pdf: 'From the PDF', device: 'From this device', saved: 'Saved with the visit' }[gpsSource] || '';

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
          <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0">
              <h2 className="m-0 text-2xl font-bold tracking-tight text-ink-heading">
                {isReviewer ? 'Field visits' : 'My field visits'}
              </h2>
              <p className="m-0 mt-1 max-w-2xl text-sm text-ink-muted">
                Record mining site visits with the geology report PDF. GPS is read from the PDF when possible, otherwise taken from your device.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <button type="button" className={btn('secondary')} onClick={onExportExcel} disabled={loading || exportRows.length === 0}>
                <Icon name="grid" /> Excel
              </button>
              <button type="button" className={btn('secondary')} onClick={onExportPdf} disabled={loading || exportRows.length === 0}>
                <Icon name="download" /> PDF
              </button>
              {canRecord ? (
                <button type="button" className={btn('primary')} onClick={openCreateModal}>
                  <Icon name="plus" /> Record visit
                </button>
              ) : null}
            </div>
          </header>

          {/* Stats */}
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Field visit statistics">
            <StatTile
              icon="pin"
              label={isReviewer ? 'Total visits' : 'My visits'}
              value={loading ? '…' : stats.total.toLocaleString()}
              hint={loading ? '' : `${stats.thisMonth.toLocaleString()} this month`}
            />
            <StatTile
              icon="grid"
              label="Mining sites"
              value={loading ? '…' : stats.sites.toLocaleString()}
              hint={loading ? '' : `${stats.withGps.toLocaleString()} visits with GPS`}
            />
            <StatTile
              icon="clock"
              tone={stats.byStatus.PENDING ? 'warning' : 'default'}
              label="Pending review"
              value={loading ? '…' : stats.byStatus.PENDING.toLocaleString()}
              onClick={() => toggleFilter('PENDING')}
              active={statusFilter === 'PENDING'}
            />
            <StatTile
              icon="back"
              tone={stats.byStatus.REJECTED ? 'danger' : 'default'}
              label="Returned"
              value={loading ? '…' : stats.byStatus.REJECTED.toLocaleString()}
              hint={loading ? '' : `${stats.byStatus.APPROVED.toLocaleString()} approved`}
              onClick={() => toggleFilter('REJECTED')}
              active={statusFilter === 'REJECTED'}
            />
          </section>

          {/* Table */}
          <section className="overflow-hidden rounded-rma-lg border border-border bg-surface shadow-rma">
            <div className="flex flex-col gap-3 border-b border-border p-4 md:flex-row md:items-center md:justify-between">
              <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5" role="group" aria-label="Filter by status">
                {STATUS_FILTERS.map((f) => {
                  const active = statusFilter === f.id;
                  const count = f.id === 'ALL' ? stats.total : stats.byStatus[f.id];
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
                        {loading ? '·' : count}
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
                  placeholder="Search site, geologist, notes, GPS…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="Search field visits"
                  className={cx(inputBase, 'h-10 pl-10 pr-3.5')}
                />
              </div>
            </div>

            {loading ? (
              <SkeletonRows rows={5} />
            ) : filteredVisits.length === 0 ? (
              <EmptyState
                icon={hasFilters ? 'search' : 'pin'}
                title={hasFilters ? 'No visits match your filters' : 'No field visits recorded yet'}
                text={
                  hasFilters
                    ? 'Try a different search or status.'
                    : canRecord ? 'Record your first site visit with its geology report.' : 'Visits will appear here once geologists record them.'
                }
                action={
                  hasFilters ? (
                    <button type="button" className={btn('secondary')} onClick={() => { setQuery(''); setStatusFilter('ALL'); }}>
                      Clear filters
                    </button>
                  ) : canRecord ? (
                    <button type="button" className={btn('primary')} onClick={openCreateModal}>
                      <Icon name="plus" /> Record visit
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
                        <th className={cx(thClass, 'pl-5')}>Mining site</th>
                        <th className={thClass}>Visit date</th>
                        {isReviewer ? <th className={thClass}>Geologist</th> : null}
                        <th className={thClass}>Coordinates</th>
                        <th className={thClass}>Report</th>
                        <th className={thClass}>Status</th>
                        <th className={cx(thClass, 'pr-5 text-right')}><span className="sr-only">Actions</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredVisits.map((v) => {
                        const siteName = siteNameOf(v);
                        const reviewable = canReviewReports && v.submissionStatus === 'PENDING';
                        return (
                          <tr key={v.id} className="border-b border-border transition-colors last:border-b-0 hover:bg-[#fbfaf8]">
                            <td className="py-3.5 pl-5 pr-4 align-top">
                              <p className="m-0 max-w-[240px] truncate font-semibold text-ink-heading" title={siteName}>{siteName}</p>
                              <p
                                className={cx('m-0 max-w-[240px] truncate text-xs', v.notes?.trim() ? 'text-ink-muted' : 'italic text-ink-faint')}
                                title={v.notes || undefined}
                              >
                                {v.notes?.trim() || 'No notes'}
                              </p>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3.5 align-top">
                              <p className="m-0 text-ink-heading">{formatDate(v.visitDate)}</p>
                              <p className="m-0 text-xs text-ink-muted">{formatWeekday(v.visitDate)}</p>
                            </td>
                            {isReviewer ? (
                              <td className="px-4 py-3.5 align-top">
                                <div className="flex items-center gap-2">
                                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary-soft text-[10px] font-bold text-primary" aria-hidden="true">
                                    {initialsOf(v.geologistName)}
                                  </span>
                                  <span className="max-w-[160px] truncate text-ink-heading" title={v.geologistName || undefined}>{v.geologistName || '—'}</span>
                                </div>
                              </td>
                            ) : null}
                            <td className="whitespace-nowrap px-4 py-3.5 align-top">
                              <Coordinates lat={v.gpsLat} lng={v.gpsLng} />
                            </td>
                            <td className="max-w-[200px] px-4 py-3.5 align-top">
                              {v.hasPdf ? <PdfChip name={v.pdfFileName} onClick={() => openSavedPdfViewer(v)} /> : <span className="text-ink-faint">No file</span>}
                            </td>
                            <td className="px-4 py-3.5 align-top"><StatusBadge status={v.submissionStatus} /></td>
                            <td className="py-3.5 pl-4 pr-5 text-right align-top">
                              <button type="button" className={btn(reviewable ? 'soft' : 'secondary', 'sm')} onClick={() => setViewVisit(v)}>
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
                  {filteredVisits.map((v) => {
                    const siteName = siteNameOf(v);
                    const reviewable = canReviewReports && v.submissionStatus === 'PENDING';
                    return (
                      <li key={v.id} className="p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="m-0 truncate font-semibold text-ink-heading">{siteName}</p>
                            <p className="m-0 text-xs text-ink-muted">
                              {formatDate(v.visitDate)}
                              {isReviewer && v.geologistName ? ` · ${v.geologistName}` : ''}
                            </p>
                          </div>
                          <StatusBadge status={v.submissionStatus} />
                        </div>
                        {v.notes?.trim() ? <p className="m-0 mt-2 line-clamp-2 text-sm text-ink">{v.notes}</p> : null}
                        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-rma bg-canvas px-3 py-2.5">
                          <Coordinates lat={v.gpsLat} lng={v.gpsLng} />
                          {v.hasPdf ? <PdfChip name={v.pdfFileName} onClick={() => openSavedPdfViewer(v)} /> : null}
                        </div>
                        <button type="button" className={btn(reviewable ? 'soft' : 'secondary', 'sm', 'mt-3 w-full')} onClick={() => setViewVisit(v)}>
                          <Icon name={reviewable ? 'check' : 'eye'} /> {reviewable ? 'Review visit' : 'View details'}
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

      {/* ======================= Record / edit visit ======================= */}
      <Modal open={isModalOpen} onClose={closeModal} labelledBy="fv-form-title" size="max-w-2xl">
        <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
          <ModalHeader
            id="fv-form-title"
            icon={editingVisit ? 'edit' : 'pin'}
            title={formTitle}
            subtitle={
              isRevising
                ? 'Address the reviewer feedback, then resubmit for review.'
                : editingVisit
                  ? 'Update the visit details or replace the report.'
                  : 'Pick the site, attach the geology report and add your observations.'
            }
            onClose={closeModal}
          />
          <ModalBody>
            {isRevising ? (
              <RejectionNotice
                reviewerName={editingVisit.reviewerName}
                rejectionReason={editingVisit.rejectionReason}
                canRevise={canReviseOwnReport(editingVisit, currentUserId, 'geologistId', { isAdmin: currentUser?.role === 'ADMIN' })}
              />
            ) : null}

            {formError ? <Alert onDismiss={() => setFormError('')}>{formError}</Alert> : null}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_200px]">
              <Field label="Mining site" required>
                <select name="memberId" value={form.memberId} onChange={onFieldChange} required className={cx(inputMd, 'cursor-pointer')}>
                  <option value="">Select the site you visited…</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>{m.companyName}</option>
                  ))}
                </select>
              </Field>
              <Field label="Visit date" required>
                <input type="date" name="visitDate" value={form.visitDate} onChange={onFieldChange} required className={inputMd} />
              </Field>
            </div>

            {/* Geology report */}
            <div>
              <p className="m-0 mb-1.5 text-sm font-medium text-ink-heading">
                Geology report PDF {!editingVisit ? <span className="text-danger">*</span> : null}
              </p>
              <input ref={pdfInputRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={onPdfSelected} />

              {pdfFile || editingVisit?.hasPdf ? (
                <div className={cx('flex flex-col gap-3 rounded-rma border p-3 sm:flex-row sm:items-center', pdfFile ? 'border-success-border bg-success-bg' : 'border-border bg-canvas')}>
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="grid h-11 w-10 shrink-0 place-items-center rounded-lg bg-danger-bg text-[10px] font-extrabold tracking-wide text-danger">PDF</span>
                    <div className="min-w-0">
                      <p className="m-0 truncate text-sm font-semibold text-ink-heading">
                        {pdfFile ? pdfFile.name : editingVisit.pdfFileName || 'geology-report.pdf'}
                      </p>
                      <p className="m-0 text-xs text-ink-muted">
                        {pdfFile ? `${formatFileSize(pdfFile.size)} · Ready to upload` : 'Current file · choose a new file to replace it'}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <button
                      type="button"
                      className={btn('secondary', 'sm')}
                      onClick={() => (pdfFile ? openLocalPdfPreview(pdfFile) : openSavedPdfViewer(editingVisit))}
                    >
                      <Icon name="eye" /> {pdfFile ? 'Preview' : 'View'}
                    </button>
                    <button type="button" className={btn('secondary', 'sm')} onClick={() => pdfInputRef.current?.click()}>
                      <Icon name="refresh" /> Replace
                    </button>
                    {pdfFile ? (
                      <button type="button" className={btn('dangerGhost', 'sm')} onClick={clearPdfSelection} aria-label="Remove selected file">
                        <Icon name="trash" />
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => pdfInputRef.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setPdfDragActive(true);
                  }}
                  onDragLeave={() => setPdfDragActive(false)}
                  onDrop={onPdfDrop}
                  className={cx(
                    'flex w-full cursor-pointer flex-col items-center gap-1.5 rounded-rma border-2 border-dashed px-4 py-7 text-center transition',
                    pdfDragActive ? 'border-primary bg-primary-soft' : 'border-border-strong bg-canvas hover:border-primary hover:bg-primary-soft'
                  )}
                >
                  <span className="mb-1 grid h-11 w-11 place-items-center rounded-full bg-surface text-primary shadow-sm">
                    <Icon name="upload" className="h-5 w-5" />
                  </span>
                  <span className="text-sm font-semibold text-ink-heading">
                    <span className="text-primary">Choose a PDF</span> or drag and drop
                  </span>
                  <span className="text-xs text-ink-muted">PDF only · max 5 MB · GPS is read from it when possible</span>
                </button>
              )}
            </div>

            {/* GPS */}
            <div className={cx('rounded-rma border p-4', formHasGps ? 'border-primary-border bg-primary-soft' : 'border-border bg-canvas')}>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-3">
                  <span className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-xl shadow-sm', formHasGps ? 'bg-primary text-white' : 'bg-surface text-ink-faint')}>
                    <Icon name="pin" className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="m-0 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                      GPS coordinates{gpsSourceLabel ? ` · ${gpsSourceLabel}` : ''}
                    </p>
                    {formHasGps ? (
                      <Coordinates lat={form.gpsLat} lng={form.gpsLng} className="text-sm" />
                    ) : (
                      <p className="m-0 text-sm font-semibold text-ink-heading">Not set yet</p>
                    )}
                  </div>
                </div>
                <button type="button" className={btn('secondary', 'sm', 'shrink-0')} onClick={onCaptureGps} disabled={gpsLoading || saving}>
                  {gpsLoading ? <Spinner className="h-3.5 w-3.5 border-border-strong border-t-primary" /> : <Icon name="pin" />}
                  {gpsLoading ? 'Locating…' : formHasGps ? 'Use my location instead' : 'Use my location'}
                </button>
              </div>
              <p className="m-0 mt-3 text-xs text-ink-muted">
                {gpsMessage || 'Read from the PDF when possible; otherwise your device location is captured when you save.'}
              </p>
            </div>

            <Field label="Visit notes" hint={`${form.notes.length.toLocaleString()} / ${NOTES_MAX.toLocaleString()} characters`}>
              <textarea
                name="notes"
                value={form.notes}
                onChange={onFieldChange}
                rows={4}
                maxLength={NOTES_MAX}
                placeholder="Observations, formations, recommendations…"
                className={textareaMd}
              />
            </Field>
          </ModalBody>
          <ModalFooter>
            <button type="button" className={btn('secondary')} onClick={closeModal} disabled={saving}>Cancel</button>
            <button type="submit" className={btn('primary')} disabled={saving}>
              {saving ? <Spinner /> : <Icon name={editingVisit ? 'tick' : 'upload'} />}
              {saving
                ? 'Saving…'
                : isRevising ? 'Resubmit for review' : editingVisit ? 'Save changes' : 'Save visit'}
            </button>
          </ModalFooter>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        busy={deleting}
        title="Delete field visit?"
        message={
          deleteTarget ? (
            <>
              The visit to <span className="font-semibold text-ink-heading">{siteNameOf(deleteTarget)}</span> on{' '}
              <span className="font-semibold text-ink-heading">{formatDate(deleteTarget.visitDate)}</span> will be permanently removed.
            </>
          ) : ''
        }
        confirmLabel="Yes, delete"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => onDelete(deleteTarget)}
      />

      <FieldVisitViewModal
        visit={viewVisit}
        siteName={viewVisit ? (viewVisit.memberName || memberMap.get(String(viewVisit.memberId)) || 'Mining site') : ''}
        reviewing={reviewing}
        canMutate={viewVisit ? canMutateVisit(viewVisit) : false}
        canRevise={viewVisit ? canReviseOwnReport(viewVisit, currentUserId, 'geologistId', { isAdmin: currentUser?.role === 'ADMIN' }) : false}
        canReviewReports={canReviewReports}
        onClose={() => setViewVisit(null)}
        onEdit={() => {
          openEditModal(viewVisit);
          setViewVisit(null);
        }}
        onDelete={() => {
          setDeleteTarget(viewVisit);
          setViewVisit(null);
        }}
        onApprove={() => onApprove(viewVisit)}
        onReturn={() => {
          setReturnTarget(viewVisit);
          setViewVisit(null);
        }}
        onViewPdf={() => {
          openSavedPdfViewer(viewVisit);
          setViewVisit(null);
        }}
        onDownloadPdf={() => {
          downloadFieldVisitPdf(viewVisit.id, viewVisit.pdfFileName || 'geology-report.pdf');
        }}
      />

      {returnTarget ? (
        <StaffReportReturnModal
          title="Return field visit to staff"
          reportLabel="field visit"
          reviewing={reviewing}
          onClose={() => !reviewing && setReturnTarget(null)}
          onSubmit={submitReturn}
        />
      ) : null}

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
