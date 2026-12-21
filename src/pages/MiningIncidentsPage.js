import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { clearStoredToken } from '../auth/authStorage';
import { isMineEngineerStaffUser } from '../auth/authSession';
import LocationCascade from '../components/LocationCascade';
import FeedbackModal from '../components/FeedbackModal';
import { useFeedbackModal } from '../hooks/useFeedbackModal';
import {
  createMiningIncident,
  deleteMiningIncident,
  downloadMiningIncidentPdf,
  fetchMiningIncidentPdfBlob,
  listMiningIncidentMemberOptions,
  listMiningIncidents,
  reviewMiningIncident,
  updateMiningIncident,
} from '../services/miningIncidentService';
import StaffReportReturnModal from '../components/StaffReportReturnModal';
import PdfViewerModal from '../components/PdfViewerModal';
import { canMutateOwnReport, canReviseOwnReport, formatSubmissionStatusShort } from '../utils/staffReportStatus';
import { ApiError } from '../services/userService';
import {
  INCIDENT_TYPES,
  INVESTIGATION_STATUS,
  SEVERITY_LEVELS,
  SHIFT_OPTIONS,
  formatMiningIncidentLocation,
  formatPersonNamesList,
  incidentTypeLabel,
  investigationStatusLabel,
  severityLabel,
  shiftLabel,
} from '../utils/miningIncidentFormat';
import { exportReportToExcel, exportReportToPdf } from '../utils/reportExport';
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

const TEXT_MAX = 2000;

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

const SEVERITY_STYLES = {
  FATAL: {
    badge: 'border-danger bg-danger text-white',
    tile: 'border-danger bg-danger-bg text-danger',
    dot: 'bg-danger',
  },
  MAJOR: {
    badge: 'border-danger-border bg-danger-bg text-danger',
    tile: 'border-danger-border bg-danger-bg text-danger',
    dot: 'bg-danger',
  },
  MODERATE: {
    badge: 'border-warning-border bg-warning-bg text-warning',
    tile: 'border-warning-border bg-warning-bg text-warning',
    dot: 'bg-warning',
  },
  MINOR: {
    badge: 'border-border bg-canvas text-ink-muted',
    tile: 'border-primary-border bg-primary-soft text-primary-hover',
    dot: 'bg-ink-faint',
  },
};

const SEVERITY_HINTS = {
  MINOR: 'First aid, no lost time',
  MODERATE: 'Medical treatment or damage',
  MAJOR: 'Serious injury or stoppage',
  FATAL: 'Loss of life',
};

const INVESTIGATION_TONES = {
  OPEN: 'warning',
  IN_PROGRESS: 'primary',
  CLOSED: 'success',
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
    incidentDate: todayIso(),
    incidentTime: '',
    incidentType: '',
    severity: '',
    shift: '',
    workArea: '',
    location: staffAssignedLocation(user),
    personsInjured: '0',
    fatalities: '0',
    injuredPersonNames: '',
    deceasedPersonNames: '',
    equipmentInvolved: '',
    immediateCause: '',
    correctiveActions: '',
    operationsSuspended: false,
    investigationStatus: 'OPEN',
    notes: '',
  };
}

function incidentLocationLabel(row) {
  return formatMiningIncidentLocation(row);
}

function incidentLocationParts(row) {
  const village = String(row?.village || '').trim();
  const sector = String(row?.sector || '').trim();
  const cell = String(row?.cell || '').trim();
  const secondary = [sector, cell].filter(Boolean).join(' · ');
  return {
    primary: village || cell || sector || '—',
    secondary: village ? secondary : [cell].filter(Boolean).join(' · '),
    full: incidentLocationLabel(row),
  };
}

function casualtyNamesTitle(row) {
  const parts = [];
  const injured = formatPersonNamesList(row.injuredPersonNames);
  const deceased = formatPersonNamesList(row.deceasedPersonNames);
  if (injured && injured !== '—') parts.push(`Injured: ${injured}`);
  if (deceased && deceased !== '—') parts.push(`Deceased: ${deceased}`);
  return parts.join('\n') || undefined;
}

function normalizeError(error) {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Your session expired. Please sign in again.';
    if (error.status === 403) return 'You do not have permission to record mining incidents.';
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

/** Split a yyyy-mm-dd value into the pieces of the table's calendar tile. */
function dateParts(value) {
  const d = value ? new Date(`${String(value).slice(0, 10)}T12:00:00`) : null;
  if (!d || Number.isNaN(d.getTime())) return { day: '—', month: '', year: '' };
  return {
    day: d.getDate(),
    month: d.toLocaleDateString('en-GB', { month: 'short' }),
    year: d.getFullYear(),
  };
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

function formatTime(value) {
  return value ? String(value).slice(0, 5) : '';
}

function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/* ---------- small pieces ---------- */

function StatusBadge({ status }) {
  const key = String(status || '').toUpperCase();
  const meta = STATUS_META[key] || { tone: 'neutral' };
  return <Badge tone={meta.tone} icon={meta.icon}>{formatSubmissionStatusShort(status)}</Badge>;
}

function SeverityBadge({ severity }) {
  const key = String(severity || '').toUpperCase();
  const style = SEVERITY_STYLES[key];
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold',
        style ? style.badge : 'border-border bg-canvas text-ink-muted'
      )}
    >
      <span className={cx('h-1.5 w-1.5 rounded-full', key === 'FATAL' ? 'bg-white' : style?.dot || 'bg-ink-faint')} />
      {severityLabel(severity)}
    </span>
  );
}

function InvestigationBadge({ status }) {
  const key = String(status || '').toUpperCase();
  return <Badge tone={INVESTIGATION_TONES[key] || 'neutral'} dot>{investigationStatusLabel(status)}</Badge>;
}

function CasualtyChips({ injured, fatalities, title }) {
  return (
    <div className="flex flex-wrap gap-1.5" title={title}>
      <span
        className={cx(
          'inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums',
          injured ? 'bg-warning-bg text-warning' : 'bg-canvas text-ink-faint'
        )}
      >
        {injured} injured
      </span>
      <span
        className={cx(
          'inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums',
          fatalities ? 'bg-danger text-white' : 'bg-canvas text-ink-faint'
        )}
      >
        {fatalities} deceased
      </span>
    </div>
  );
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

function StepTitle({ n, title, hint }) {
  return (
    <div className="mb-3 flex items-start gap-3">
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-white">{n}</span>
      <div className="min-w-0">
        <h4 className="m-0 text-sm font-semibold text-ink-heading">{title}</h4>
        {hint ? <p className="m-0 mt-0.5 text-xs text-ink-muted">{hint}</p> : null}
      </div>
    </div>
  );
}

function CountStepper({ label, name, value, onChange, tone = 'warning', disabled }) {
  const n = Number(value) || 0;
  const set = (next) => onChange({ target: { name, value: String(Math.max(0, next)), type: 'number' } });
  const active = n > 0;
  return (
    <div
      className={cx(
        'rounded-rma border p-3 transition',
        active ? (tone === 'danger' ? 'border-danger-border bg-danger-bg' : 'border-warning-border bg-warning-bg') : 'border-border bg-surface'
      )}
    >
      <p className={cx('m-0 mb-2 text-xs font-semibold uppercase tracking-wide', active ? (tone === 'danger' ? 'text-danger' : 'text-warning') : 'text-ink-muted')}>
        {label}
      </p>
      <div className="flex items-center gap-2">
        <IconButton icon="minus" label={`Decrease ${label.toLowerCase()}`} onClick={() => set(n - 1)} disabled={disabled || n <= 0} />
        <input
          type="number"
          name={name}
          min="0"
          value={value}
          onChange={onChange}
          disabled={disabled}
          aria-label={label}
          className={cx(inputBase, 'h-10 min-w-0 flex-1 px-2 text-center text-lg font-bold tabular-nums')}
        />
        <IconButton icon="plus" label={`Increase ${label.toLowerCase()}`} onClick={() => set(n + 1)} disabled={disabled} />
      </div>
    </div>
  );
}

function PdfChip({ name, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={name || 'Open incident report'}
      className="inline-flex max-w-full cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface py-1 pl-1 pr-2.5 text-xs font-semibold text-ink-heading transition hover:border-primary-border hover:bg-primary-soft hover:text-primary-hover"
    >
      <span className="grid h-6 w-8 shrink-0 place-items-center rounded-md bg-danger-bg text-[9px] font-extrabold tracking-wide text-danger">PDF</span>
      <span className="truncate">{name || 'Incident report'}</span>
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
      {canRevise ? <p className="m-0 mt-2 text-xs font-semibold text-danger">Revise the report and resubmit it for review.</p> : null}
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

function TextBlock({ title, text, empty = 'Not recorded.' }) {
  return (
    <div>
      <p className="m-0 mb-1 text-xs text-ink-muted">{title}</p>
      <p
        className={cx(
          'm-0 whitespace-pre-wrap rounded-lg bg-canvas px-3 py-2 text-sm leading-relaxed',
          text?.trim() ? 'text-ink-heading' : 'italic text-ink-faint'
        )}
      >
        {text?.trim() || empty}
      </p>
    </div>
  );
}

/* ---------- view modal ---------- */

function MiningIncidentViewModal({
  incident,
  companyName,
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
  if (!incident) return null;

  const location = incidentLocationParts(incident);
  const injured = Number(incident.personsInjured) || 0;
  const fatalities = Number(incident.fatalities) || 0;
  const injuredNames = formatPersonNamesList(incident.injuredPersonNames);
  const deceasedNames = formatPersonNamesList(incident.deceasedPersonNames);
  const canReview = canReviewReports && incident.submissionStatus === 'PENDING';
  const isFatal = String(incident.severity || '').toUpperCase() === 'FATAL' || fatalities > 0;
  const time = formatTime(incident.incidentTime);

  return (
    <Modal open onClose={close} labelledBy="mi-view-title" size="max-w-3xl">
      {/* Hero */}
      <div
        className={cx(
          'relative bg-gradient-to-br px-6 pb-5 pt-5 text-white',
          isFatal ? 'from-[#9f1d1d] to-[#6b1010]' : 'from-primary to-primary-hover'
        )}
      >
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
          Mining incident · {formatDate(incident.incidentDate)}{time ? ` at ${time}` : ''}
        </p>
        <h3 id="mi-view-title" className="m-0 mt-1 pr-10 text-xl font-bold">{companyName}</h3>
        <p className="m-0 text-sm text-white/80">{incidentTypeLabel(incident.incidentType)}</p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <SeverityBadge severity={incident.severity} />
          <InvestigationBadge status={incident.investigationStatus} />
          <StatusBadge status={incident.submissionStatus} />
          {incident.shift ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
              <Icon name="clock" className="h-3.5 w-3.5" /> {shiftLabel(incident.shift)}
            </span>
          ) : null}
          {incident.operationsSuspended ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
              <Icon name="alert" className="h-3.5 w-3.5" /> Operations suspended
            </span>
          ) : null}
        </div>
      </div>

      <ModalBody>
        {incident.submissionStatus === 'REJECTED' ? (
          <RejectionNotice reviewerName={incident.reviewerName} rejectionReason={incident.rejectionReason} canRevise={canRevise} />
        ) : null}

        {/* Casualties */}
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className={cx('rounded-rma border p-4', injured ? 'border-warning-border bg-warning-bg' : 'border-border bg-canvas')}>
            <p className={cx('m-0 text-xs font-semibold uppercase tracking-wide', injured ? 'text-warning' : 'text-ink-muted')}>Injured</p>
            <p className={cx('m-0 mt-0.5 text-2xl font-bold tabular-nums', injured ? 'text-warning' : 'text-ink-heading')}>{injured}</p>
            {injuredNames !== '—' ? <p className="m-0 mt-1 text-sm text-ink-heading">{injuredNames}</p> : null}
          </div>
          <div className={cx('rounded-rma border p-4', fatalities ? 'border-danger-border bg-danger-bg' : 'border-border bg-canvas')}>
            <p className={cx('m-0 text-xs font-semibold uppercase tracking-wide', fatalities ? 'text-danger' : 'text-ink-muted')}>Deceased</p>
            <p className={cx('m-0 mt-0.5 text-2xl font-bold tabular-nums', fatalities ? 'text-danger' : 'text-ink-heading')}>{fatalities}</p>
            {deceasedNames !== '—' ? <p className="m-0 mt-1 text-sm font-medium text-danger">{deceasedNames}</p> : null}
          </div>
        </section>

        <section>
          <h4 className="m-0 mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Incident summary</h4>
          <dl className="m-0 grid grid-cols-1 gap-x-6 gap-y-3 rounded-rma border border-border p-4 sm:grid-cols-2">
            <Detail label="Date">{formatDate(incident.incidentDate)}{time ? ` · ${time}` : ''}</Detail>
            <Detail label="Mining company">{companyName}</Detail>
            <Detail label="Type">{incidentTypeLabel(incident.incidentType)}</Detail>
            <Detail label="Severity"><SeverityBadge severity={incident.severity} /></Detail>
            <Detail label="Work area">{incident.workArea || '—'}</Detail>
            <Detail label="Shift">{shiftLabel(incident.shift)}</Detail>
            <Detail label="Equipment involved">{incident.equipmentInvolved || '—'}</Detail>
            <Detail label="Operations suspended">{incident.operationsSuspended ? 'Yes' : 'No'}</Detail>
            {incident.staffName ? <Detail label="Mine engineer">{incident.staffName}</Detail> : null}
            {incident.reviewerName ? <Detail label="Reviewed by">{incident.reviewerName}</Detail> : null}
          </dl>
        </section>

        <section>
          <h4 className="m-0 mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Location</h4>
          <dl className="m-0 grid grid-cols-2 gap-x-6 gap-y-3 rounded-rma border border-border p-4 sm:grid-cols-4">
            <Detail label="District">{incident.district || '—'}</Detail>
            <Detail label="Sector">{incident.sector || '—'}</Detail>
            <Detail label="Cell">{incident.cell || '—'}</Detail>
            <Detail label="Village">{incident.village || location.primary}</Detail>
          </dl>
          <p className="m-0 mt-2 flex items-center gap-1.5 text-xs text-ink-muted">
            <Icon name="pin" className="h-3.5 w-3.5" /> {location.full}
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h4 className="m-0 text-xs font-semibold uppercase tracking-wide text-ink-muted">Investigation & response</h4>
          <div className="flex items-center gap-2 text-sm text-ink-muted">
            Investigation status: <InvestigationBadge status={incident.investigationStatus} />
          </div>
          <TextBlock title="Immediate cause" text={incident.immediateCause} />
          <TextBlock title="Corrective actions taken" text={incident.correctiveActions} />
          <TextBlock title="Additional notes" text={incident.notes} empty="No notes recorded." />
        </section>

        <section>
          <h4 className="m-0 mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Incident report</h4>
          {incident.hasPdf ? (
            <div className="flex flex-col gap-3 rounded-rma border border-border bg-canvas p-3 sm:flex-row sm:items-center">
              <span className="grid h-11 w-10 shrink-0 place-items-center rounded-lg bg-danger-bg text-[10px] font-extrabold tracking-wide text-danger">PDF</span>
              <div className="min-w-0 flex-1">
                <p className="m-0 truncate text-sm font-semibold text-ink-heading">{incident.pdfFileName || 'mining-incident.pdf'}</p>
                <p className="m-0 text-xs text-ink-muted">Attached incident report</p>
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
                  <Icon name="edit" /> {incident.submissionStatus === 'REJECTED' ? 'Revise & resubmit' : 'Edit report'}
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

export default function MiningIncidentsPage({
  embedded = false,
  currentUserId = null,
  isReviewer = false,
  currentUser = null,
  canRecord: canRecordProp = null,
  canReviewReports = false,
}) {
  const lockStaffLocation = isMineEngineerStaffUser(currentUser) && !isReviewer;
  const showEngineerColumn = isReviewer || lockStaffLocation;
  const [incidents, setIncidents] = useState([]);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const { feedback, showFeedback, clearFeedback } = useFeedbackModal();
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [severityFilter, setSeverityFilter] = useState('ALL');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingIncident, setEditingIncident] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [viewIncident, setViewIncident] = useState(null);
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

  async function openSavedPdfViewer(incident) {
    const fileName = incident.pdfFileName || 'mining-incident.pdf';
    setPdfViewer({
      title: incident.memberName || 'Mining incident report',
      fileName,
      blobUrl: null,
      loading: true,
      error: '',
      download: () => downloadMiningIncidentPdf(incident.id, fileName),
    });
    try {
      const blob = await fetchMiningIncidentPdfBlob(incident.id);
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
      const incidentData = await listMiningIncidents();
      setIncidents(Array.isArray(incidentData) ? incidentData : []);
      try {
        const memberData = await listMiningIncidentMemberOptions();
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
      showFeedback(normalizeError(e), 'Could not load mining incidents');
      setIncidents([]);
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

  const companyOf = useCallback(
    (row) => row.memberName || memberMap.get(String(row.memberId)) || '—',
    [memberMap]
  );

  const stats = useMemo(() => {
    const now = new Date();
    const byStatus = { PENDING: 0, APPROVED: 0, REJECTED: 0 };
    const bySeverity = { MINOR: 0, MODERATE: 0, MAJOR: 0, FATAL: 0 };
    let injured = 0;
    let fatalities = 0;
    let openInvestigations = 0;
    let thisMonth = 0;
    incidents.forEach((row) => {
      const status = String(row.submissionStatus || '').toUpperCase();
      if (byStatus[status] != null) byStatus[status] += 1;
      const sev = String(row.severity || '').toUpperCase();
      if (bySeverity[sev] != null) bySeverity[sev] += 1;
      injured += Number(row.personsInjured) || 0;
      fatalities += Number(row.fatalities) || 0;
      if (String(row.investigationStatus || '').toUpperCase() !== 'CLOSED') openInvestigations += 1;
      if (row.incidentDate) {
        const d = new Date(`${String(row.incidentDate).slice(0, 10)}T12:00:00`);
        if (d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear()) thisMonth += 1;
      }
    });
    return { total: incidents.length, byStatus, bySeverity, injured, fatalities, openInvestigations, thisMonth };
  }, [incidents]);

  const filteredIncidents = useMemo(() => {
    const q = query.trim().toLowerCase();
    return incidents.filter((row) => {
      if (statusFilter !== 'ALL' && String(row.submissionStatus || '').toUpperCase() !== statusFilter) return false;
      if (severityFilter !== 'ALL' && String(row.severity || '').toUpperCase() !== severityFilter) return false;
      if (!q) return true;
      return [
        row.memberName,
        row.staffName,
        row.incidentType,
        row.severity,
        row.workArea,
        row.notes,
        row.injuredPersonNames,
        row.deceasedPersonNames,
        row.district,
        row.incidentDate,
        incidentTypeLabel(row.incidentType),
        severityLabel(row.severity),
        investigationStatusLabel(row.investigationStatus),
        incidentLocationLabel(row),
      ]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(q));
    });
  }, [incidents, query, statusFilter, severityFilter]);

  function resetFileState() {
    setPdfFile(null);
    setPdfDragActive(false);
    setFormError('');
    if (pdfInputRef.current) pdfInputRef.current.value = '';
  }

  function openCreateModal() {
    setEditingIncident(null);
    setForm(emptyForm(currentUser));
    resetFileState();
    clearFeedback();
    setIsModalOpen(true);
  }

  function openEditModal(incident) {
    setEditingIncident(incident);
    setForm({
      memberId: incident.memberId != null ? String(incident.memberId) : '',
      incidentDate: incident.incidentDate || todayIso(),
      incidentTime: incident.incidentTime ? String(incident.incidentTime).slice(0, 5) : '',
      incidentType: incident.incidentType || '',
      severity: incident.severity || '',
      shift: incident.shift || '',
      workArea: incident.workArea || '',
      location: {
        province: incident.province || '',
        district: incident.district || '',
        sector: incident.sector || '',
        cell: incident.cell || '',
        village: incident.village || '',
      },
      personsInjured: incident.personsInjured != null ? String(incident.personsInjured) : '0',
      fatalities: incident.fatalities != null ? String(incident.fatalities) : '0',
      injuredPersonNames: incident.injuredPersonNames || '',
      deceasedPersonNames: incident.deceasedPersonNames || '',
      equipmentInvolved: incident.equipmentInvolved || '',
      immediateCause: incident.immediateCause || '',
      correctiveActions: incident.correctiveActions || '',
      operationsSuspended: Boolean(incident.operationsSuspended),
      investigationStatus: incident.investigationStatus || 'OPEN',
      notes: incident.notes || '',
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
    const { name, value, type, checked } = e.target;
    setForm((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
  }

  function setField(name, value) {
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  function onLocationChange(location) {
    setForm((prev) => ({ ...prev, location }));
  }

  function onPdfSelected(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setFormError('Please choose a PDF incident report.');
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
      incidentDate: form.incidentDate,
      incidentTime: form.incidentTime.trim() || null,
      incidentType: form.incidentType,
      severity: form.severity,
      shift: form.shift.trim() || null,
      workArea: form.workArea.trim() || null,
      province: location.province.trim(),
      district: location.district.trim(),
      sector: location.sector.trim(),
      cell: location.cell.trim(),
      village: location.village.trim(),
      personsInjured: Number(form.personsInjured) || 0,
      fatalities: Number(form.fatalities) || 0,
      injuredPersonNames: form.injuredPersonNames.trim() || null,
      deceasedPersonNames: form.deceasedPersonNames.trim() || null,
      equipmentInvolved: form.equipmentInvolved.trim() || null,
      immediateCause: form.immediateCause.trim() || null,
      correctiveActions: form.correctiveActions.trim() || null,
      operationsSuspended: Boolean(form.operationsSuspended),
      investigationStatus: form.investigationStatus,
      notes: form.notes.trim() || null,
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
      setFormError('Select the mining company where the incident occurred.');
      return;
    }
    if (!form.incidentDate || !form.incidentType || !form.severity || !form.investigationStatus) {
      setFormError('Incident date, type, severity, and investigation status are required.');
      return;
    }
    const { location } = form;
    if (!location.province || !location.district) {
      setFormError('Province and district are required. Ask an administrator to set your operating area if they are missing.');
      return;
    }
    if (!location.sector || !location.cell || !location.village) {
      setFormError('Select district, sector, cell, and village for the incident location.');
      return;
    }
    const fatalitiesCount = Number(form.fatalities) || 0;
    if (fatalitiesCount > 0 && !form.deceasedPersonNames.trim()) {
      setFormError('Enter the full names of people who died in the accident.');
      return;
    }
    const injuredCount = Number(form.personsInjured) || 0;
    if (injuredCount > 0 && !form.injuredPersonNames.trim()) {
      setFormError('Enter the names of injured persons when injuries are recorded.');
      return;
    }
    if (!editingIncident && !pdfFile) {
      setFormError('Attach the incident report PDF.');
      return;
    }

    setSaving(true);
    try {
      const payload = await buildPayload();
      if (editingIncident?.id != null) {
        await updateMiningIncident(String(editingIncident.id), payload);
      } else {
        await createMiningIncident(payload);
      }
      setIsModalOpen(false);
      await fetchData();
    } catch (err) {
      setFormError(normalizeError(err));
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(incident) {
    setDeleting(true);
    try {
      await deleteMiningIncident(String(incident.id));
      setDeleteTarget(null);
      await fetchData();
    } catch (e) {
      setDeleteTarget(null);
      showFeedback(normalizeError(e), 'Could not delete mining incident');
    } finally {
      setDeleting(false);
    }
  }

  function canMutateIncident(incident) {
    return canMutateOwnReport(incident, currentUserId, 'staffId', {
      isAdmin: currentUser?.role === 'ADMIN',
    });
  }

  async function onApprove(incident) {
    setReviewing(true);
    clearFeedback();
    try {
      await reviewMiningIncident(String(incident.id), { approved: true });
      setViewIncident(null);
      await fetchData();
    } catch (e) {
      showFeedback(normalizeError(e), 'Could not approve incident report');
    } finally {
      setReviewing(false);
    }
  }

  async function submitReturn(feedbackText) {
    if (!returnTarget) return;
    setReviewing(true);
    clearFeedback();
    try {
      await reviewMiningIncident(String(returnTarget.id), {
        approved: false,
        rejectionReason: feedbackText,
      });
      setReturnTarget(null);
      setViewIncident(null);
      await fetchData();
    } catch (e) {
      showFeedback(normalizeError(e), 'Could not return incident report');
    } finally {
      setReviewing(false);
    }
  }

  const exportRows = useMemo(
    () =>
      filteredIncidents.map((row) => ({
        incidentDate: row.incidentDate || '—',
        memberName: companyOf(row),
        staffName: row.staffName || '—',
        incidentType: incidentTypeLabel(row.incidentType),
        severity: severityLabel(row.severity),
        workArea: row.workArea || '—',
        district: row.district || '—',
        location: incidentLocationLabel(row),
        personsInjured: row.personsInjured ?? 0,
        injuredNames: formatPersonNamesList(row.injuredPersonNames),
        fatalities: row.fatalities ?? 0,
        deceasedNames: formatPersonNamesList(row.deceasedPersonNames),
        investigationStatus: investigationStatusLabel(row.investigationStatus),
        status: formatSubmissionStatusShort(row.submissionStatus),
        report: row.hasPdf ? row.pdfFileName || 'Attached' : '—',
        notes: row.notes || '—',
      })),
    [filteredIncidents, companyOf]
  );

  const exportColumns = useMemo(() => {
    const cols = [
      { key: 'incidentDate', label: 'Incident date' },
      { key: 'memberName', label: 'Mining company' },
    ];
    if (showEngineerColumn) cols.push({ key: 'staffName', label: 'Mine engineer' });
    cols.push(
      { key: 'incidentType', label: 'Incident type' },
      { key: 'severity', label: 'Severity' },
      { key: 'workArea', label: 'Work area' },
      { key: 'district', label: 'District' },
      { key: 'location', label: 'Sector · Cell · Village' },
      { key: 'personsInjured', label: 'Injured' },
      { key: 'injuredNames', label: 'Injured persons' },
      { key: 'fatalities', label: 'Fatalities' },
      { key: 'deceasedNames', label: 'Deceased persons' },
      { key: 'investigationStatus', label: 'Investigation' },
      { key: 'status', label: 'Status' },
      { key: 'report', label: 'Report PDF' },
      { key: 'notes', label: 'Notes' }
    );
    return cols;
  }, [showEngineerColumn]);

  const exportMeta = useMemo(() => {
    const filters = {};
    if (statusFilter !== 'ALL') filters.Status = STATUS_FILTERS.find((f) => f.id === statusFilter)?.label || statusFilter;
    if (severityFilter !== 'ALL') filters.Severity = severityLabel(severityFilter);
    if (query.trim()) filters.Search = query.trim();
    return {
      title: isReviewer ? 'Mining incidents register' : 'Mining incidents in your operating area',
      subtitle: 'Operational accidents and safety incidents at mining sites.',
      generatedBy: {
        name: currentUser
          ? `${currentUser.firstName || ''} ${currentUser.lastName || ''}`.trim() || currentUser.email
          : '',
        email: currentUser?.email,
        role: currentUser?.role,
      },
      filters,
    };
  }, [currentUser, isReviewer, query, statusFilter, severityFilter]);

  function onExportExcel() {
    exportReportToExcel({
      ...exportMeta,
      columns: exportColumns,
      rows: exportRows,
      filename: isReviewer ? 'mining_incidents_register' : 'my_mining_incidents',
    });
  }

  async function onExportPdf() {
    await exportReportToPdf({
      ...exportMeta,
      columns: exportColumns,
      rows: exportRows,
      filename: isReviewer ? 'mining_incidents_register' : 'my_mining_incidents',
    });
  }

  const canRecord = canRecordProp != null ? Boolean(canRecordProp) : isReviewer || lockStaffLocation;

  const hasFilters = query.trim() !== '' || statusFilter !== 'ALL' || severityFilter !== 'ALL';
  const thClass = 'whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-ink-muted';
  const isRevising = editingIncident?.submissionStatus === 'REJECTED';
  const formTitle = isRevising ? 'Revise incident report' : editingIncident ? 'Update incident report' : 'Report mining incident';
  const assignedArea = [currentUser?.assignedDistrict, currentUser?.assignedProvince].filter(Boolean).join(', ');
  const injuredCount = Number(form.personsInjured) || 0;
  const fatalityCount = Number(form.fatalities) || 0;
  const locationComplete = form.location.district && form.location.sector && form.location.cell && form.location.village;

  function toggleFilter(id) {
    setStatusFilter((prev) => (prev === id ? 'ALL' : id));
  }

  function clearFilters() {
    setQuery('');
    setStatusFilter('ALL');
    setSeverityFilter('ALL');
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
                {isReviewer ? 'Mining incidents' : 'Mining incidents in your area'}
              </h2>
              <p className="m-0 mt-1 max-w-2xl text-sm text-ink-muted">
                Record operational accidents with their Rwanda administrative location and document injured persons and fatalities by name.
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
                  <Icon name="plus" /> Report incident
                </button>
              ) : null}
            </div>
          </header>

          {/* Stats */}
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Mining incident statistics">
            <StatTile
              icon="shield"
              label="Incidents"
              value={loading ? '…' : stats.total.toLocaleString()}
              hint={loading ? '' : `${stats.thisMonth.toLocaleString()} this month`}
            />
            <StatTile
              icon="users"
              tone={stats.fatalities ? 'danger' : stats.injured ? 'warning' : 'default'}
              label="Casualties"
              value={loading ? '…' : `${stats.injured.toLocaleString()} injured`}
              hint={loading ? '' : `${stats.fatalities.toLocaleString()} deceased`}
            />
            <StatTile
              icon="search"
              tone={stats.openInvestigations ? 'warning' : 'success'}
              label="Open investigations"
              value={loading ? '…' : stats.openInvestigations.toLocaleString()}
              hint={loading ? '' : `${(stats.total - stats.openInvestigations).toLocaleString()} closed`}
            />
            <StatTile
              icon="clock"
              tone={stats.byStatus.PENDING ? 'warning' : 'default'}
              label="Pending review"
              value={loading ? '…' : stats.byStatus.PENDING.toLocaleString()}
              hint={loading ? '' : `${stats.byStatus.REJECTED.toLocaleString()} returned`}
              onClick={() => toggleFilter('PENDING')}
              active={statusFilter === 'PENDING'}
            />
          </section>

          {/* Table */}
          <section className="overflow-hidden rounded-rma-lg border border-border bg-surface shadow-rma">
            <div className="flex flex-col gap-3 border-b border-border p-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5" role="group" aria-label="Filter by review status">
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
              <div className="flex w-full flex-col gap-2 sm:flex-row lg:w-auto">
                <select
                  value={severityFilter}
                  onChange={(e) => setSeverityFilter(e.target.value)}
                  aria-label="Filter by severity"
                  className={cx(inputBase, 'h-10 cursor-pointer px-3 sm:w-44')}
                >
                  <option value="ALL">All severities</option>
                  {SEVERITY_LEVELS.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label} ({stats.bySeverity[s.value] ?? 0})
                    </option>
                  ))}
                </select>
                <div className="relative w-full sm:w-72">
                  <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-ink-faint">
                    <Icon name="search" />
                  </span>
                  <input
                    type="search"
                    placeholder="Search company, type, location, names…"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    aria-label="Search mining incidents"
                    className={cx(inputBase, 'h-10 pl-10 pr-3.5')}
                  />
                </div>
              </div>
            </div>

            {loading ? (
              <SkeletonRows rows={5} />
            ) : filteredIncidents.length === 0 ? (
              <EmptyState
                icon={hasFilters ? 'search' : 'shield'}
                title={hasFilters ? 'No incidents match your filters' : 'No mining incidents recorded yet'}
                text={
                  hasFilters
                    ? 'Try a different search, status or severity.'
                    : canRecord ? 'Report an incident as soon as it happens, with its report PDF.' : 'Incidents will appear here once staff report them.'
                }
                action={
                  hasFilters ? (
                    <button type="button" className={btn('secondary')} onClick={clearFilters}>Clear filters</button>
                  ) : canRecord ? (
                    <button type="button" className={btn('primary')} onClick={openCreateModal}>
                      <Icon name="plus" /> Report incident
                    </button>
                  ) : null
                }
              />
            ) : (
              <>
                {/* Desktop table — fixed layout so long names truncate instead of forcing a horizontal scroll. */}
                <div className="hidden min-[1240px]:block">
                  <table className="w-full table-fixed border-collapse text-sm">
                    <colgroup>
                      <col className="w-[124px]" />
                      <col />
                      <col className="w-[17%]" />
                      {showEngineerColumn ? <col className="w-[13%]" /> : null}
                      <col className="w-[124px]" />
                      <col className="w-[140px]" />
                      <col className="w-[106px]" />
                    </colgroup>
                    <thead>
                      <tr className="border-b border-border bg-canvas">
                        <th className={cx(thClass, 'pl-5')}>Date</th>
                        <th className={thClass}>Incident</th>
                        <th className={thClass}>Location</th>
                        {showEngineerColumn ? <th className={thClass}>Reported by</th> : null}
                        <th className={thClass}>Impact</th>
                        <th className={thClass}>Review</th>
                        <th className={cx(thClass, 'pr-5 text-right')}><span className="sr-only">Actions</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredIncidents.map((row) => {
                        const company = companyOf(row);
                        const typeLabel = incidentTypeLabel(row.incidentType);
                        const injured = Number(row.personsInjured) || 0;
                        const fatalities = Number(row.fatalities) || 0;
                        const location = incidentLocationParts(row);
                        const reviewable = canReviewReports && row.submissionStatus === 'PENDING';
                        const time = formatTime(row.incidentTime);
                        const date = dateParts(row.incidentDate);
                        const fatal = fatalities > 0 || String(row.severity || '').toUpperCase() === 'FATAL';
                        return (
                          <tr
                            key={row.id}
                            onClick={() => setViewIncident(row)}
                            className={cx(
                              'cursor-pointer border-b border-border transition-colors last:border-b-0 hover:bg-[#fbfaf8]',
                              fatal && 'shadow-[inset_3px_0_0_var(--rma-danger)]'
                            )}
                          >
                            {/* Date tile */}
                            <td className="py-3 pl-5 pr-3 align-middle">
                              <div className="flex items-center gap-2.5">
                                <div className="w-11 shrink-0 overflow-hidden rounded-lg border border-border bg-surface text-center">
                                  <div className={cx('py-px text-[10px] font-bold uppercase tracking-wide', fatal ? 'bg-danger text-white' : 'bg-canvas text-ink-muted')}>
                                    {date.month}
                                  </div>
                                  <div className="text-base font-bold leading-7 text-ink-heading tabular-nums">{date.day}</div>
                                </div>
                                <div className="min-w-0 text-xs leading-snug text-ink-muted tabular-nums">
                                  <div>{date.year}</div>
                                  <div>{time || (row.shift ? shiftLabel(row.shift).replace(' shift', '') : '—')}</div>
                                </div>
                              </div>
                            </td>

                            {/* Incident */}
                            <td className="px-3 py-3 align-middle">
                              <div className="flex min-w-0 items-center gap-1.5">
                                <span className="truncate font-semibold text-ink-heading" title={company}>{company}</span>
                                {row.hasPdf ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openSavedPdfViewer(row);
                                    }}
                                    title={`Open ${row.pdfFileName || 'PDF report'}`}
                                    aria-label="Open PDF report"
                                    className="grid h-5 w-5 shrink-0 cursor-pointer place-items-center rounded border-0 bg-transparent text-ink-faint transition hover:bg-danger-bg hover:text-danger"
                                  >
                                    <Icon name="file" className="h-3.5 w-3.5" />
                                  </button>
                                ) : null}
                              </div>
                              <p className="m-0 mt-0.5 truncate text-xs text-ink-muted" title={`${typeLabel}${row.workArea ? ` · ${row.workArea}` : ''}`}>
                                {typeLabel}
                                {row.workArea ? <span className="text-ink-faint"> · {row.workArea}</span> : null}
                              </p>
                            </td>

                            {/* Location */}
                            <td className="px-3 py-3 align-middle">
                              <p className="m-0 truncate text-ink-heading" title={location.full}>{location.primary}</p>
                              <p className="m-0 mt-0.5 truncate text-xs text-ink-muted" title={location.full}>
                                {[location.secondary, row.district].filter(Boolean).join(' · ') || '—'}
                              </p>
                            </td>

                            {/* Reporter */}
                            {showEngineerColumn ? (
                              <td className="px-3 py-3 align-middle">
                                <div className="flex min-w-0 items-center gap-2">
                                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary-soft text-[10px] font-bold uppercase text-primary" aria-hidden="true">
                                    {initialsOf(row.staffName)}
                                  </span>
                                  <span className="truncate text-ink-heading" title={row.staffName || undefined}>{row.staffName || '—'}</span>
                                </div>
                              </td>
                            ) : null}

                            {/* Impact: severity + casualties on one line */}
                            <td className="px-3 py-3 align-middle">
                              <SeverityBadge severity={row.severity} />
                              <p className="m-0 mt-1 whitespace-nowrap text-xs tabular-nums" title={casualtyNamesTitle(row)}>
                                <span className={injured ? 'font-semibold text-warning' : 'text-ink-faint'}>{injured} injured</span>
                                <span className="text-ink-faint"> · </span>
                                <span className={fatalities ? 'font-bold text-danger' : 'text-ink-faint'}>
                                  {fatalities} {fatalities === 1 ? 'death' : 'deaths'}
                                </span>
                              </p>
                            </td>

                            {/* Review + investigation */}
                            <td className="px-3 py-3 align-middle">
                              <StatusBadge status={row.submissionStatus} />
                              <p className="m-0 mt-1 text-xs text-ink-muted">
                                Investigation {investigationStatusLabel(row.investigationStatus).toLowerCase()}
                              </p>
                            </td>

                            <td className="py-3 pl-3 pr-5 text-right align-middle">
                              <button
                                type="button"
                                className={btn(reviewable ? 'primary' : 'secondary', 'sm', 'whitespace-nowrap')}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setViewIncident(row);
                                }}
                              >
                                {reviewable ? 'Review' : 'View'}
                                <Icon name="chevron" className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile / tablet cards */}
                <ul className="m-0 list-none divide-y divide-border p-0 min-[1240px]:hidden">
                  {filteredIncidents.map((row) => {
                    const company = companyOf(row);
                    const injured = Number(row.personsInjured) || 0;
                    const fatalities = Number(row.fatalities) || 0;
                    const reviewable = canReviewReports && row.submissionStatus === 'PENDING';
                    return (
                      <li key={row.id} className={cx('p-4', fatalities > 0 && 'shadow-[inset_3px_0_0_var(--rma-danger)]')}>
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="m-0 truncate font-semibold text-ink-heading">{company}</p>
                            <p className="m-0 text-xs text-ink-muted">
                              {formatDate(row.incidentDate)} · {incidentTypeLabel(row.incidentType)}
                            </p>
                          </div>
                          <SeverityBadge severity={row.severity} />
                        </div>
                        <div className="mt-3 flex flex-col gap-2 rounded-rma bg-canvas px-3 py-2.5 text-sm">
                          <span className="inline-flex min-w-0 items-center gap-1.5 text-ink-heading">
                            <Icon name="pin" className="h-3.5 w-3.5 shrink-0 text-ink-faint" />
                            <span className="truncate">{incidentLocationLabel(row)}</span>
                          </span>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <CasualtyChips injured={injured} fatalities={fatalities} title={casualtyNamesTitle(row)} />
                            <StatusBadge status={row.submissionStatus} />
                          </div>
                        </div>
                        <div className="mt-3 flex gap-2">
                          {row.hasPdf ? (
                            <div className="min-w-0 flex-1"><PdfChip name={row.pdfFileName} onClick={() => openSavedPdfViewer(row)} /></div>
                          ) : <span className="flex-1" />}
                          <button type="button" className={btn(reviewable ? 'soft' : 'secondary', 'sm')} onClick={() => setViewIncident(row)}>
                            <Icon name={reviewable ? 'check' : 'eye'} /> {reviewable ? 'Review' : 'View'}
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </section>
        </div>
      </main>

      {/* ======================= Report / edit incident ======================= */}
      <Modal open={isModalOpen} onClose={closeModal} labelledBy="mi-form-title" size="max-w-3xl">
        <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
          <ModalHeader
            id="mi-form-title"
            icon={editingIncident ? 'edit' : 'shield'}
            tone="danger"
            title={formTitle}
            subtitle={
              isRevising
                ? 'Address the reviewer feedback, then resubmit for review.'
                : 'Describe what happened, where, who was affected and how the site responded.'
            }
            onClose={closeModal}
          />
          <ModalBody>
            {isRevising ? (
              <RejectionNotice
                reviewerName={editingIncident.reviewerName}
                rejectionReason={editingIncident.rejectionReason}
                canRevise={canReviseOwnReport(editingIncident, currentUserId, 'staffId', { isAdmin: currentUser?.role === 'ADMIN' })}
              />
            ) : null}

            {formError ? <Alert onDismiss={() => setFormError('')}>{formError}</Alert> : null}

            {/* 1. Incident details */}
            <section>
              <StepTitle n={1} title="Incident details" hint="Where and when it happened, and what kind of incident it was." />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Mining company" required className="sm:col-span-2">
                  <select name="memberId" value={form.memberId} onChange={onFieldChange} required className={cx(inputMd, 'cursor-pointer')}>
                    <option value="">Select the company…</option>
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>{m.companyName}</option>
                    ))}
                  </select>
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Date" required>
                    <input type="date" name="incidentDate" value={form.incidentDate} onChange={onFieldChange} required className={inputMd} />
                  </Field>
                  <Field label="Time">
                    <input type="time" name="incidentTime" value={form.incidentTime} onChange={onFieldChange} className={inputMd} />
                  </Field>
                </div>
                <Field label="Shift">
                  <select name="shift" value={form.shift} onChange={onFieldChange} className={cx(inputMd, 'cursor-pointer')}>
                    {SHIFT_OPTIONS.map((opt) => (
                      <option key={opt.value || 'none'} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Incident type" required>
                  <select name="incidentType" value={form.incidentType} onChange={onFieldChange} required className={cx(inputMd, 'cursor-pointer')}>
                    <option value="">Select type…</option>
                    {INCIDENT_TYPES.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Work area / zone">
                  <input
                    type="text"
                    name="workArea"
                    value={form.workArea}
                    onChange={onFieldChange}
                    maxLength={200}
                    placeholder="e.g. Pit 3, processing plant"
                    className={inputMd}
                  />
                </Field>
              </div>

              <div className="mt-4">
                <p className="m-0 mb-1.5 text-sm font-medium text-ink-heading">
                  Severity <span className="text-danger">*</span>
                </p>
                <div role="radiogroup" aria-label="Severity" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {SEVERITY_LEVELS.map((opt) => {
                    const selected = form.severity === opt.value;
                    const style = SEVERITY_STYLES[opt.value];
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setField('severity', opt.value)}
                        className={cx(
                          'flex min-h-[64px] cursor-pointer flex-col items-start justify-center rounded-rma border px-3 py-2 text-left transition',
                          selected ? cx(style.tile, 'ring-2 ring-current') : 'border-border bg-surface text-ink-heading hover:border-border-strong'
                        )}
                      >
                        <span className="flex items-center gap-1.5 text-sm font-semibold">
                          <span className={cx('h-2 w-2 rounded-full', style.dot)} /> {opt.label}
                        </span>
                        <span className={cx('mt-0.5 text-[11px] leading-tight', selected ? 'opacity-80' : 'text-ink-muted')}>
                          {SEVERITY_HINTS[opt.value]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* 2. Location */}
            <section>
              <StepTitle
                n={2}
                title="Site location"
                hint={
                  lockStaffLocation
                    ? 'Province and district come from your operating area. Pick the sector, cell and village.'
                    : 'Record the exact administrative location — district, sector, cell and village.'
                }
              />
              <div className="rounded-rma border border-border bg-canvas p-4">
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
                {locationComplete ? (
                  <p className="m-0 mt-3 flex items-center gap-1.5 rounded-lg bg-surface px-3 py-2 text-sm text-ink-heading" aria-live="polite">
                    <Icon name="pin" className="h-4 w-4 shrink-0 text-primary" />
                    <span className="min-w-0 truncate font-semibold">{formatMiningIncidentLocation(form.location)}</span>
                  </p>
                ) : null}
              </div>
            </section>

            {/* 3. Casualties */}
            <section>
              <StepTitle n={3} title="Casualties & affected persons" hint="Record counts and full names — one name per line." />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-3">
                  <CountStepper label="Persons injured" name="personsInjured" value={form.personsInjured} onChange={onFieldChange} disabled={saving} />
                  <Field label="Names of injured persons" required={injuredCount > 0}>
                    <textarea
                      name="injuredPersonNames"
                      value={form.injuredPersonNames}
                      onChange={onFieldChange}
                      rows={3}
                      maxLength={TEXT_MAX}
                      placeholder={injuredCount > 0 ? 'Jean Baptiste Uwimana\nMarie Claire Mukamana' : 'No injuries recorded'}
                      className={textareaMd}
                    />
                  </Field>
                </div>
                <div className="flex flex-col gap-3">
                  <CountStepper label="Fatalities" name="fatalities" value={form.fatalities} onChange={onFieldChange} tone="danger" disabled={saving} />
                  <Field label="Names of people who died" required={fatalityCount > 0}>
                    <textarea
                      name="deceasedPersonNames"
                      value={form.deceasedPersonNames}
                      onChange={onFieldChange}
                      rows={3}
                      maxLength={TEXT_MAX}
                      placeholder={fatalityCount > 0 ? 'Full legal name of each person who died' : 'No fatalities recorded'}
                      className={cx(textareaMd, fatalityCount > 0 && !form.deceasedPersonNames.trim() && 'border-danger-border bg-danger-bg')}
                    />
                  </Field>
                </div>
              </div>
            </section>

            {/* 4. Impact & response */}
            <section>
              <StepTitle n={4} title="Impact & response" hint="Equipment involved, cause, and what has been done since." />
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Equipment involved">
                    <input
                      type="text"
                      name="equipmentInvolved"
                      value={form.equipmentInvolved}
                      onChange={onFieldChange}
                      maxLength={300}
                      placeholder="Excavator, conveyor, drill rig…"
                      className={inputMd}
                    />
                  </Field>
                  <div>
                    <p className="m-0 mb-1.5 text-sm font-medium text-ink-heading">
                      Investigation status <span className="text-danger">*</span>
                    </p>
                    <div role="radiogroup" aria-label="Investigation status" className="grid h-11 grid-cols-3 gap-1 rounded-[10px] bg-canvas p-1">
                      {INVESTIGATION_STATUS.map((opt) => {
                        const selected = form.investigationStatus === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            onClick={() => setField('investigationStatus', opt.value)}
                            className={cx(
                              'cursor-pointer rounded-lg border-0 text-xs font-semibold transition',
                              selected ? 'bg-surface text-ink-heading shadow-sm' : 'bg-transparent text-ink-muted hover:text-ink-heading'
                            )}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <label
                  className={cx(
                    'flex cursor-pointer items-center gap-3 rounded-rma border px-4 py-3 transition',
                    form.operationsSuspended ? 'border-warning-border bg-warning-bg' : 'border-border bg-surface hover:border-border-strong'
                  )}
                >
                  <input
                    type="checkbox"
                    name="operationsSuspended"
                    checked={form.operationsSuspended}
                    onChange={onFieldChange}
                    className="h-4 w-4 shrink-0 cursor-pointer accent-[var(--rma-warning)]"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-ink-heading">Operations suspended at site</span>
                    <span className="block text-xs text-ink-muted">Tick if work was stopped because of this incident.</span>
                  </span>
                </label>

                <Field label="Immediate cause">
                  <textarea
                    name="immediateCause"
                    value={form.immediateCause}
                    onChange={onFieldChange}
                    rows={3}
                    maxLength={TEXT_MAX}
                    placeholder="What directly led to the incident?"
                    className={textareaMd}
                  />
                </Field>
                <Field label="Corrective actions taken">
                  <textarea
                    name="correctiveActions"
                    value={form.correctiveActions}
                    onChange={onFieldChange}
                    rows={3}
                    maxLength={TEXT_MAX}
                    placeholder="Containment, evacuation, repairs, notifications…"
                    className={textareaMd}
                  />
                </Field>
                <Field label="Additional notes" hint={`${form.notes.length.toLocaleString()} / ${TEXT_MAX.toLocaleString()} characters`}>
                  <textarea
                    name="notes"
                    value={form.notes}
                    onChange={onFieldChange}
                    rows={3}
                    maxLength={TEXT_MAX}
                    placeholder="Witnesses, follow-up inspections, regulator contact…"
                    className={textareaMd}
                  />
                </Field>
              </div>
            </section>

            {/* 5. Report */}
            <section>
              <StepTitle
                n={5}
                title={<>Incident report PDF {!editingIncident ? <span className="text-danger">*</span> : null}</>}
                hint="Attach the incident report (PDF, max 5 MB)."
              />
              <input ref={pdfInputRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={onPdfSelected} />

              {pdfFile || editingIncident?.hasPdf ? (
                <div className={cx('flex flex-col gap-3 rounded-rma border p-3 sm:flex-row sm:items-center', pdfFile ? 'border-success-border bg-success-bg' : 'border-border bg-canvas')}>
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="grid h-11 w-10 shrink-0 place-items-center rounded-lg bg-danger-bg text-[10px] font-extrabold tracking-wide text-danger">PDF</span>
                    <div className="min-w-0">
                      <p className="m-0 truncate text-sm font-semibold text-ink-heading">
                        {pdfFile ? pdfFile.name : editingIncident.pdfFileName || 'mining-incident.pdf'}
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
                      onClick={() => (pdfFile ? openLocalPdfPreview(pdfFile) : openSavedPdfViewer(editingIncident))}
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
            </section>
          </ModalBody>
          <ModalFooter>
            <button type="button" className={btn('secondary')} onClick={closeModal} disabled={saving}>Cancel</button>
            <button type="submit" className={btn('primary')} disabled={saving}>
              {saving ? <Spinner /> : <Icon name={editingIncident ? 'tick' : 'send'} />}
              {saving ? 'Saving…' : isRevising ? 'Resubmit for review' : editingIncident ? 'Save changes' : 'Submit report'}
            </button>
          </ModalFooter>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        busy={deleting}
        title="Delete incident report?"
        message={
          deleteTarget ? (
            <>
              The incident at <span className="font-semibold text-ink-heading">{companyOf(deleteTarget)}</span> on{' '}
              <span className="font-semibold text-ink-heading">{formatDate(deleteTarget.incidentDate)}</span> will be permanently removed.
            </>
          ) : ''
        }
        confirmLabel="Yes, delete"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => onDelete(deleteTarget)}
      />

      <MiningIncidentViewModal
        incident={viewIncident}
        companyName={viewIncident ? (viewIncident.memberName || memberMap.get(String(viewIncident.memberId)) || 'Mining company') : ''}
        reviewing={reviewing}
        canMutate={viewIncident ? canMutateIncident(viewIncident) : false}
        canRevise={viewIncident ? canReviseOwnReport(viewIncident, currentUserId, 'staffId', { isAdmin: currentUser?.role === 'ADMIN' }) : false}
        canReviewReports={canReviewReports}
        onClose={() => setViewIncident(null)}
        onEdit={() => {
          openEditModal(viewIncident);
          setViewIncident(null);
        }}
        onDelete={() => {
          setDeleteTarget(viewIncident);
          setViewIncident(null);
        }}
        onApprove={() => onApprove(viewIncident)}
        onReturn={() => {
          setReturnTarget(viewIncident);
          setViewIncident(null);
        }}
        onViewPdf={() => {
          openSavedPdfViewer(viewIncident);
          setViewIncident(null);
        }}
        onDownloadPdf={() => {
          downloadMiningIncidentPdf(viewIncident.id, viewIncident.pdfFileName || 'mining-incident.pdf');
        }}
      />

      {returnTarget ? (
        <StaffReportReturnModal
          title="Return incident report to staff"
          reportLabel="incident report"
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
