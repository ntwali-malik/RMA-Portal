import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { clearStoredToken } from '../auth/authStorage';
import { isRecoveryOfficerStaffUser } from '../auth/authSession';
import LocationCascade from '../components/LocationCascade';
import FeedbackModal from '../components/FeedbackModal';
import { useFeedbackModal } from '../hooks/useFeedbackModal';
import { formatLocationPath } from '../services/locationService';
import {
  createRecoveryCase,
  deleteRecoveryCase,
  downloadRecoveryCasePdf,
  fetchRecoveryCasePdfBlob,
  listRecoveryCaseMemberOptions,
  listRecoveryCases,
  reviewRecoveryCase,
  updateRecoveryCase,
} from '../services/recoveryCaseService';
import StaffReportReturnModal from '../components/StaffReportReturnModal';
import PdfViewerModal from '../components/PdfViewerModal';
import { canMutateOwnReport, canReviseOwnReport, formatSubmissionStatusShort } from '../utils/staffReportStatus';
import { listMineralTransactions } from '../services/mineralTransactionService';
import { ApiError } from '../services/userService';
import { formatRwf } from '../utils/currencyFormat';
import { computeTraderFinancialSnapshot } from '../utils/recoveryCaseFinance';
import {
  PAYMENT_METHODS,
  RECOVERY_PRIORITY,
  RECOVERY_STATUS,
  RECOVERY_TYPES,
  paymentMethodLabel,
  recoveryPriorityLabel,
  recoveryStatusLabel,
  recoveryTypeLabel,
} from '../utils/recoveryCaseFormat';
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
  MoneyInput,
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

const SUMMARY_MAX = 4000;
const TEXT_MAX = 2000;

const REVIEW_FILTERS = [
  { id: 'ALL', label: 'All' },
  { id: 'PENDING', label: 'Pending review' },
  { id: 'APPROVED', label: 'Approved' },
  { id: 'REJECTED', label: 'Returned' },
];

const REVIEW_META = {
  PENDING: { tone: 'warning', icon: 'clock' },
  APPROVED: { tone: 'success', icon: 'tick' },
  REJECTED: { tone: 'danger', icon: 'back' },
};

const CASE_STATUS_TONES = {
  OPEN: 'primary',
  IN_PROGRESS: 'warning',
  PARTIALLY_RECOVERED: 'warning',
  RECOVERED: 'success',
  CLOSED_NO_RECOVERY: 'neutral',
  ESCALATED: 'danger',
};

const PRIORITY_STYLES = {
  HIGH: { text: 'text-danger', dot: 'bg-danger', selected: 'border-danger-border bg-danger-bg text-danger' },
  MEDIUM: { text: 'text-warning', dot: 'bg-warning', selected: 'border-warning-border bg-warning-bg text-warning' },
  LOW: { text: 'text-ink-muted', dot: 'bg-ink-faint', selected: 'border-primary-border bg-primary-soft text-primary-hover' },
};

/** Case statuses where a pending follow-up no longer matters. */
const CLOSED_STATUSES = new Set(['RECOVERED', 'CLOSED_NO_RECOVERY']);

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

function currentMonthPeriod() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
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
    recoveryDate: todayIso(),
    recoveryType: '',
    periodUnderReview: currentMonthPeriod(),
    expectedAmount: '',
    amountRecovered: '',
    outstandingBalance: '',
    paymentMethod: '',
    paymentReference: '',
    status: 'OPEN',
    priority: 'MEDIUM',
    location: staffAssignedLocation(user),
    workArea: '',
    companyRepresentative: '',
    representativeContact: '',
    companyResponse: '',
    commitmentDate: '',
    followUpRequired: false,
    nextFollowUpDate: '',
    summary: '',
    notes: '',
  };
}

function caseLocationLabel(row) {
  return formatLocationPath([row?.sector, row?.cell, row?.village]) || '—';
}

function caseFullLocationLabel(row) {
  return formatLocationPath([
    row?.province,
    row?.district,
    row?.sector,
    row?.cell,
    row?.village,
  ]) || '—';
}

function parseMoney(value) {
  const n = Number(String(value).replace(/,/g, '').trim());
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function normalizeError(error) {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Your session expired. Please sign in again.';
    if (error.status === 403) return 'You do not have permission to manage recovery cases.';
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

function formatShortDate(value) {
  if (!value) return '';
  const d = new Date(`${String(value).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

function formatPeriod(value) {
  if (!value) return '—';
  const d = new Date(`${String(value).slice(0, 7)}-01T12:00:00`);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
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

/** Share of the expected amount already recovered, 0–100. */
function recoveryPercent(expected, recovered) {
  const e = Number(expected) || 0;
  const r = Number(recovered) || 0;
  if (e <= 0) return r > 0 ? 100 : 0;
  return Math.max(0, Math.min(100, Math.round((r / e) * 100)));
}

/** 'overdue' | 'due' (upcoming) | null */
function followUpState(row) {
  if (!row.followUpRequired || CLOSED_STATUSES.has(String(row.status || '').toUpperCase())) return null;
  if (!row.nextFollowUpDate) return 'due';
  return String(row.nextFollowUpDate).slice(0, 10) < todayIso() ? 'overdue' : 'due';
}

/* ---------- small pieces ---------- */

function ReviewBadge({ status }) {
  const key = String(status || '').toUpperCase();
  const meta = REVIEW_META[key] || { tone: 'neutral' };
  return <Badge tone={meta.tone} icon={meta.icon}>{formatSubmissionStatusShort(status)}</Badge>;
}

function CaseStatusBadge({ status }) {
  const key = String(status || '').toUpperCase();
  return <Badge tone={CASE_STATUS_TONES[key] || 'neutral'} dot>{recoveryStatusLabel(status)}</Badge>;
}

function PriorityText({ priority, className = '' }) {
  const key = String(priority || '').toUpperCase();
  const style = PRIORITY_STYLES[key] || PRIORITY_STYLES.LOW;
  return (
    <span className={cx('inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold', style.text, className)}>
      <span className={cx('h-1.5 w-1.5 rounded-full', style.dot)} />
      {recoveryPriorityLabel(priority)} priority
    </span>
  );
}

function ProgressBar({ percent, className = '' }) {
  return (
    <div className={cx('h-1.5 w-full overflow-hidden rounded-full bg-canvas', className)}>
      <div
        className={cx('h-full rounded-full transition-all', percent >= 100 ? 'bg-success' : percent > 0 ? 'bg-primary' : 'bg-transparent')}
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}

function StatTile({ label, value, hint, icon, tone = 'default', onClick, active = false, children }) {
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
        'flex w-full min-w-0 flex-col gap-2 rounded-rma border bg-surface p-4 text-left shadow-rma transition',
        active ? 'border-primary ring-4 ring-primary/10' : 'border-border',
        onClick && 'cursor-pointer hover:border-border-strong focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/20'
      )}
    >
      <span className="flex min-w-0 items-center gap-3">
        <span className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-xl', tones.icon)}>
          <Icon name={icon} className="h-5 w-5" />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-xs font-semibold uppercase tracking-wide text-ink-muted">{label}</span>
          <span className={cx('mt-0.5 block truncate text-lg font-bold tabular-nums', tones.value)}>{value}</span>
          {hint ? <span className="block truncate text-xs text-ink-muted">{hint}</span> : null}
        </span>
      </span>
      {children}
    </Tag>
  );
}

function StepTitle({ n, title, hint, aside }) {
  return (
    <div className="mb-3 flex items-start gap-3">
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-white">{n}</span>
      <div className="min-w-0 flex-1">
        <h4 className="m-0 text-sm font-semibold text-ink-heading">{title}</h4>
        {hint ? <p className="m-0 mt-0.5 text-xs text-ink-muted">{hint}</p> : null}
      </div>
      {aside}
    </div>
  );
}

function PdfChip({ name, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={name || 'Open case report'}
      className="inline-flex max-w-full cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface py-1 pl-1 pr-2.5 text-xs font-semibold text-ink-heading transition hover:border-primary-border hover:bg-primary-soft hover:text-primary-hover"
    >
      <span className="grid h-6 w-8 shrink-0 place-items-center rounded-md bg-danger-bg text-[9px] font-extrabold tracking-wide text-danger">PDF</span>
      <span className="truncate">{name || 'Case report'}</span>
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
          ? `${reviewerName} requested the following changes before this case can be approved:`
          : 'Please address the following feedback before resubmitting:'}
      </p>
      <blockquote className="m-0 mt-2 whitespace-pre-wrap rounded-lg border-0 border-l-4 border-solid border-danger bg-surface px-3 py-2 text-ink-heading">
        {rejectionReason}
      </blockquote>
      {canRevise ? <p className="m-0 mt-2 text-xs font-semibold text-danger">Revise the case and resubmit it for review.</p> : null}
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

function AmountCard({ label, value, tone = 'default' }) {
  const tones = {
    default: 'border-border bg-surface text-ink-heading',
    success: 'border-success-border bg-success-bg text-success',
    danger: 'border-danger-border bg-danger-bg text-danger',
  };
  return (
    <div className={cx('min-w-0 rounded-rma border px-4 py-3', tones[tone])}>
      <p className="m-0 text-xs font-semibold uppercase tracking-wide opacity-80">{label}</p>
      <p className="m-0 mt-0.5 truncate text-lg font-bold tabular-nums">{value}</p>
    </div>
  );
}

/* ---------- view modal ---------- */

function RecoveryCaseViewModal({
  row,
  traderName,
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
  if (!row) return null;

  const canReview = canReviewReports && row.submissionStatus === 'PENDING';
  const percent = recoveryPercent(row.expectedAmount, row.amountRecovered);
  const outstanding = Number(row.outstandingBalance) || 0;
  const followUp = followUpState(row);

  return (
    <Modal open onClose={close} labelledBy="rc-view-title" size="max-w-3xl">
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
          Recovery case · {formatDate(row.recoveryDate)}
        </p>
        <h3 id="rc-view-title" className="m-0 mt-1 pr-10 font-mono text-xl font-bold">{row.referenceNumber || 'Recovery case'}</h3>
        <p className="m-0 text-sm text-white/80">{traderName} · {recoveryTypeLabel(row.recoveryType)}</p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <CaseStatusBadge status={row.status} />
          <ReviewBadge status={row.submissionStatus} />
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
            {recoveryPriorityLabel(row.priority)} priority
          </span>
          {followUp ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
              <Icon name="calendar" className="h-3.5 w-3.5" />
              {followUp === 'overdue' ? 'Follow-up overdue' : 'Follow-up'}{row.nextFollowUpDate ? ` · ${formatShortDate(row.nextFollowUpDate)}` : ''}
            </span>
          ) : null}
        </div>
      </div>

      <ModalBody>
        {row.submissionStatus === 'REJECTED' ? (
          <RejectionNotice reviewerName={row.reviewerName} rejectionReason={row.rejectionReason} canRevise={canRevise} />
        ) : null}

        {/* Amounts */}
        <section>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <AmountCard label="Expected" value={formatRwf(row.expectedAmount ?? 0)} />
            <AmountCard label="Recovered" value={formatRwf(row.amountRecovered ?? 0)} tone="success" />
            <AmountCard label="Outstanding" value={formatRwf(outstanding)} tone={outstanding > 0 ? 'danger' : 'default'} />
          </div>
          <div className="mt-3 flex items-center gap-3">
            <ProgressBar percent={percent} className="h-2 bg-border" />
            <span className="shrink-0 text-xs font-semibold tabular-nums text-ink-muted">{percent}% recovered</span>
          </div>
        </section>

        <section>
          <h4 className="m-0 mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Case details</h4>
          <dl className="m-0 grid grid-cols-1 gap-x-6 gap-y-3 rounded-rma border border-border p-4 sm:grid-cols-2">
            <Detail label="Mineral trader">{traderName}</Detail>
            <Detail label="Recovery type">{recoveryTypeLabel(row.recoveryType)}</Detail>
            <Detail label="Recovery date">{formatDate(row.recoveryDate)}</Detail>
            <Detail label="Period under review">{formatPeriod(row.periodUnderReview)}</Detail>
            <Detail label="Payment method">{paymentMethodLabel(row.paymentMethod)}</Detail>
            <Detail label="Payment reference">{row.paymentReference || '—'}</Detail>
            {row.staffName ? <Detail label="Recovery officer">{row.staffName}</Detail> : null}
            {row.reviewerName ? <Detail label="Reviewed by">{row.reviewerName}</Detail> : null}
          </dl>
        </section>

        <section>
          <h4 className="m-0 mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Trader contact & follow-up</h4>
          <dl className="m-0 grid grid-cols-1 gap-x-6 gap-y-3 rounded-rma border border-border p-4 sm:grid-cols-2">
            <Detail label="Representative met">{row.companyRepresentative || '—'}</Detail>
            <Detail label="Representative phone">{row.representativeContact || '—'}</Detail>
            <Detail label="Commitment date">{row.commitmentDate ? formatDate(row.commitmentDate) : '—'}</Detail>
            <Detail label="Follow-up">
              {row.followUpRequired ? (
                <span className={followUp === 'overdue' ? 'text-danger' : undefined}>
                  {row.nextFollowUpDate ? formatDate(row.nextFollowUpDate) : 'Required'}
                  {followUp === 'overdue' ? ' (overdue)' : ''}
                </span>
              ) : 'Not required'}
            </Detail>
          </dl>
        </section>

        <section>
          <h4 className="m-0 mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Site & location</h4>
          <dl className="m-0 grid grid-cols-2 gap-x-6 gap-y-3 rounded-rma border border-border p-4 sm:grid-cols-3">
            <Detail label="Province">{row.province || '—'}</Detail>
            <Detail label="District">{row.district || '—'}</Detail>
            <Detail label="Sector">{row.sector || '—'}</Detail>
            <Detail label="Cell">{row.cell || '—'}</Detail>
            <Detail label="Village">{row.village || '—'}</Detail>
            <Detail label="Work area / site">{row.workArea || '—'}</Detail>
          </dl>
          <p className="m-0 mt-2 flex items-center gap-1.5 text-xs text-ink-muted">
            <Icon name="pin" className="h-3.5 w-3.5" /> {caseFullLocationLabel(row)}
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h4 className="m-0 text-xs font-semibold uppercase tracking-wide text-ink-muted">Action summary</h4>
          <TextBlock title="Summary of action taken" text={row.summary} empty="No summary recorded." />
          {row.companyResponse?.trim() ? <TextBlock title="Trader response" text={row.companyResponse} /> : null}
          {row.notes?.trim() ? <TextBlock title="Internal notes" text={row.notes} /> : null}
        </section>

        <section>
          <h4 className="m-0 mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Case report</h4>
          {row.hasPdf ? (
            <div className="flex flex-col gap-3 rounded-rma border border-border bg-canvas p-3 sm:flex-row sm:items-center">
              <span className="grid h-11 w-10 shrink-0 place-items-center rounded-lg bg-danger-bg text-[10px] font-extrabold tracking-wide text-danger">PDF</span>
              <div className="min-w-0 flex-1">
                <p className="m-0 truncate text-sm font-semibold text-ink-heading">{row.pdfFileName || 'recovery-case.pdf'}</p>
                <p className="m-0 text-xs text-ink-muted">Attached case report</p>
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
                  <Icon name="edit" /> {row.submissionStatus === 'REJECTED' ? 'Revise & resubmit' : 'Edit case'}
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

export default function RecoveryCasesPage({
  embedded = false,
  currentUserId = null,
  isReviewer = false,
  currentUser = null,
  canRecord: canRecordProp = null,
  canReviewReports = false,
}) {
  const lockStaffLocation = isRecoveryOfficerStaffUser(currentUser) && !isReviewer;
  const showOfficerColumn = isReviewer || lockStaffLocation;
  const [cases, setCases] = useState([]);
  const [members, setMembers] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const { feedback, showFeedback, clearFeedback } = useFeedbackModal();
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [query, setQuery] = useState('');
  const [reviewFilter, setReviewFilter] = useState('ALL');
  const [caseStatusFilter, setCaseStatusFilter] = useState('ALL');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCase, setEditingCase] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [viewCase, setViewCase] = useState(null);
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

  async function openSavedPdfViewer(row) {
    const fileName = row.pdfFileName || 'recovery-case.pdf';
    setPdfViewer({
      title: row.referenceNumber || row.memberName || 'Recovery case report',
      fileName,
      blobUrl: null,
      loading: true,
      error: '',
      download: () => downloadRecoveryCasePdf(row.id, fileName),
    });
    try {
      const blob = await fetchRecoveryCasePdfBlob(row.id);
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
      const caseData = await listRecoveryCases();
      setCases(Array.isArray(caseData) ? caseData : []);
      const [memberData, txData] = await Promise.all([
        listRecoveryCaseMemberOptions().catch(() => []),
        listMineralTransactions().catch(() => []),
      ]);
      setMembers(Array.isArray(memberData) ? memberData : []);
      setTransactions(Array.isArray(txData) ? txData : []);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        clearStoredToken();
        window.location.assign('/login');
        return;
      }
      showFeedback(normalizeError(e), 'Could not load recovery cases');
      setCases([]);
      setMembers([]);
      setTransactions([]);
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

  const traderOf = useCallback(
    (row) => row.memberName || memberMap.get(String(row.memberId)) || '—',
    [memberMap]
  );

  const stats = useMemo(() => {
    const now = new Date();
    const byReview = { PENDING: 0, APPROVED: 0, REJECTED: 0 };
    const byCaseStatus = {};
    let expected = 0;
    let recovered = 0;
    let outstanding = 0;
    let thisMonth = 0;
    let followUps = 0;
    let overdue = 0;
    cases.forEach((row) => {
      const review = String(row.submissionStatus || '').toUpperCase();
      if (byReview[review] != null) byReview[review] += 1;
      const status = String(row.status || '').toUpperCase();
      byCaseStatus[status] = (byCaseStatus[status] || 0) + 1;
      expected += Number(row.expectedAmount) || 0;
      recovered += Number(row.amountRecovered) || 0;
      outstanding += Number(row.outstandingBalance) || 0;
      const fu = followUpState(row);
      if (fu) followUps += 1;
      if (fu === 'overdue') overdue += 1;
      if (row.recoveryDate) {
        const d = new Date(`${String(row.recoveryDate).slice(0, 10)}T12:00:00`);
        if (d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear()) thisMonth += 1;
      }
    });
    return {
      total: cases.length,
      byReview,
      byCaseStatus,
      expected,
      recovered,
      outstanding,
      rate: recoveryPercent(expected, recovered),
      thisMonth,
      followUps,
      overdue,
    };
  }, [cases]);

  const filteredCases = useMemo(() => {
    const q = query.trim().toLowerCase();
    return cases.filter((row) => {
      if (reviewFilter !== 'ALL' && String(row.submissionStatus || '').toUpperCase() !== reviewFilter) return false;
      if (caseStatusFilter !== 'ALL' && String(row.status || '').toUpperCase() !== caseStatusFilter) return false;
      if (!q) return true;
      return [
        row.referenceNumber,
        row.memberName,
        row.staffName,
        row.recoveryType,
        row.status,
        row.priority,
        row.paymentReference,
        row.summary,
        row.notes,
        row.recoveryDate,
        recoveryTypeLabel(row.recoveryType),
        recoveryStatusLabel(row.status),
        caseLocationLabel(row),
      ]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(q));
    });
  }, [cases, query, reviewFilter, caseStatusFilter]);

  function resetFileState() {
    setPdfFile(null);
    setPdfDragActive(false);
    setFormError('');
    if (pdfInputRef.current) pdfInputRef.current.value = '';
  }

  function openCreateModal() {
    setEditingCase(null);
    setForm(emptyForm(currentUser));
    resetFileState();
    clearFeedback();
    setIsModalOpen(true);
  }

  function openEditModal(row) {
    setEditingCase(row);
    setForm({
      memberId: row.memberId != null ? String(row.memberId) : '',
      recoveryDate: row.recoveryDate || todayIso(),
      recoveryType: row.recoveryType || '',
      periodUnderReview: row.periodUnderReview || currentMonthPeriod(),
      expectedAmount: row.expectedAmount != null ? String(row.expectedAmount) : '',
      amountRecovered: row.amountRecovered != null ? String(row.amountRecovered) : '',
      outstandingBalance: row.outstandingBalance != null ? String(row.outstandingBalance) : '',
      paymentMethod: row.paymentMethod || '',
      paymentReference: row.paymentReference || '',
      status: row.status || 'OPEN',
      priority: row.priority || 'MEDIUM',
      location: {
        province: row.province || '',
        district: row.district || '',
        sector: row.sector || '',
        cell: row.cell || '',
        village: row.village || '',
      },
      workArea: row.workArea || '',
      companyRepresentative: row.companyRepresentative || '',
      representativeContact: row.representativeContact || '',
      companyResponse: row.companyResponse || '',
      commitmentDate: row.commitmentDate || '',
      followUpRequired: Boolean(row.followUpRequired),
      nextFollowUpDate: row.nextFollowUpDate || '',
      summary: row.summary || '',
      notes: row.notes || '',
    });
    resetFileState();
    clearFeedback();
    setIsModalOpen(true);
  }

  function closeModal() {
    if (saving) return;
    setIsModalOpen(false);
  }

  function applyTraderFinancials(prev, traderId, periodYm, excludeCaseId = null) {
    if (!traderId || !periodYm) return prev;
    const snapshot = computeTraderFinancialSnapshot({
      transactions,
      recoveryCases: cases,
      traderId,
      periodYm,
      excludeCaseId,
    });
    return {
      ...prev,
      expectedAmount: String(snapshot.expectedAmount),
      amountRecovered: String(snapshot.amountRecovered),
      outstandingBalance: String(snapshot.outstandingBalance),
    };
  }

  function onFieldChange(e) {
    const { name, value, type, checked } = e.target;
    setForm((prev) => {
      let next = { ...prev, [name]: type === 'checkbox' ? checked : value };
      if (name === 'memberId' || name === 'periodUnderReview') {
        const traderId = name === 'memberId' ? value : prev.memberId;
        const periodYm = name === 'periodUnderReview' ? value : prev.periodUnderReview;
        next = applyTraderFinancials(next, traderId, periodYm, editingCase?.id ?? null);
      } else if (name === 'expectedAmount' || name === 'amountRecovered') {
        const expected = parseMoney(name === 'expectedAmount' ? value : prev.expectedAmount);
        const recovered = parseMoney(name === 'amountRecovered' ? value : prev.amountRecovered);
        next.outstandingBalance = String(Math.max(0, expected - recovered));
      }
      return next;
    });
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
      setFormError('Please choose a PDF case report.');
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
      recoveryDate: form.recoveryDate,
      recoveryType: form.recoveryType,
      periodUnderReview: form.periodUnderReview.trim() || null,
      expectedAmount: parseMoney(form.expectedAmount),
      amountRecovered: parseMoney(form.amountRecovered),
      outstandingBalance: parseMoney(form.outstandingBalance),
      paymentMethod: form.paymentMethod || null,
      paymentReference: form.paymentReference.trim() || null,
      status: form.status,
      priority: form.priority,
      province: location.province.trim(),
      district: location.district.trim(),
      sector: location.sector.trim(),
      cell: location.cell.trim(),
      village: location.village.trim(),
      workArea: form.workArea.trim() || null,
      companyRepresentative: form.companyRepresentative.trim() || null,
      representativeContact: form.representativeContact.trim() || null,
      companyResponse: form.companyResponse.trim() || null,
      commitmentDate: form.commitmentDate || null,
      followUpRequired: Boolean(form.followUpRequired),
      nextFollowUpDate: form.followUpRequired && form.nextFollowUpDate ? form.nextFollowUpDate : null,
      summary: form.summary.trim(),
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

    if (!editingCase && !pdfFile) {
      setFormError('Attach the recovery case report PDF.');
      return;
    }

    setSaving(true);
    try {
      const payload = await buildPayload();
      if (editingCase) {
        await updateRecoveryCase(editingCase.id, payload);
      } else {
        await createRecoveryCase(payload);
      }
      setIsModalOpen(false);
      await fetchData();
    } catch (err) {
      setFormError(normalizeError(err));
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(row) {
    setDeleting(true);
    try {
      await deleteRecoveryCase(String(row.id));
      setDeleteTarget(null);
      await fetchData();
    } catch (e) {
      setDeleteTarget(null);
      showFeedback(normalizeError(e), 'Could not delete recovery case');
    } finally {
      setDeleting(false);
    }
  }

  function canMutateCase(row) {
    return canMutateOwnReport(row, currentUserId, 'staffId', {
      isAdmin: currentUser?.role === 'ADMIN',
    });
  }

  async function onApprove(row) {
    setReviewing(true);
    clearFeedback();
    try {
      await reviewRecoveryCase(String(row.id), { approved: true });
      setViewCase(null);
      await fetchData();
    } catch (e) {
      showFeedback(normalizeError(e), 'Could not approve recovery case');
    } finally {
      setReviewing(false);
    }
  }

  async function submitReturn(feedbackText) {
    if (!returnTarget) return;
    setReviewing(true);
    clearFeedback();
    try {
      await reviewRecoveryCase(String(returnTarget.id), {
        approved: false,
        rejectionReason: feedbackText,
      });
      setReturnTarget(null);
      setViewCase(null);
      await fetchData();
    } catch (e) {
      showFeedback(normalizeError(e), 'Could not return recovery case');
    } finally {
      setReviewing(false);
    }
  }

  const canRecord = canRecordProp != null ? Boolean(canRecordProp) : isReviewer || lockStaffLocation;

  const exportRows = useMemo(
    () =>
      filteredCases.map((row) => ({
        referenceNumber: row.referenceNumber || '—',
        recoveryDate: row.recoveryDate || '—',
        memberName: traderOf(row),
        staffName: row.staffName || '—',
        recoveryType: recoveryTypeLabel(row.recoveryType),
        status: recoveryStatusLabel(row.status),
        priority: recoveryPriorityLabel(row.priority),
        expectedAmount: row.expectedAmount ?? 0,
        amountRecovered: row.amountRecovered ?? 0,
        outstandingBalance: row.outstandingBalance ?? 0,
        paymentMethod: paymentMethodLabel(row.paymentMethod),
        paymentReference: row.paymentReference || '—',
        location: caseLocationLabel(row),
        followUp: row.followUpRequired ? (row.nextFollowUpDate || 'Yes') : 'No',
        review: formatSubmissionStatusShort(row.submissionStatus),
        report: row.hasPdf ? row.pdfFileName || 'Attached' : '—',
        summary: row.summary || '—',
      })),
    [filteredCases, traderOf]
  );

  const exportColumns = useMemo(() => {
    const cols = [
      { key: 'referenceNumber', label: 'Reference' },
      { key: 'recoveryDate', label: 'Recovery date' },
      { key: 'memberName', label: 'Mineral trader' },
    ];
    if (showOfficerColumn) cols.push({ key: 'staffName', label: 'Recovery officer' });
    cols.push(
      { key: 'recoveryType', label: 'Recovery type' },
      { key: 'status', label: 'Status' },
      { key: 'priority', label: 'Priority' },
      { key: 'expectedAmount', label: 'Expected (Rwf)' },
      { key: 'amountRecovered', label: 'Recovered (Rwf)' },
      { key: 'outstandingBalance', label: 'Outstanding (Rwf)' },
      { key: 'paymentMethod', label: 'Payment method' },
      { key: 'paymentReference', label: 'Payment reference' },
      { key: 'location', label: 'Location' },
      { key: 'followUp', label: 'Follow-up' },
      { key: 'review', label: 'Review' },
      { key: 'report', label: 'Report PDF' },
      { key: 'summary', label: 'Summary' }
    );
    return cols;
  }, [showOfficerColumn]);

  const exportMeta = useMemo(() => {
    const filters = {};
    if (reviewFilter !== 'ALL') filters.Review = REVIEW_FILTERS.find((f) => f.id === reviewFilter)?.label || reviewFilter;
    if (caseStatusFilter !== 'ALL') filters['Case status'] = recoveryStatusLabel(caseStatusFilter);
    if (query.trim()) filters.Search = query.trim();
    return {
      title: isReviewer ? 'Recovery cases register' : 'My recovery cases',
      subtitle: 'Contribution recovery follow-ups and finance support cases.',
      generatedBy: {
        name: currentUser
          ? `${currentUser.firstName || ''} ${currentUser.lastName || ''}`.trim() || currentUser.email
          : '',
        email: currentUser?.email,
        role: currentUser?.role,
      },
      filters,
    };
  }, [currentUser, isReviewer, query, reviewFilter, caseStatusFilter]);

  function onExportExcel() {
    exportReportToExcel({
      ...exportMeta,
      columns: exportColumns,
      rows: exportRows,
      filename: isReviewer ? 'recovery_cases_register' : 'my_recovery_cases',
    });
  }

  function onExportPdf() {
    exportReportToPdf({
      ...exportMeta,
      columns: exportColumns,
      rows: exportRows,
      filename: isReviewer ? 'recovery_cases_register' : 'my_recovery_cases',
    });
  }

  const hasFilters = query.trim() !== '' || reviewFilter !== 'ALL' || caseStatusFilter !== 'ALL';
  const thClass = 'whitespace-nowrap px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide text-ink-muted';
  const isRevising = editingCase?.submissionStatus === 'REJECTED';
  const formTitle = isRevising ? 'Revise recovery case' : editingCase ? 'Update recovery case' : 'Log recovery case';
  const assignedArea = [currentUser?.assignedDistrict, currentUser?.assignedProvince].filter(Boolean).join(', ');
  const formExpected = parseMoney(form.expectedAmount);
  const formRecovered = parseMoney(form.amountRecovered);
  const formOutstanding = parseMoney(form.outstandingBalance);
  const formPercent = recoveryPercent(formExpected, formRecovered);
  const autoFilled = Boolean(form.memberId && form.periodUnderReview);

  function toggleReview(id) {
    setReviewFilter((prev) => (prev === id ? 'ALL' : id));
  }

  function clearFilters() {
    setQuery('');
    setReviewFilter('ALL');
    setCaseStatusFilter('ALL');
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
                {isReviewer ? 'Recovery cases' : 'My recovery cases'}
              </h2>
              <p className="m-0 mt-1 max-w-2xl text-sm text-ink-muted">
                Record contribution recovery follow-ups, payment commitments and site verification actions to support finance oversight.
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
                  <Icon name="plus" /> Log recovery case
                </button>
              ) : null}
            </div>
          </header>

          {/* Stats */}
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Recovery case statistics">
            <StatTile
              icon="list"
              label="Cases"
              value={loading ? '…' : stats.total.toLocaleString()}
              hint={loading ? '' : `${stats.thisMonth.toLocaleString()} this month`}
            />
            <StatTile
              icon="wallet"
              tone="success"
              label="Recovered"
              value={loading ? '…' : formatRwf(stats.recovered)}
              hint={loading ? '' : `${stats.rate}% of ${formatRwf(stats.expected)}`}
            >
              {!loading ? <ProgressBar percent={stats.rate} className="bg-border" /> : null}
            </StatTile>
            <StatTile
              icon="alert"
              tone={stats.outstanding > 0 ? 'danger' : 'default'}
              label="Outstanding"
              value={loading ? '…' : formatRwf(stats.outstanding)}
              hint={
                loading
                  ? ''
                  : stats.overdue
                    ? `${stats.overdue} follow-up${stats.overdue === 1 ? '' : 's'} overdue`
                    : `${stats.followUps} follow-up${stats.followUps === 1 ? '' : 's'} pending`
              }
            />
            <StatTile
              icon="clock"
              tone={stats.byReview.PENDING ? 'warning' : 'default'}
              label="Pending review"
              value={loading ? '…' : stats.byReview.PENDING.toLocaleString()}
              hint={loading ? '' : `${stats.byReview.REJECTED.toLocaleString()} returned`}
              onClick={() => toggleReview('PENDING')}
              active={reviewFilter === 'PENDING'}
            />
          </section>

          {/* Table */}
          <section className="overflow-hidden rounded-rma-lg border border-border bg-surface shadow-rma">
            <div className="flex flex-col gap-3 border-b border-border p-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5" role="group" aria-label="Filter by review status">
                {REVIEW_FILTERS.map((f) => {
                  const active = reviewFilter === f.id;
                  const count = f.id === 'ALL' ? stats.total : stats.byReview[f.id];
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setReviewFilter(f.id)}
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
                  value={caseStatusFilter}
                  onChange={(e) => setCaseStatusFilter(e.target.value)}
                  aria-label="Filter by case status"
                  className={cx(inputBase, 'h-10 cursor-pointer px-3 sm:w-52')}
                >
                  <option value="ALL">All case statuses</option>
                  {RECOVERY_STATUS.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label} ({stats.byCaseStatus[s.value] ?? 0})
                    </option>
                  ))}
                </select>
                <div className="relative w-full sm:w-72">
                  <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-ink-faint">
                    <Icon name="search" />
                  </span>
                  <input
                    type="search"
                    placeholder="Search reference, trader, summary…"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    aria-label="Search recovery cases"
                    className={cx(inputBase, 'h-10 pl-10 pr-3.5')}
                  />
                </div>
              </div>
            </div>

            {loading ? (
              <SkeletonRows rows={5} />
            ) : filteredCases.length === 0 ? (
              <EmptyState
                icon={hasFilters ? 'search' : 'wallet'}
                title={hasFilters ? 'No cases match your filters' : 'No recovery cases recorded yet'}
                text={
                  hasFilters
                    ? 'Try a different search or status.'
                    : canRecord ? 'Log a case after each recovery visit or payment follow-up.' : 'Cases will appear here once recovery officers log them.'
                }
                action={
                  hasFilters ? (
                    <button type="button" className={btn('secondary')} onClick={clearFilters}>Clear filters</button>
                  ) : canRecord ? (
                    <button type="button" className={btn('primary')} onClick={openCreateModal}>
                      <Icon name="plus" /> Log recovery case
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
                      <col className="w-[136px]" />
                      <col />
                      {showOfficerColumn ? <col className="w-[13%]" /> : null}
                      <col className="w-[170px]" />
                      <col className="w-[168px]" />
                      <col className="w-[112px]" />
                      <col className="w-[104px]" />
                    </colgroup>
                    <thead>
                      <tr className="border-b border-border bg-canvas">
                        <th className={cx(thClass, 'pl-5')}>Case</th>
                        <th className={thClass}>Mineral trader</th>
                        {showOfficerColumn ? <th className={thClass}>Officer</th> : null}
                        <th className={thClass}>Recovery</th>
                        <th className={thClass}>Case status</th>
                        <th className={thClass}>Review</th>
                        <th className={cx(thClass, 'pr-5 text-right')}><span className="sr-only">Actions</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredCases.map((row) => {
                        const trader = traderOf(row);
                        const typeLabel = recoveryTypeLabel(row.recoveryType);
                        const outstanding = Number(row.outstandingBalance) || 0;
                        const percent = recoveryPercent(row.expectedAmount, row.amountRecovered);
                        const followUp = followUpState(row);
                        const reviewable = canReviewReports && row.submissionStatus === 'PENDING';
                        return (
                          <tr
                            key={row.id}
                            onClick={() => setViewCase(row)}
                            className="cursor-pointer border-b border-border transition-colors last:border-b-0 hover:bg-[#fbfaf8]"
                          >
                            {/* Case: reference + date */}
                            <td className="py-3 pl-5 pr-3 align-middle">
                              <div className="flex min-w-0 items-center gap-1.5">
                                <span className="truncate font-mono text-[13px] font-semibold text-ink-heading" title={row.referenceNumber || undefined}>
                                  {row.referenceNumber || '—'}
                                </span>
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
                              <p className="m-0 mt-0.5 text-xs text-ink-muted">{formatDate(row.recoveryDate)}</p>
                            </td>

                            {/* Trader + type */}
                            <td className="px-3 py-3 align-middle">
                              <p className="m-0 truncate font-semibold text-ink-heading" title={trader}>{trader}</p>
                              <p className="m-0 mt-0.5 truncate text-xs text-ink-muted" title={typeLabel}>
                                {typeLabel}
                                {row.periodUnderReview ? <span className="text-ink-faint"> · {formatPeriod(row.periodUnderReview)}</span> : null}
                              </p>
                            </td>

                            {showOfficerColumn ? (
                              <td className="px-3 py-3 align-middle">
                                <div className="flex min-w-0 items-center gap-2">
                                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary-soft text-[10px] font-bold uppercase text-primary" aria-hidden="true">
                                    {initialsOf(row.staffName)}
                                  </span>
                                  <span className="truncate text-ink-heading" title={row.staffName || undefined}>{row.staffName || '—'}</span>
                                </div>
                              </td>
                            ) : null}

                            {/* Recovery progress */}
                            <td className="px-3 py-3 align-middle">
                              <div className="flex items-baseline justify-between gap-2">
                                <span className={cx('truncate font-semibold tabular-nums', outstanding > 0 ? 'text-danger' : 'text-success')}>
                                  {outstanding > 0 ? formatRwf(outstanding) : 'Fully recovered'}
                                </span>
                                <span className="shrink-0 text-[11px] font-semibold tabular-nums text-ink-muted">{percent}%</span>
                              </div>
                              <ProgressBar percent={percent} className="mt-1.5 bg-border" />
                              <p className="m-0 mt-1 truncate text-[11px] text-ink-muted tabular-nums">
                                {outstanding > 0 ? 'outstanding · ' : ''}{formatRwf(row.amountRecovered ?? 0)} of {formatRwf(row.expectedAmount ?? 0)}
                              </p>
                            </td>

                            {/* Case status + priority / follow-up */}
                            <td className="px-3 py-3 align-middle">
                              <CaseStatusBadge status={row.status} />
                              <div className="mt-1">
                                {followUp === 'overdue' ? (
                                  <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-danger">
                                    <Icon name="calendar" className="h-3 w-3" /> Follow-up overdue
                                  </span>
                                ) : (
                                  <PriorityText priority={row.priority} />
                                )}
                              </div>
                            </td>

                            <td className="px-3 py-3 align-middle"><ReviewBadge status={row.submissionStatus} /></td>

                            <td className="py-3 pl-3 pr-5 text-right align-middle">
                              <button
                                type="button"
                                className={btn(reviewable ? 'primary' : 'secondary', 'sm', 'whitespace-nowrap')}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setViewCase(row);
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
                  {filteredCases.map((row) => {
                    const trader = traderOf(row);
                    const outstanding = Number(row.outstandingBalance) || 0;
                    const percent = recoveryPercent(row.expectedAmount, row.amountRecovered);
                    const reviewable = canReviewReports && row.submissionStatus === 'PENDING';
                    return (
                      <li key={row.id} className="p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="m-0 truncate font-semibold text-ink-heading">{trader}</p>
                            <p className="m-0 text-xs text-ink-muted">
                              <span className="font-mono">{row.referenceNumber || '—'}</span> · {formatDate(row.recoveryDate)}
                            </p>
                          </div>
                          <CaseStatusBadge status={row.status} />
                        </div>
                        <div className="mt-3 rounded-rma bg-canvas px-3 py-2.5">
                          <div className="flex items-baseline justify-between gap-2 text-sm">
                            <span className="text-ink-muted">{recoveryTypeLabel(row.recoveryType)}</span>
                            <span className={cx('font-semibold tabular-nums', outstanding > 0 ? 'text-danger' : 'text-success')}>
                              {outstanding > 0 ? `${formatRwf(outstanding)} due` : 'Recovered'}
                            </span>
                          </div>
                          <ProgressBar percent={percent} className="mt-2 bg-border" />
                          <div className="mt-2 flex items-center justify-between gap-2">
                            <PriorityText priority={row.priority} />
                            <ReviewBadge status={row.submissionStatus} />
                          </div>
                        </div>
                        <div className="mt-3 flex gap-2">
                          {row.hasPdf ? (
                            <div className="min-w-0 flex-1"><PdfChip name={row.pdfFileName} onClick={() => openSavedPdfViewer(row)} /></div>
                          ) : <span className="flex-1" />}
                          <button type="button" className={btn(reviewable ? 'primary' : 'secondary', 'sm')} onClick={() => setViewCase(row)}>
                            {reviewable ? 'Review' : 'View'} <Icon name="chevron" className="h-3.5 w-3.5" />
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

      {/* ======================= Log / edit recovery case ======================= */}
      <Modal open={isModalOpen} onClose={closeModal} labelledBy="rc-form-title" size="max-w-3xl">
        <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
          <ModalHeader
            id="rc-form-title"
            icon={editingCase ? 'edit' : 'wallet'}
            title={formTitle}
            subtitle={
              isRevising
                ? 'Address the reviewer feedback, then resubmit for review.'
                : 'Record the trader, amounts, what was agreed and the follow-up plan.'
            }
            onClose={closeModal}
          />
          <ModalBody>
            {isRevising ? (
              <RejectionNotice
                reviewerName={editingCase.reviewerName}
                rejectionReason={editingCase.rejectionReason}
                canRevise={canReviseOwnReport(editingCase, currentUserId, 'staffId', { isAdmin: currentUser?.role === 'ADMIN' })}
              />
            ) : null}

            {formError ? <Alert onDismiss={() => setFormError('')}>{formError}</Alert> : null}

            {/* 1. Case details */}
            <section>
              <StepTitle n={1} title="Case details" hint="Which trader, which period, and what kind of recovery action." />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Mineral trader" required className="sm:col-span-2">
                  <select name="memberId" value={form.memberId} onChange={onFieldChange} required className={cx(inputMd, 'cursor-pointer')}>
                    <option value="">Select mineral trader…</option>
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>{m.companyName}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Recovery date" required>
                  <input type="date" name="recoveryDate" value={form.recoveryDate} onChange={onFieldChange} required className={inputMd} />
                </Field>
                <Field label="Period under review">
                  <input type="month" name="periodUnderReview" value={form.periodUnderReview} onChange={onFieldChange} className={inputMd} />
                </Field>
                <Field label="Recovery type" required>
                  <select name="recoveryType" value={form.recoveryType} onChange={onFieldChange} required className={cx(inputMd, 'cursor-pointer')}>
                    <option value="">Select type…</option>
                    {RECOVERY_TYPES.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Case status" required>
                  <select name="status" value={form.status} onChange={onFieldChange} required className={cx(inputMd, 'cursor-pointer')}>
                    {RECOVERY_STATUS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </Field>
                <div className="sm:col-span-2">
                  <p className="m-0 mb-1.5 text-sm font-medium text-ink-heading">
                    Priority <span className="text-danger">*</span>
                  </p>
                  <div role="radiogroup" aria-label="Priority" className="grid grid-cols-3 gap-2">
                    {RECOVERY_PRIORITY.map((opt) => {
                      const selected = form.priority === opt.value;
                      const style = PRIORITY_STYLES[opt.value] || PRIORITY_STYLES.LOW;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => setField('priority', opt.value)}
                          className={cx(
                            'flex h-11 cursor-pointer items-center justify-center gap-2 rounded-[10px] border text-sm font-semibold transition',
                            selected ? cx(style.selected, 'ring-2 ring-current') : 'border-border bg-surface text-ink-heading hover:border-border-strong'
                          )}
                        >
                          <span className={cx('h-2 w-2 rounded-full', style.dot)} /> {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>

            {/* 2. Financials */}
            <section>
              <StepTitle n={2} title="Financial details" hint="Amounts in Rwf. Outstanding updates as you type." />
              {autoFilled ? (
                <div className="mb-3">
                  <Alert tone="info">
                    Amounts were filled in from RMA contribution records for this trader and {formatPeriod(form.periodUnderReview)}. Adjust them if needed.
                  </Alert>
                </div>
              ) : null}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Field label="Expected amount" required>
                  <MoneyInput name="expectedAmount" min="0" step="1" value={form.expectedAmount} onChange={onFieldChange} required />
                </Field>
                <Field label="Amount recovered" required>
                  <MoneyInput name="amountRecovered" min="0" step="1" value={form.amountRecovered} onChange={onFieldChange} required />
                </Field>
                <Field label="Outstanding balance" required>
                  <MoneyInput
                    name="outstandingBalance"
                    min="0"
                    step="1"
                    value={form.outstandingBalance}
                    onChange={onFieldChange}
                    required
                    className={formOutstanding > 0 ? 'font-semibold text-danger' : ''}
                  />
                </Field>
              </div>
              {formExpected > 0 || formRecovered > 0 ? (
                <div className="mt-3 rounded-rma border border-border bg-canvas px-4 py-3">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="font-semibold text-ink-heading">{formPercent}% recovered</span>
                    <span className={cx('font-semibold tabular-nums', formOutstanding > 0 ? 'text-danger' : 'text-success')}>
                      {formOutstanding > 0 ? `${formatRwf(formOutstanding)} still due` : 'Nothing outstanding'}
                    </span>
                  </div>
                  <ProgressBar percent={formPercent} className="mt-2 h-2 bg-border" />
                </div>
              ) : null}
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-[200px_1fr]">
                <Field label="Payment method">
                  <select name="paymentMethod" value={form.paymentMethod} onChange={onFieldChange} className={cx(inputMd, 'cursor-pointer')}>
                    <option value="">Not specified</option>
                    {PAYMENT_METHODS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Payment reference">
                  <input
                    type="text"
                    name="paymentReference"
                    value={form.paymentReference}
                    onChange={onFieldChange}
                    maxLength={120}
                    placeholder="Receipt or transaction ID"
                    className={inputMd}
                  />
                </Field>
              </div>
            </section>

            {/* 3. Site & location */}
            <section>
              <StepTitle
                n={3}
                title="Site & location"
                hint={lockStaffLocation ? 'Province and district come from your operating area.' : 'Where the recovery action took place.'}
              />
              <div className="flex flex-col gap-4 rounded-rma border border-border bg-canvas p-4">
                <Field label="Work area / site">
                  <input
                    type="text"
                    name="workArea"
                    value={form.workArea}
                    onChange={onFieldChange}
                    maxLength={200}
                    placeholder="Pit, plant, stockpile, office…"
                    className={inputMd}
                  />
                </Field>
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
              </div>
            </section>

            {/* 4. Contact & follow-up */}
            <section>
              <StepTitle n={4} title="Trader contact & follow-up" hint="Who you met, what they committed to, and when to check again." />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Field label="Representative met">
                  <input
                    type="text"
                    name="companyRepresentative"
                    value={form.companyRepresentative}
                    onChange={onFieldChange}
                    maxLength={200}
                    placeholder="Full name"
                    className={inputMd}
                  />
                </Field>
                <Field label="Representative phone">
                  <input
                    type="tel"
                    name="representativeContact"
                    value={form.representativeContact}
                    onChange={onFieldChange}
                    maxLength={50}
                    placeholder="07…"
                    className={inputMd}
                  />
                </Field>
                <Field label="Commitment date" hint="When the trader promised to pay.">
                  <input type="date" name="commitmentDate" value={form.commitmentDate} onChange={onFieldChange} className={inputMd} />
                </Field>
              </div>

              <div
                className={cx(
                  'mt-4 flex flex-col gap-3 rounded-rma border px-4 py-3 transition sm:flex-row sm:items-center sm:justify-between',
                  form.followUpRequired ? 'border-primary-border bg-primary-soft' : 'border-border bg-surface'
                )}
              >
                <label className="flex cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    name="followUpRequired"
                    checked={form.followUpRequired}
                    onChange={onFieldChange}
                    className="h-4 w-4 shrink-0 cursor-pointer accent-[rgb(var(--rma-primary-rgb))]"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-ink-heading">Follow-up required</span>
                    <span className="block text-xs text-ink-muted">Schedule another visit or call for this case.</span>
                  </span>
                </label>
                {form.followUpRequired ? (
                  <label className="flex items-center gap-2 text-sm text-ink-heading sm:shrink-0">
                    <span className="whitespace-nowrap text-xs font-semibold text-ink-muted">Next follow-up</span>
                    <input
                      type="date"
                      name="nextFollowUpDate"
                      value={form.nextFollowUpDate}
                      onChange={onFieldChange}
                      min={form.recoveryDate || undefined}
                      className={cx(inputBase, 'h-10 px-3 sm:w-44')}
                    />
                  </label>
                ) : null}
              </div>

              <Field label="Trader response" className="mt-4">
                <textarea
                  name="companyResponse"
                  value={form.companyResponse}
                  onChange={onFieldChange}
                  rows={3}
                  maxLength={TEXT_MAX}
                  placeholder="What did the trader say or agree to?"
                  className={textareaMd}
                />
              </Field>
            </section>

            {/* 5. Action summary */}
            <section>
              <StepTitle n={5} title="Action summary" />
              <div className="flex flex-col gap-4">
                <Field
                  label="Summary of action taken"
                  required
                  hint={`${form.summary.length.toLocaleString()} / ${SUMMARY_MAX.toLocaleString()} characters`}
                >
                  <textarea
                    name="summary"
                    value={form.summary}
                    onChange={onFieldChange}
                    rows={4}
                    maxLength={SUMMARY_MAX}
                    required
                    placeholder="Visit made, documents checked, notice issued, payment received…"
                    className={textareaMd}
                  />
                </Field>
                <Field label="Internal notes">
                  <textarea
                    name="notes"
                    value={form.notes}
                    onChange={onFieldChange}
                    rows={2}
                    maxLength={TEXT_MAX}
                    className={textareaMd}
                  />
                </Field>
              </div>
            </section>

            {/* 6. Report */}
            <section>
              <StepTitle
                n={6}
                title={<>Case report PDF {!editingCase ? <span className="text-danger">*</span> : null}</>}
                hint="Attach the case report (PDF, max 5 MB)."
              />
              <input ref={pdfInputRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={onPdfSelected} />

              {pdfFile || editingCase?.hasPdf ? (
                <div className={cx('flex flex-col gap-3 rounded-rma border p-3 sm:flex-row sm:items-center', pdfFile ? 'border-success-border bg-success-bg' : 'border-border bg-canvas')}>
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="grid h-11 w-10 shrink-0 place-items-center rounded-lg bg-danger-bg text-[10px] font-extrabold tracking-wide text-danger">PDF</span>
                    <div className="min-w-0">
                      <p className="m-0 truncate text-sm font-semibold text-ink-heading">
                        {pdfFile ? pdfFile.name : editingCase.pdfFileName || 'recovery-case.pdf'}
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
                      onClick={() => (pdfFile ? openLocalPdfPreview(pdfFile) : openSavedPdfViewer(editingCase))}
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
              {saving ? <Spinner /> : <Icon name={editingCase ? 'tick' : 'send'} />}
              {saving ? 'Saving…' : isRevising ? 'Resubmit for review' : editingCase ? 'Save changes' : 'Log case'}
            </button>
          </ModalFooter>
        </form>
      </Modal>

      <RecoveryCaseViewModal
        row={viewCase}
        traderName={viewCase ? (viewCase.memberName || memberMap.get(String(viewCase.memberId)) || 'Mineral trader') : ''}
        reviewing={reviewing}
        canMutate={viewCase ? canMutateCase(viewCase) : false}
        canRevise={viewCase ? canReviseOwnReport(viewCase, currentUserId, 'staffId', { isAdmin: currentUser?.role === 'ADMIN' }) : false}
        canReviewReports={canReviewReports}
        onClose={() => setViewCase(null)}
        onEdit={() => {
          openEditModal(viewCase);
          setViewCase(null);
        }}
        onDelete={() => {
          setDeleteTarget(viewCase);
          setViewCase(null);
        }}
        onApprove={() => onApprove(viewCase)}
        onReturn={() => {
          setReturnTarget(viewCase);
          setViewCase(null);
        }}
        onViewPdf={() => {
          openSavedPdfViewer(viewCase);
          setViewCase(null);
        }}
        onDownloadPdf={() => {
          downloadRecoveryCasePdf(viewCase.id, viewCase.pdfFileName || 'recovery-case.pdf');
        }}
      />

      {returnTarget ? (
        <StaffReportReturnModal
          title="Return recovery case to staff"
          reportLabel="recovery case"
          reviewing={reviewing}
          onClose={() => !reviewing && setReturnTarget(null)}
          onSubmit={submitReturn}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        busy={deleting}
        title="Delete recovery case?"
        message={
          deleteTarget ? (
            <>
              Case <span className="font-mono font-semibold text-ink-heading">{deleteTarget.referenceNumber || '—'}</span> for{' '}
              <span className="font-semibold text-ink-heading">{traderOf(deleteTarget)}</span> will be permanently removed.
            </>
          ) : ''
        }
        confirmLabel="Yes, delete"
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
