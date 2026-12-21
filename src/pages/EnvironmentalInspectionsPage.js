import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { clearStoredToken } from '../auth/authStorage';
import { ApiError } from '../services/userService';
import {
  createEnvironmentalInspection,
  deleteEnvironmentalInspection,
  downloadEnvironmentalInspectionPdf,
  fetchEnvironmentalInspectionPdfBlob,
  listEnvironmentalInspectionMemberOptions,
  listEnvironmentalInspections,
  reviewEnvironmentalInspection,
  updateEnvironmentalInspection,
} from '../services/environmentalInspectionService';
import LocationCascade from '../components/LocationCascade';
import FeedbackModal from '../components/FeedbackModal';
import PdfViewerModal from '../components/PdfViewerModal';
import StaffReportReturnModal from '../components/StaffReportReturnModal';
import { canMutateOwnReport, canReviseOwnReport, formatSubmissionStatusShort } from '../utils/staffReportStatus';
import { useFeedbackModal } from '../hooks/useFeedbackModal';
import { formatLocationPath } from '../services/locationService';
import { isEnvironmentalistStaffUser } from '../auth/authSession';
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
// LocationCascade renders .member-form-field / .member-form-label (defined here).
import './membersPage.css';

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

/**
 * LocationCascade is shared with other (non-Tailwind) pages, so its selects are styled
 * from the outside here to match the kit's inputs.
 */
const CASCADE_STYLES = cx(
  '[&_.member-form-label]:text-sm [&_.member-form-label]:font-medium [&_.member-form-label]:text-ink-heading',
  '[&_.required]:text-danger',
  '[&_select]:block [&_select]:h-11 [&_select]:w-full [&_select]:cursor-pointer [&_select]:rounded-[10px] [&_select]:border',
  '[&_select]:border-solid [&_select]:border-border [&_select]:bg-surface [&_select]:px-3 [&_select]:text-sm [&_select]:text-ink-heading',
  '[&_select:focus]:border-primary [&_select:focus]:outline-none [&_select:focus]:ring-4 [&_select:focus]:ring-primary/15',
  '[&_select:disabled]:cursor-not-allowed [&_select:disabled]:bg-canvas [&_select:disabled]:text-ink-faint',
  '[&_.location-cascade-readonly]:h-11 [&_.location-cascade-readonly]:border-border [&_.location-cascade-readonly]:bg-canvas [&_.location-cascade-readonly]:font-semibold'
);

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

/** Today as yyyy-mm-dd in local time (toISOString would use UTC). */
function todayIso() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const emptyLocation = {
  province: '',
  district: '',
  sector: '',
  cell: '',
  village: '',
};

function staffAssignedLocation(user) {
  return {
    ...emptyLocation,
    province: user?.assignedProvince || '',
    district: user?.assignedDistrict || '',
  };
}

function emptyForm(user) {
  return {
    memberId: '',
    visitDate: todayIso(),
    notes: '',
    location: staffAssignedLocation(user),
  };
}

function inspectionLocationLabel(inspection) {
  return formatLocationPath([
    inspection?.sector,
    inspection?.cell,
    inspection?.village,
  ]) || '—';
}

function inspectionFullLocationLabel(inspection) {
  return formatLocationPath([
    inspection?.province,
    inspection?.district,
    inspection?.sector,
    inspection?.cell,
    inspection?.village,
  ]) || '—';
}

function normalizeError(error) {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Your session expired. Please sign in again.';
    if (error.status === 403) return 'You do not have permission to record environmental inspections.';
    if (typeof error.body === 'string' && error.body) return error.body;
    if (error.body && typeof error.body === 'object') {
      if (typeof error.body.error === 'string' && error.body.error) return error.body.error;
      if (typeof error.body.message === 'string' && error.body.message) return error.body.message;
    }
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

function PdfChip({ name, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={name || 'Open inspection report'}
      className="inline-flex max-w-full cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface py-1 pl-1 pr-2.5 text-xs font-semibold text-ink-heading transition hover:border-primary-border hover:bg-primary-soft hover:text-primary-hover"
    >
      <span className="grid h-6 w-8 shrink-0 place-items-center rounded-md bg-danger-bg text-[9px] font-extrabold tracking-wide text-danger">PDF</span>
      <span className="truncate">{name || 'Inspection report'}</span>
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
      {canRevise ? <p className="m-0 mt-2 text-xs font-semibold text-danger">Revise the inspection and resubmit it for review.</p> : null}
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

function EnvironmentalInspectionViewModal({
  inspection,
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
  if (!inspection) return null;
  const canReview = canReviewReports && inspection.submissionStatus === 'PENDING';

  return (
    <Modal open onClose={close} labelledBy="ei-view-title" size="max-w-2xl">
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
          Environmental inspection · {formatWeekday(inspection.visitDate)} {formatDate(inspection.visitDate)}
        </p>
        <h3 id="ei-view-title" className="m-0 mt-1 pr-10 text-xl font-bold">{siteName}</h3>
        {inspection.staffName ? <p className="m-0 text-sm text-white/80">Recorded by {inspection.staffName}</p> : null}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <StatusBadge status={inspection.submissionStatus} />
          {inspection.district || inspection.province ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
              <Icon name="pin" className="h-3.5 w-3.5" /> {[inspection.district, inspection.province].filter(Boolean).join(', ')}
            </span>
          ) : null}
          {inspection.hasPdf ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
              <Icon name="file" className="h-3.5 w-3.5" /> PDF attached
            </span>
          ) : null}
        </div>
      </div>

      <ModalBody>
        {inspection.submissionStatus === 'REJECTED' ? (
          <RejectionNotice reviewerName={inspection.reviewerName} rejectionReason={inspection.rejectionReason} canRevise={canRevise} />
        ) : null}

        <section>
          <h4 className="m-0 mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Inspection summary</h4>
          <dl className="m-0 grid grid-cols-1 gap-x-6 gap-y-3 rounded-rma border border-border p-4 sm:grid-cols-2">
            <Detail label="Visit date">{formatDate(inspection.visitDate)}</Detail>
            <Detail label="Mining site">{siteName}</Detail>
            {inspection.staffName ? <Detail label="Environmentalist">{inspection.staffName}</Detail> : null}
            {inspection.reviewerName ? <Detail label="Reviewed by">{inspection.reviewerName}</Detail> : null}
          </dl>
        </section>

        <section>
          <h4 className="m-0 mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Location</h4>
          <dl className="m-0 grid grid-cols-2 gap-x-6 gap-y-3 rounded-rma border border-border p-4 sm:grid-cols-3">
            <Detail label="Province">{inspection.province || '—'}</Detail>
            <Detail label="District">{inspection.district || '—'}</Detail>
            <Detail label="Sector">{inspection.sector || '—'}</Detail>
            <Detail label="Cell">{inspection.cell || '—'}</Detail>
            <Detail label="Village">{inspection.village || '—'}</Detail>
          </dl>
          <p className="m-0 mt-2 flex items-center gap-1.5 text-xs text-ink-muted">
            <Icon name="pin" className="h-3.5 w-3.5" /> {inspectionFullLocationLabel(inspection)}
          </p>
        </section>

        <section>
          <h4 className="m-0 mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Notes</h4>
          <p
            className={cx(
              'm-0 whitespace-pre-wrap rounded-rma bg-canvas px-4 py-3 text-sm leading-relaxed',
              inspection.notes?.trim() ? 'text-ink-heading' : 'italic text-ink-faint'
            )}
          >
            {inspection.notes?.trim() || 'No notes recorded.'}
          </p>
        </section>

        <section>
          <h4 className="m-0 mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Inspection report</h4>
          {inspection.hasPdf ? (
            <div className="flex flex-col gap-3 rounded-rma border border-border bg-canvas p-3 sm:flex-row sm:items-center">
              <span className="grid h-11 w-10 shrink-0 place-items-center rounded-lg bg-danger-bg text-[10px] font-extrabold tracking-wide text-danger">PDF</span>
              <div className="min-w-0 flex-1">
                <p className="m-0 truncate text-sm font-semibold text-ink-heading">{inspection.pdfFileName || 'environmental-inspection.pdf'}</p>
                <p className="m-0 text-xs text-ink-muted">Attached inspection report</p>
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
                  <Icon name="edit" /> {inspection.submissionStatus === 'REJECTED' ? 'Revise & resubmit' : 'Edit inspection'}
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

export default function EnvironmentalInspectionsPage({
  embedded = false,
  currentUserId = null,
  isReviewer = false,
  isCoordinatorView = false,
  currentUser = null,
  canRecord: canRecordProp = null,
  canReviewReports = false,
}) {
  const lockStaffLocation = isEnvironmentalistStaffUser(currentUser) && !isReviewer && !isCoordinatorView;
  const [inspections, setInspections] = useState([]);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const { feedback, showFeedback, clearFeedback } = useFeedbackModal();
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingInspection, setEditingInspection] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [viewInspection, setViewInspection] = useState(null);
  const [returnTarget, setReturnTarget] = useState(null);
  const [reviewing, setReviewing] = useState(false);
  const [form, setForm] = useState(() => emptyForm(currentUser));
  const [pdfFile, setPdfFile] = useState(null);
  const [pdfDragActive, setPdfDragActive] = useState(false);
  const [pdfViewer, setPdfViewer] = useState(null);
  const pdfInputRef = useRef(null);

  function closePdfViewer() {
    setPdfViewer((prev) => {
      if (prev?.blobUrl) URL.revokeObjectURL(prev.blobUrl);
      return null;
    });
  }

  async function openSavedPdfViewer(inspection) {
    const fileName = inspection.pdfFileName || 'environmental-inspection.pdf';
    setPdfViewer({
      title: inspection.memberName || 'Environmental inspection report',
      fileName,
      blobUrl: null,
      loading: true,
      error: '',
      download: () => downloadEnvironmentalInspectionPdf(inspection.id, fileName),
    });
    try {
      const blob = await fetchEnvironmentalInspectionPdfBlob(inspection.id);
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
      const inspectionData = await listEnvironmentalInspections();
      setInspections(Array.isArray(inspectionData) ? inspectionData : []);
      try {
        const memberData = await listEnvironmentalInspectionMemberOptions();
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
      showFeedback(normalizeError(e), 'Could not load environmental inspections');
      setInspections([]);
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
    (row) => row.memberName || memberMap.get(String(row.memberId)) || '—',
    [memberMap]
  );

  const stats = useMemo(() => {
    const now = new Date();
    const byStatus = { PENDING: 0, APPROVED: 0, REJECTED: 0 };
    const sites = new Set();
    const districts = new Set();
    let thisMonth = 0;
    inspections.forEach((row) => {
      const key = String(row.submissionStatus || '').toUpperCase();
      if (byStatus[key] != null) byStatus[key] += 1;
      if (row.memberId != null) sites.add(String(row.memberId));
      if (row.district) districts.add(row.district);
      if (row.visitDate) {
        const d = new Date(`${String(row.visitDate).slice(0, 10)}T12:00:00`);
        if (d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear()) thisMonth += 1;
      }
    });
    return { total: inspections.length, byStatus, sites: sites.size, districts: districts.size, thisMonth };
  }, [inspections]);

  const filteredInspections = useMemo(() => {
    const q = query.trim().toLowerCase();
    return inspections.filter((row) => {
      if (statusFilter !== 'ALL' && String(row.submissionStatus || '').toUpperCase() !== statusFilter) return false;
      if (!q) return true;
      return [
        row.memberName,
        row.staffName,
        row.notes,
        row.visitDate,
        row.province,
        row.district,
        row.sector,
        row.cell,
        row.village,
        inspectionLocationLabel(row),
      ]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(q));
    });
  }, [inspections, query, statusFilter]);

  function resetFileState() {
    setPdfFile(null);
    setPdfDragActive(false);
    setFormError('');
    if (pdfInputRef.current) pdfInputRef.current.value = '';
  }

  function openCreateModal() {
    setEditingInspection(null);
    setForm(emptyForm(currentUser));
    resetFileState();
    clearFeedback();
    setIsModalOpen(true);
  }

  function openEditModal(inspection) {
    setEditingInspection(inspection);
    setForm({
      memberId: inspection.memberId != null ? String(inspection.memberId) : '',
      visitDate: inspection.visitDate || todayIso(),
      notes: inspection.notes || '',
      location: {
        province: inspection.province || '',
        district: inspection.district || '',
        sector: inspection.sector || '',
        cell: inspection.cell || '',
        village: inspection.village || '',
      },
    });
    resetFileState();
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

  function onLocationChange(location) {
    setForm((prev) => ({ ...prev, location }));
  }

  function onPdfSelected(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setFormError('Please choose a PDF inspection report.');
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

  async function buildPayload() {
    const { location } = form;
    const payload = {
      memberId: Number(form.memberId),
      visitDate: form.visitDate,
      notes: form.notes.trim() || null,
      province: location.province.trim(),
      district: location.district.trim(),
      sector: location.sector.trim(),
      cell: location.cell.trim(),
      village: location.village.trim(),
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
      setFormError('Select the mining site (member) you inspected.');
      return;
    }
    if (!form.visitDate) {
      setFormError('Visit date is required.');
      return;
    }
    const { location } = form;
    if (!location.province || !location.district) {
      setFormError('Province and district are required. Ask an administrator to set your operating area if they are missing.');
      return;
    }
    if (!location.sector || !location.cell || !location.village) {
      setFormError('Select sector, cell, and village for the inspection location.');
      return;
    }
    if (!editingInspection && !pdfFile) {
      setFormError('Attach the inspection report PDF.');
      return;
    }

    setSaving(true);
    try {
      const payload = await buildPayload();
      if (editingInspection?.id != null) {
        await updateEnvironmentalInspection(String(editingInspection.id), payload);
      } else {
        await createEnvironmentalInspection(payload);
      }
      setIsModalOpen(false);
      await fetchData();
    } catch (err) {
      setFormError(normalizeError(err));
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(inspection) {
    setDeleting(true);
    try {
      await deleteEnvironmentalInspection(String(inspection.id));
      setDeleteTarget(null);
      await fetchData();
    } catch (e) {
      setDeleteTarget(null);
      showFeedback(normalizeError(e), 'Could not delete environmental inspection');
    } finally {
      setDeleting(false);
    }
  }

  function canMutateInspection(inspection) {
    if (isCoordinatorView) return false;
    return canMutateOwnReport(inspection, currentUserId, 'staffId', {
      isAdmin: currentUser?.role === 'ADMIN',
    });
  }

  async function onApprove(inspection) {
    setReviewing(true);
    clearFeedback();
    try {
      await reviewEnvironmentalInspection(String(inspection.id), { approved: true });
      setViewInspection(null);
      await fetchData();
    } catch (e) {
      showFeedback(normalizeError(e), 'Could not approve inspection');
    } finally {
      setReviewing(false);
    }
  }

  async function submitReturn(feedbackText) {
    if (!returnTarget) return;
    setReviewing(true);
    clearFeedback();
    try {
      await reviewEnvironmentalInspection(String(returnTarget.id), {
        approved: false,
        rejectionReason: feedbackText,
      });
      setReturnTarget(null);
      setViewInspection(null);
      await fetchData();
    } catch (e) {
      showFeedback(normalizeError(e), 'Could not return inspection');
    } finally {
      setReviewing(false);
    }
  }

  const exportRows = useMemo(
    () =>
      filteredInspections.map((row) => ({
        visitDate: row.visitDate || '—',
        memberName: siteNameOf(row),
        staffName: row.staffName || '—',
        province: row.province || '—',
        district: row.district || '—',
        location: inspectionLocationLabel(row),
        report: row.hasPdf ? row.pdfFileName || 'Attached' : '—',
        status: formatSubmissionStatusShort(row.submissionStatus),
        notes: row.notes || '—',
      })),
    [filteredInspections, siteNameOf]
  );

  const showStaffColumn = isReviewer || isCoordinatorView;
  const registerView = isReviewer || isCoordinatorView;
  const canReviewHere = !isCoordinatorView && canReviewReports;

  const exportColumns = useMemo(() => {
    const cols = [
      { key: 'visitDate', label: 'Visit date' },
      { key: 'memberName', label: 'Mining site' },
    ];
    if (showStaffColumn) cols.push({ key: 'staffName', label: 'Environmentalist' });
    cols.push(
      { key: 'province', label: 'Province' },
      { key: 'district', label: 'District' },
      { key: 'location', label: 'Sector / Cell / Village' },
      { key: 'report', label: 'Report PDF' },
      { key: 'status', label: 'Status' },
      { key: 'notes', label: 'Notes' }
    );
    return cols;
  }, [showStaffColumn]);

  const exportMeta = useMemo(() => {
    const filters = {};
    if (statusFilter !== 'ALL') filters.Status = STATUS_FILTERS.find((f) => f.id === statusFilter)?.label || statusFilter;
    if (query.trim()) filters.Search = query.trim();
    return {
      title: registerView ? 'Environmental inspections register' : 'My environmental inspections',
      subtitle: isCoordinatorView
        ? 'Area-wide environmental inspection oversight register.'
        : 'Site environmental inspections with Rwanda administrative location.',
      generatedBy: {
        name: currentUser
          ? `${currentUser.firstName || ''} ${currentUser.lastName || ''}`.trim() || currentUser.email
          : '',
        email: currentUser?.email,
        role: currentUser?.role,
      },
      filters,
    };
  }, [currentUser, registerView, isCoordinatorView, query, statusFilter]);

  function onExportExcel() {
    exportReportToExcel({
      ...exportMeta,
      columns: exportColumns,
      rows: exportRows,
      filename: registerView ? 'environmental_inspections_register' : 'my_environmental_inspections',
    });
  }

  async function onExportPdf() {
    await exportReportToPdf({
      ...exportMeta,
      columns: exportColumns,
      rows: exportRows,
      filename: registerView ? 'environmental_inspections_register' : 'my_environmental_inspections',
    });
  }

  const canRecord =
    canRecordProp != null
      ? Boolean(canRecordProp) && !isCoordinatorView
      : (isReviewer || lockStaffLocation) && !isCoordinatorView;

  const hasFilters = query.trim() !== '' || statusFilter !== 'ALL';
  const thClass = 'whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-ink-muted';
  const isRevising = editingInspection?.submissionStatus === 'REJECTED';
  const formTitle = isRevising
    ? 'Revise environmental inspection'
    : editingInspection ? 'Update inspection' : 'Record environmental inspection';
  const assignedArea = [currentUser?.assignedDistrict, currentUser?.assignedProvince].filter(Boolean).join(', ');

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
                {registerView ? 'Environmental inspections' : 'My environmental inspections'}
              </h2>
              <p className="m-0 mt-1 max-w-2xl text-sm text-ink-muted">
                {isCoordinatorView
                  ? 'Area-wide oversight of environmental site inspections.'
                  : 'Record environmental site inspections with the report PDF. Province and district come from your operating area; pick the sector, cell and village for each visit.'}
              </p>
              {lockStaffLocation && assignedArea ? (
                <p className="m-0 mt-2 inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-3 py-1 text-xs font-semibold text-primary-hover">
                  <Icon name="pin" className="h-3.5 w-3.5" /> Operating area: {assignedArea}
                </p>
              ) : null}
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
                  <Icon name="plus" /> Record inspection
                </button>
              ) : null}
            </div>
          </header>

          {/* Stats */}
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Environmental inspection statistics">
            <StatTile
              icon="leaf"
              label={registerView ? 'Total inspections' : 'My inspections'}
              value={loading ? '…' : stats.total.toLocaleString()}
              hint={loading ? '' : `${stats.thisMonth.toLocaleString()} this month`}
            />
            <StatTile
              icon="grid"
              label="Mining sites"
              value={loading ? '…' : stats.sites.toLocaleString()}
              hint={loading ? '' : `${stats.districts.toLocaleString()} district${stats.districts === 1 ? '' : 's'}`}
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
                  placeholder="Search site, location, notes, staff…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="Search environmental inspections"
                  className={cx(inputBase, 'h-10 pl-10 pr-3.5')}
                />
              </div>
            </div>

            {loading ? (
              <SkeletonRows rows={5} />
            ) : filteredInspections.length === 0 ? (
              <EmptyState
                icon={hasFilters ? 'search' : 'leaf'}
                title={hasFilters ? 'No inspections match your filters' : 'No environmental inspections recorded yet'}
                text={
                  hasFilters
                    ? 'Try a different search or status.'
                    : canRecord ? 'Record your first site inspection with its report.' : 'Inspections will appear here once staff record them.'
                }
                action={
                  hasFilters ? (
                    <button type="button" className={btn('secondary')} onClick={() => { setQuery(''); setStatusFilter('ALL'); }}>
                      Clear filters
                    </button>
                  ) : canRecord ? (
                    <button type="button" className={btn('primary')} onClick={openCreateModal}>
                      <Icon name="plus" /> Record inspection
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
                        {showStaffColumn ? <th className={thClass}>Environmentalist</th> : null}
                        <th className={thClass}>Location</th>
                        <th className={thClass}>Report</th>
                        <th className={thClass}>Status</th>
                        <th className={cx(thClass, 'pr-5 text-right')}><span className="sr-only">Actions</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredInspections.map((row) => {
                        const siteName = siteNameOf(row);
                        const reviewable = canReviewHere && row.submissionStatus === 'PENDING';
                        const locationLabel = inspectionLocationLabel(row);
                        return (
                          <tr key={row.id} className="border-b border-border transition-colors last:border-b-0 hover:bg-[#fbfaf8]">
                            <td className="py-3.5 pl-5 pr-4 align-top">
                              <p className="m-0 max-w-[240px] truncate font-semibold text-ink-heading" title={siteName}>{siteName}</p>
                              <p
                                className={cx('m-0 max-w-[240px] truncate text-xs', row.notes?.trim() ? 'text-ink-muted' : 'italic text-ink-faint')}
                                title={row.notes || undefined}
                              >
                                {row.notes?.trim() || 'No notes'}
                              </p>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3.5 align-top">
                              <p className="m-0 text-ink-heading">{formatDate(row.visitDate)}</p>
                              <p className="m-0 text-xs text-ink-muted">{formatWeekday(row.visitDate)}</p>
                            </td>
                            {showStaffColumn ? (
                              <td className="px-4 py-3.5 align-top">
                                <div className="flex items-center gap-2">
                                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary-soft text-[10px] font-bold text-primary" aria-hidden="true">
                                    {initialsOf(row.staffName)}
                                  </span>
                                  <span className="max-w-[160px] truncate text-ink-heading" title={row.staffName || undefined}>{row.staffName || '—'}</span>
                                </div>
                              </td>
                            ) : null}
                            <td className="px-4 py-3.5 align-top">
                              <p className="m-0 flex max-w-[240px] items-center gap-1.5 text-ink-heading" title={locationLabel !== '—' ? locationLabel : undefined}>
                                <Icon name="pin" className="h-3.5 w-3.5 shrink-0 text-ink-faint" />
                                <span className="truncate">{locationLabel}</span>
                              </p>
                              <p className="m-0 max-w-[240px] truncate pl-5 text-xs text-ink-muted">{row.district || '—'}</p>
                            </td>
                            <td className="max-w-[200px] px-4 py-3.5 align-top">
                              {row.hasPdf ? <PdfChip name={row.pdfFileName} onClick={() => openSavedPdfViewer(row)} /> : <span className="text-ink-faint">No file</span>}
                            </td>
                            <td className="px-4 py-3.5 align-top"><StatusBadge status={row.submissionStatus} /></td>
                            <td className="py-3.5 pl-4 pr-5 text-right align-top">
                              <button type="button" className={btn(reviewable ? 'soft' : 'secondary', 'sm')} onClick={() => setViewInspection(row)}>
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
                  {filteredInspections.map((row) => {
                    const siteName = siteNameOf(row);
                    const reviewable = canReviewHere && row.submissionStatus === 'PENDING';
                    return (
                      <li key={row.id} className="p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="m-0 truncate font-semibold text-ink-heading">{siteName}</p>
                            <p className="m-0 text-xs text-ink-muted">
                              {formatDate(row.visitDate)}
                              {showStaffColumn && row.staffName ? ` · ${row.staffName}` : ''}
                            </p>
                          </div>
                          <StatusBadge status={row.submissionStatus} />
                        </div>
                        {row.notes?.trim() ? <p className="m-0 mt-2 line-clamp-2 text-sm text-ink">{row.notes}</p> : null}
                        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-rma bg-canvas px-3 py-2.5 text-sm">
                          <span className="inline-flex min-w-0 items-center gap-1.5 text-ink-heading">
                            <Icon name="pin" className="h-3.5 w-3.5 shrink-0 text-ink-faint" />
                            <span className="truncate">{inspectionFullLocationLabel(row)}</span>
                          </span>
                          {row.hasPdf ? <PdfChip name={row.pdfFileName} onClick={() => openSavedPdfViewer(row)} /> : null}
                        </div>
                        <button type="button" className={btn(reviewable ? 'soft' : 'secondary', 'sm', 'mt-3 w-full')} onClick={() => setViewInspection(row)}>
                          <Icon name={reviewable ? 'check' : 'eye'} /> {reviewable ? 'Review inspection' : 'View details'}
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

      {/* ======================= Record / edit inspection ======================= */}
      <Modal open={isModalOpen} onClose={closeModal} labelledBy="ei-form-title" size="max-w-2xl">
        <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
          <ModalHeader
            id="ei-form-title"
            icon={editingInspection ? 'edit' : 'leaf'}
            title={formTitle}
            subtitle={
              isRevising
                ? 'Address the reviewer feedback, then resubmit for review.'
                : editingInspection
                  ? 'Update the inspection details or replace the report.'
                  : 'Pick the site and location, attach the report and add your observations.'
            }
            onClose={closeModal}
          />
          <ModalBody>
            {isRevising ? (
              <RejectionNotice
                reviewerName={editingInspection.reviewerName}
                rejectionReason={editingInspection.rejectionReason}
                canRevise={canReviseOwnReport(editingInspection, currentUserId, 'staffId', { isAdmin: currentUser?.role === 'ADMIN' })}
              />
            ) : null}

            {formError ? <Alert onDismiss={() => setFormError('')}>{formError}</Alert> : null}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_200px]">
              <Field label="Mining site" required>
                <select name="memberId" value={form.memberId} onChange={onFieldChange} required className={cx(inputMd, 'cursor-pointer')}>
                  <option value="">Select the site you inspected…</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>{m.companyName}</option>
                  ))}
                </select>
              </Field>
              <Field label="Visit date" required>
                <input type="date" name="visitDate" value={form.visitDate} onChange={onFieldChange} required className={inputMd} />
              </Field>
            </div>

            {/* Location */}
            <section className="rounded-rma border border-border bg-canvas p-4">
              <div className="mb-3 flex items-center gap-2">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-surface text-primary shadow-sm">
                  <Icon name="pin" />
                </span>
                <div className="min-w-0">
                  <p className="m-0 text-sm font-semibold text-ink-heading">
                    Inspection location <span className="text-danger">*</span>
                  </p>
                  <p className="m-0 text-xs text-ink-muted">
                    {lockStaffLocation
                      ? 'Province and district come from your operating area.'
                      : 'Choose the province, district, sector, cell and village.'}
                  </p>
                </div>
              </div>
              <div className={CASCADE_STYLES}>
                <LocationCascade
                  value={form.location}
                  onChange={onLocationChange}
                  required
                  disabled={saving}
                  lockProvince={lockStaffLocation}
                  lockDistrict={lockStaffLocation}
                />
              </div>
            </section>

            {/* Report */}
            <div>
              <p className="m-0 mb-1.5 text-sm font-medium text-ink-heading">
                Inspection report PDF {!editingInspection ? <span className="text-danger">*</span> : null}
              </p>
              <input ref={pdfInputRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={onPdfSelected} />

              {pdfFile || editingInspection?.hasPdf ? (
                <div className={cx('flex flex-col gap-3 rounded-rma border p-3 sm:flex-row sm:items-center', pdfFile ? 'border-success-border bg-success-bg' : 'border-border bg-canvas')}>
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="grid h-11 w-10 shrink-0 place-items-center rounded-lg bg-danger-bg text-[10px] font-extrabold tracking-wide text-danger">PDF</span>
                    <div className="min-w-0">
                      <p className="m-0 truncate text-sm font-semibold text-ink-heading">
                        {pdfFile ? pdfFile.name : editingInspection.pdfFileName || 'environmental-inspection.pdf'}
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
                      onClick={() => (pdfFile ? openLocalPdfPreview(pdfFile) : openSavedPdfViewer(editingInspection))}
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
                  <span className="text-xs text-ink-muted">PDF only · max 5 MB</span>
                </button>
              )}
            </div>

            <Field label="Inspection notes" hint={`${form.notes.length.toLocaleString()} / ${NOTES_MAX.toLocaleString()} characters`}>
              <textarea
                name="notes"
                value={form.notes}
                onChange={onFieldChange}
                rows={4}
                maxLength={NOTES_MAX}
                placeholder="Environmental observations, compliance notes, follow-up actions…"
                className={textareaMd}
              />
            </Field>
          </ModalBody>
          <ModalFooter>
            <button type="button" className={btn('secondary')} onClick={closeModal} disabled={saving}>Cancel</button>
            <button type="submit" className={btn('primary')} disabled={saving}>
              {saving ? <Spinner /> : <Icon name={editingInspection ? 'tick' : 'upload'} />}
              {saving
                ? 'Saving…'
                : isRevising ? 'Resubmit for review' : editingInspection ? 'Save changes' : 'Save inspection'}
            </button>
          </ModalFooter>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        busy={deleting}
        title="Delete inspection?"
        message={
          deleteTarget ? (
            <>
              The inspection at <span className="font-semibold text-ink-heading">{siteNameOf(deleteTarget)}</span> on{' '}
              <span className="font-semibold text-ink-heading">{formatDate(deleteTarget.visitDate)}</span> will be permanently removed.
            </>
          ) : ''
        }
        confirmLabel="Yes, delete"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => onDelete(deleteTarget)}
      />

      <EnvironmentalInspectionViewModal
        inspection={viewInspection}
        siteName={viewInspection ? (viewInspection.memberName || memberMap.get(String(viewInspection.memberId)) || 'Mining site') : ''}
        reviewing={reviewing}
        canMutate={viewInspection ? canMutateInspection(viewInspection) : false}
        canRevise={viewInspection ? canReviseOwnReport(viewInspection, currentUserId, 'staffId', { isAdmin: currentUser?.role === 'ADMIN' }) : false}
        canReviewReports={canReviewHere}
        onClose={() => setViewInspection(null)}
        onEdit={() => {
          openEditModal(viewInspection);
          setViewInspection(null);
        }}
        onDelete={() => {
          setDeleteTarget(viewInspection);
          setViewInspection(null);
        }}
        onApprove={() => onApprove(viewInspection)}
        onReturn={() => {
          setReturnTarget(viewInspection);
          setViewInspection(null);
        }}
        onViewPdf={() => {
          openSavedPdfViewer(viewInspection);
          setViewInspection(null);
        }}
        onDownloadPdf={() => {
          downloadEnvironmentalInspectionPdf(viewInspection.id, viewInspection.pdfFileName || 'environmental-inspection.pdf');
        }}
      />

      {returnTarget ? (
        <StaffReportReturnModal
          title="Return inspection to staff"
          reportLabel="inspection"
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
