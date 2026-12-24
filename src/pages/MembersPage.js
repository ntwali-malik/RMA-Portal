import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  createMember,
  deleteMember,
  listMembers,
  updateMember,
} from '../services/memberService';
import { clearStoredToken } from '../auth/authStorage';
import { ApiError } from '../services/userService';
import { formatMemberRoles, memberRoles } from '../utils/memberRoles';
import {
  describeLicenseExpiry,
  formatLicenseExpiryDate,
  formatLicenseExpiryStatus,
  getMemberLicenseEntries,
  getMemberWorstLicenseStatus,
  memberMatchesLicenseFilter,
} from '../utils/memberLicenseExpiry';
import { canMutateMemberFor, canCreateMembersFor, getCurrentRole } from '../auth/authSession';
import LocationCascade from '../components/LocationCascade';
import FeedbackModal from '../components/FeedbackModal';
import { REQUEST_FEEDBACK_TITLE } from '../hooks/useFeedbackModal';
import { formatLocationPath, findProvinceForDistrict, loadRwandaLocations } from '../services/locationService';
import {
  MINING_CATEGORIES,
  MINING_CATEGORY_NOT_SET,
  countMiningCategories,
  memberMiningCategory,
  miningCategoryLabel,
} from '../utils/miningCategory';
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
  RuleInput,
} from '../components/ui/tw';
// LocationCascade renders .member-form-field / .member-form-label (defined here).
import './membersPage.css';

/* Styled with Tailwind — shared pieces live in components/ui/tw.js. */

const TYPE_FILTERS = [
  { id: 'ALL', label: 'All' },
  { id: 'MINING_COMPANY', label: 'Mining companies' },
  { id: 'MINERAL_TRADER', label: 'Mineral traders' },
];

const MEMBER_STATUSES = [
  { value: 'ACTIVE', label: 'Active', tone: 'success' },
  { value: 'PENDING', label: 'Pending', tone: 'warning' },
  { value: 'INACTIVE', label: 'Inactive', tone: 'neutral' },
];

const LICENSE_TONES = {
  VALID: { tone: 'success', text: 'text-ink-muted' },
  EXPIRING_SOON: { tone: 'warning', text: 'text-warning' },
  EXPIRED: { tone: 'danger', text: 'text-danger' },
  MISSING: { tone: 'neutral', text: 'text-ink-muted' },
};

const MINING_PERSONNEL = [
  { label: 'Mine manager', nameField: 'mineManager', contactField: 'mineManagerPhone' },
  { label: 'Mine engineer', nameField: 'mineEngineer', contactField: 'mineEngineerPhone' },
  { label: 'Environmentalist', nameField: 'environmentalist', contactField: 'environmentalistPhone' },
  { label: 'Geologist', nameField: 'geologist', contactField: 'geologistPhone' },
];

const TRADER_PERSONNEL = [
  { label: 'Operations manager', nameField: 'operationsManager', contactField: 'operationsManagerContact' },
  { label: 'Chief finance officer', nameField: 'chiefFinanceOfficer', contactField: 'chiefFinanceOfficerContact' },
];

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
  '[&_select:disabled]:cursor-not-allowed [&_select:disabled]:bg-canvas [&_select:disabled]:text-ink-faint'
);

const emptyForm = {
  companyName: '',
  tinNumber: '',
  miningLicenseNumber: '',
  miningLicenseExpiry: '',
  miningCategory: '',
  traderLicenseNumber: '',
  traderLicenseExpiry: '',
  province: '',
  district: '',
  sector: '',
  cell: '',
  village: '',
  representativeName: '',
  mineManager: '',
  mineManagerPhone: '',
  mineEngineer: '',
  mineEngineerPhone: '',
  environmentalist: '',
  environmentalistPhone: '',
  geologist: '',
  geologistPhone: '',
  operationsManager: '',
  operationsManagerContact: '',
  chiefFinanceOfficer: '',
  chiefFinanceOfficerContact: '',
  phone: '',
  email: '',
  roleMiningCompany: true,
  roleMineralTrader: false,
  status: 'ACTIVE',
};

const LICENSE_FILTERS = [
  { value: '', label: 'All licenses' },
  { value: 'ATTENTION', label: 'Needs attention' },
  { value: 'EXPIRED', label: 'Expired' },
  { value: 'EXPIRING_SOON', label: 'Expiring soon' },
  { value: 'VALID', label: 'Valid' },
];

const MINING_FIELD_KEYS = [
  'mineManager',
  'mineManagerPhone',
  'mineEngineer',
  'mineEngineerPhone',
  'environmentalist',
  'environmentalistPhone',
  'geologist',
  'geologistPhone',
];

const TRADER_FIELD_KEYS = [
  'operationsManager',
  'operationsManagerContact',
  'chiefFinanceOfficer',
  'chiefFinanceOfficerContact',
];

function blankFields(keys) {
  return Object.fromEntries(keys.map((k) => [k, '']));
}

function normalizeLocationPart(value) {
  return String(value || '').trim().toLowerCase();
}

function findMiningLocationConflict(members, form, excludeId) {
  if (!form.roleMiningCompany) return null;
  if (!form.province?.trim() || !form.district?.trim() || !form.sector?.trim() || !form.cell?.trim() || !form.village?.trim()) {
    return null;
  }
  return members.find((member) => {
    if (excludeId != null && Number(member.id) === Number(excludeId)) return false;
    if (!memberRoles(member).includes('MINING_COMPANY')) return false;
    return normalizeLocationPart(member.province) === normalizeLocationPart(form.province)
      && normalizeLocationPart(member.district) === normalizeLocationPart(form.district)
      && normalizeLocationPart(member.sector) === normalizeLocationPart(form.sector)
      && normalizeLocationPart(member.cell) === normalizeLocationPart(form.cell)
      && normalizeLocationPart(member.village) === normalizeLocationPart(form.village);
  }) || null;
}

function buildMemberPayload(form) {
  const roles = [];
  if (form.roleMiningCompany) roles.push('MINING_COMPANY');
  if (form.roleMineralTrader) roles.push('MINERAL_TRADER');
  const payload = {
    companyName: form.companyName,
    tinNumber: form.tinNumber,
    province: form.province?.trim() || null,
    district: form.district,
    sector: form.sector?.trim() || null,
    cell: form.cell?.trim() || null,
    village: form.village?.trim() || null,
    representativeName: form.representativeName,
    phone: form.phone,
    email: form.email,
    roles,
    status: form.status,
  };
  if (form.roleMiningCompany) {
    payload.miningLicenseNumber = form.miningLicenseNumber?.trim() || null;
    payload.miningLicenseExpiry = form.miningLicenseExpiry?.trim() || null;
    payload.miningCategory = form.miningCategory || null;
    MINING_FIELD_KEYS.forEach((key) => {
      payload[key] = form[key]?.trim() || null;
    });
  } else {
    payload.miningLicenseNumber = null;
    payload.miningLicenseExpiry = null;
    payload.miningCategory = null;
    MINING_FIELD_KEYS.forEach((key) => {
      payload[key] = null;
    });
  }
  if (form.roleMineralTrader) {
    payload.traderLicenseNumber = form.traderLicenseNumber?.trim() || null;
    payload.traderLicenseExpiry = form.traderLicenseExpiry?.trim() || null;
    TRADER_FIELD_KEYS.forEach((key) => {
      payload[key] = form[key]?.trim() || null;
    });
  } else {
    payload.traderLicenseNumber = null;
    payload.traderLicenseExpiry = null;
    TRADER_FIELD_KEYS.forEach((key) => {
      payload[key] = null;
    });
  }
  return payload;
}

function toDateInputValue(value) {
  if (!value) return '';
  const raw = String(value).trim();
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(raw);
  return iso ? iso[1] : '';
}

function normalizeError(error) {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return 'Your session expired. Please sign in again.';
    }
    if (error.status === 403) {
      return 'You do not have permission to manage members. Sign in with an ADMIN account.';
    }
    return typeof error.body === 'string' && error.body
      ? error.body
      : error.message || 'Request failed';
  }
  return 'Unexpected error. Please try again.';
}

/* ---------- small pieces ---------- */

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

function StatusBadge({ status }) {
  const meta = MEMBER_STATUSES.find((s) => s.value === String(status || '').toUpperCase());
  return <Badge tone={meta?.tone || 'neutral'} dot>{meta?.label || status || '—'}</Badge>;
}

function LicenseBadge({ status }) {
  if (!status) return null;
  return <Badge tone={LICENSE_TONES[status]?.tone || 'neutral'}>{formatLicenseExpiryStatus(status)}</Badge>;
}

/** Most urgent license of the member; the tooltip lists all of them. */
function LicenseCell({ member }) {
  const entries = getMemberLicenseEntries(member);
  const worst = getMemberWorstLicenseStatus(member);
  const entry = entries.find((e) => e.status === worst);
  if (!entry) return <span className="text-ink-faint">—</span>;
  return (
    <div title={entries.map((e) => [e.label, e.number, describeLicenseExpiry(e)].filter(Boolean).join(' ')).join('\n')}>
      <LicenseBadge status={worst} />
      {worst !== 'MISSING' ? (
        <p className={cx('m-0 mt-1 whitespace-nowrap text-xs tabular-nums', LICENSE_TONES[worst]?.text)}>
          {formatLicenseExpiryDate(entry.expiry)}
        </p>
      ) : null}
    </div>
  );
}

function MemberType({ member }) {
  const roles = memberRoles(member);
  const category = memberMiningCategory(member);
  return (
    <div className="min-w-0">
      {roles.length === 0 ? <span className="text-ink-faint">—</span> : null}
      {roles.map((role) => (
        <p key={role} className="m-0 truncate text-ink-heading">{formatMemberRoles({ roles: [role] })}</p>
      ))}
      {category ? (
        <p className={cx('m-0 mt-0.5 truncate text-xs', category === MINING_CATEGORY_NOT_SET ? 'font-semibold text-warning' : 'text-ink-muted')}>
          {category === MINING_CATEGORY_NOT_SET ? 'Category missing' : miningCategoryLabel(category)}
        </p>
      ) : null}
    </div>
  );
}

function StatTile({ label, value, hint, icon, tone = 'default', onClick, active = false }) {
  const tones = {
    default: { value: 'text-ink-heading', icon: 'bg-primary-soft text-primary' },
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
        {hint ? <span className="block truncate text-xs text-ink-muted" title={hint}>{hint}</span> : null}
      </span>
    </Tag>
  );
}

function SectionTitle({ icon, title, hint }) {
  return (
    <div className="mb-3 flex items-start gap-2.5">
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary">
        <Icon name={icon} className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <h4 className="m-0 text-sm font-semibold text-ink-heading">{title}</h4>
        {hint ? <p className="m-0 mt-0.5 text-xs text-ink-muted">{hint}</p> : null}
      </div>
    </div>
  );
}

function RoleCard({ name, checked, onChange, icon, title, text }) {
  return (
    <label
      className={cx(
        'flex cursor-pointer items-start gap-3 rounded-rma border p-4 transition focus-within:ring-4 focus-within:ring-primary/15',
        checked ? 'border-primary bg-primary-soft' : 'border-border bg-surface hover:border-border-strong'
      )}
    >
      <Icon name={icon} className={cx('mt-0.5 h-5 w-5 shrink-0', checked ? 'text-primary' : 'text-ink-faint')} />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-ink-heading">{title}</span>
        <span className="mt-0.5 block text-xs text-ink-muted">{text}</span>
      </span>
      <input
        type="checkbox"
        name={name}
        checked={checked}
        onChange={onChange}
        className="m-0 mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[rgb(var(--rma-primary-rgb))]"
      />
    </label>
  );
}

function PersonnelFields({ people, form, onFieldChange }) {
  return (
    <div className="mt-4 overflow-hidden rounded-rma border border-border">
      <p className="m-0 border-b border-border bg-canvas px-4 py-2 text-xs font-semibold text-ink-muted">Personnel (optional)</p>
      <div className="divide-y divide-border">
        {people.map(({ label, nameField, contactField }) => (
          <div key={nameField} className="grid grid-cols-1 gap-2 px-4 py-3 sm:grid-cols-[150px_1fr_1fr] sm:items-center sm:gap-3">
            <span className="text-sm font-medium text-ink-heading">{label}</span>
            <Field className="min-w-0">
              <RuleInput
                rule="personName"
                name={nameField}
                value={form[nameField]}
                onChange={onFieldChange}
                placeholder="Full name"
                aria-label={`${label} name`}
                className={cx(inputBase, 'h-10 px-3')}
              />
            </Field>
            <Field className="min-w-0">
              <RuleInput
                rule="phone"
                name={contactField}
                value={form[contactField]}
                onChange={onFieldChange}
                aria-label={`${label} phone`}
                className={cx(inputBase, 'h-10 px-3')}
              />
            </Field>
          </div>
        ))}
      </div>
    </div>
  );
}

function Detail({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className="m-0 mt-0.5 break-words text-sm font-medium text-ink-heading">{children}</dd>
    </div>
  );
}

const viewHeading = 'm-0 mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted';

function PersonnelList({ title, people, member }) {
  return (
    <section>
      <h4 className={viewHeading}>{title}</h4>
      <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2">
        {people.map(({ label, nameField, contactField }) => {
          const name = member[nameField];
          const phone = member[contactField];
          return (
            <li key={nameField} className="flex min-w-0 items-center gap-3 rounded-rma border border-border p-3">
              <span
                className={cx(
                  'grid h-9 w-9 shrink-0 place-items-center rounded-full text-xs font-bold',
                  name ? 'bg-primary-soft text-primary' : 'bg-canvas text-ink-faint'
                )}
                aria-hidden="true"
              >
                {name ? initialsOf(name) : '–'}
              </span>
              <span className="min-w-0">
                <span className="block text-xs text-ink-muted">{label}</span>
                <span className={cx('block truncate text-sm', name ? 'font-semibold text-ink-heading' : 'italic text-ink-faint')} title={name || undefined}>
                  {name || 'Not recorded'}
                </span>
                {phone ? <span className="block truncate text-xs tabular-nums text-ink-muted">{phone}</span> : null}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function MemberViewModal({ member, canEdit, canDelete, onClose, onEdit, onDelete }) {
  if (!member) return null;
  const roles = memberRoles(member);
  const category = memberMiningCategory(member);
  const licenses = getMemberLicenseEntries(member);
  const location = formatLocationPath([member.province, member.district, member.sector, member.cell, member.village]);
  return (
    <Modal open onClose={onClose} labelledBy="member-view-title" size="max-w-2xl">
      <div className="relative bg-gradient-to-br from-primary to-primary-hover px-6 pb-5 pt-6 text-white">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-4 top-4 grid h-9 w-9 cursor-pointer place-items-center rounded-lg border-0 bg-white/10 text-white transition hover:bg-white/20"
        >
          <Icon name="close" className="h-5 w-5" />
        </button>
        <div className="flex items-center gap-4 pr-10">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/15 text-lg font-bold" aria-hidden="true">
            {initialsOf(member.companyName)}
          </span>
          <div className="min-w-0">
            <h3 id="member-view-title" className="m-0 break-words text-xl font-bold text-white">{member.companyName}</h3>
            <p className="m-0 text-sm text-white/80">TIN {member.tinNumber || '—'}</p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <StatusBadge status={member.status} />
          {roles.map((role) => (
            <span key={role} className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">{formatMemberRoles({ roles: [role] })}</span>
          ))}
          {category ? (
            <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
              {category === MINING_CATEGORY_NOT_SET ? 'Category not specified' : miningCategoryLabel(category)}
            </span>
          ) : null}
        </div>
      </div>

      <ModalBody>
        {licenses.length > 0 ? (
          <section>
            <h4 className={viewHeading}>{licenses.length === 1 ? 'License' : 'Licenses'}</h4>
            <div className={cx('grid grid-cols-1 gap-3', licenses.length > 1 && 'sm:grid-cols-2')}>
              {licenses.map((entry) => (
                <div key={entry.kind} className="min-w-0 rounded-rma border border-border p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-ink-muted">{entry.label}</span>
                    <LicenseBadge status={entry.status} />
                  </div>
                  <p className="m-0 mt-1 break-words text-base font-bold text-ink-heading">{entry.number || 'No number on file'}</p>
                  <p className={cx('m-0 mt-0.5 text-xs first-letter:uppercase', LICENSE_TONES[entry.status]?.text)}>{describeLicenseExpiry(entry)}</p>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        <section>
          <h4 className={viewHeading}>Contact & location</h4>
          <dl className="m-0 grid grid-cols-1 gap-x-6 gap-y-3 rounded-rma border border-border p-4 sm:grid-cols-2">
            <Detail label="Representative">{member.representativeName || '—'}</Detail>
            <Detail label="Phone">{member.phone || '—'}</Detail>
            <Detail label="Email">{member.email || '—'}</Detail>
            <Detail label="Location">{location || '—'}</Detail>
          </dl>
        </section>

        {roles.includes('MINING_COMPANY') ? <PersonnelList title="Mining company personnel" people={MINING_PERSONNEL} member={member} /> : null}
        {roles.includes('MINERAL_TRADER') ? <PersonnelList title="Mineral trader personnel" people={TRADER_PERSONNEL} member={member} /> : null}
      </ModalBody>

      <ModalFooter className="sm:justify-between">
        <button type="button" className={btn('secondary')} onClick={onClose}>Close</button>
        {canEdit || canDelete ? (
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            {canDelete ? (
              <button type="button" className={btn('dangerGhost')} onClick={onDelete}>
                <Icon name="trash" /> Delete
              </button>
            ) : null}
            {canEdit ? (
              <button type="button" className={btn('primary')} onClick={onEdit}>
                <Icon name="edit" /> Edit member
              </button>
            ) : null}
          </div>
        ) : null}
      </ModalFooter>
    </Modal>
  );
}

/* ---------- page ---------- */

export default function MembersPage({
  embedded = false,
  userRole = getCurrentRole(),
  canCreateMembers = canCreateMembersFor(userRole),
  canMutateMember = (member) => canMutateMemberFor(userRole, member),
  canDeleteMember = canMutateMember,
}) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [query, setQuery] = useState('');
  const [licenseFilter, setLicenseFilter] = useState(() => {
    const raw = String(searchParams.get('license') || '').trim().toUpperCase();
    return LICENSE_FILTERS.some((f) => f.value === raw) ? raw : '';
  });
  const [categoryFilter, setCategoryFilter] = useState(() => {
    const raw = String(searchParams.get('category') || '').trim().toUpperCase();
    return raw === MINING_CATEGORY_NOT_SET || MINING_CATEGORIES.some((c) => c.value === raw) ? raw : '';
  });
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState(null);
  const [viewMember, setViewMember] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [form, setForm] = useState(emptyForm);

  function showFeedback(message, title = REQUEST_FEEDBACK_TITLE) {
    if (!message) return;
    setFeedback({ message, title, variant: 'error' });
  }

  function clearFeedback() {
    setFeedback(null);
  }

  async function fetchMembers() {
    setLoading(true);
    clearFeedback();
    try {
      const data = await listMembers();
      setMembers(Array.isArray(data) ? data : []);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        clearStoredToken();
        navigate('/login', { replace: true });
        return;
      }
      showFeedback(normalizeError(e), 'Could not load members');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchMembers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const raw = String(searchParams.get('license') || '').trim().toUpperCase();
    if (LICENSE_FILTERS.some((f) => f.value === raw)) {
      setLicenseFilter(raw);
    }
  }, [searchParams]);

  function openCreateModal() {
    setEditingMember(null);
    setForm(emptyForm);
    setFormError('');
    clearFeedback();
    setIsModalOpen(true);
  }

  async function openEditModal(member) {
    setEditingMember(member);
    let province = member.province || '';
    if (!province && member.district) {
      try {
        const tree = await loadRwandaLocations();
        province = findProvinceForDistrict(tree, member.district);
      } catch {
        /* location tree unavailable; user can re-select province */
      }
    }
    setForm({
      companyName: member.companyName || '',
      tinNumber: member.tinNumber || '',
      miningLicenseNumber: member.miningLicenseNumber || '',
      miningLicenseExpiry: toDateInputValue(member.miningLicenseExpiry),
      miningCategory: member.miningCategory || '',
      traderLicenseNumber: member.traderLicenseNumber || '',
      traderLicenseExpiry: toDateInputValue(member.traderLicenseExpiry),
      province,
      district: member.district || '',
      sector: member.sector || '',
      cell: member.cell || '',
      village: member.village || '',
      representativeName: member.representativeName || '',
      mineManager: member.mineManager || '',
      mineManagerPhone: member.mineManagerPhone || '',
      mineEngineer: member.mineEngineer || '',
      mineEngineerPhone: member.mineEngineerPhone || '',
      environmentalist: member.environmentalist || '',
      environmentalistPhone: member.environmentalistPhone || '',
      geologist: member.geologist || '',
      geologistPhone: member.geologistPhone || '',
      operationsManager: member.operationsManager || '',
      operationsManagerContact: member.operationsManagerContact || '',
      chiefFinanceOfficer: member.chiefFinanceOfficer || '',
      chiefFinanceOfficerContact: member.chiefFinanceOfficerContact || '',
      phone: member.phone || '',
      email: member.email || '',
      roleMiningCompany: memberRoles(member).includes('MINING_COMPANY'),
      roleMineralTrader: memberRoles(member).includes('MINERAL_TRADER'),
      status: member.status || 'ACTIVE',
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
    const { name, value, type, checked } = e.target;
    setForm((prev) => {
      const next = {
        ...prev,
        [name]: type === 'checkbox' ? checked : value,
      };
      if (name === 'roleMiningCompany' && !checked) {
        Object.assign(next, blankFields(MINING_FIELD_KEYS), {
          miningLicenseNumber: '',
          miningLicenseExpiry: '',
          miningCategory: '',
        });
      }
      if (name === 'roleMineralTrader' && !checked) {
        Object.assign(next, blankFields(TRADER_FIELD_KEYS), {
          traderLicenseNumber: '',
          traderLicenseExpiry: '',
        });
      }
      return next;
    });
  }

  function onLocationChange(location) {
    setForm((prev) => ({
      ...prev,
      province: location.province || '',
      district: location.district || '',
      sector: location.sector || '',
      cell: location.cell || '',
      village: location.village || '',
    }));
  }

  async function onSubmit(e) {
    e.preventDefault();
    setFormError('');
    const payload = buildMemberPayload(form);
    if (!payload.roles.length) {
      setFormError('Select at least one role (mining company and/or mineral trader).');
      return;
    }
    if (!payload.district?.trim()) {
      setFormError('District is required. Select the full company location.');
      return;
    }
    if (!payload.province?.trim()) {
      setFormError('Province is required. Select the full company location.');
      return;
    }
    if (payload.roles.includes('MINING_COMPANY')) {
      if (!payload.miningCategory) {
        setFormError('Select the mining company category: cooperative or exploration.');
        return;
      }
      if (!payload.miningLicenseNumber?.trim()) {
        setFormError('Mining license number is required for mining companies.');
        return;
      }
      if (!payload.miningLicenseExpiry) {
        setFormError('Mining license expiry date is required for mining companies.');
        return;
      }
      if (!payload.sector?.trim() || !payload.cell?.trim() || !payload.village?.trim()) {
        setFormError('Mining companies require the full site location down to village level.');
        return;
      }
      const locationConflict = findMiningLocationConflict(members, form, editingMember?.id);
      if (locationConflict) {
        setFormError(`Another mining company (${locationConflict.companyName}) is already registered at this location.`);
        return;
      }
    }
    if (payload.roles.includes('MINERAL_TRADER')) {
      if (!payload.traderLicenseNumber?.trim()) {
        setFormError('Trader license number is required for mineral traders.');
        return;
      }
      if (!payload.traderLicenseExpiry) {
        setFormError('Trader license expiry date is required for mineral traders.');
        return;
      }
    }
    setSaving(true);
    try {
      if (editingMember?.id != null) {
        await updateMember(editingMember.id, payload);
      } else {
        await createMember(payload);
      }
      setIsModalOpen(false);
      await fetchMembers();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearStoredToken();
        navigate('/login', { replace: true });
        return;
      }
      setFormError(normalizeError(err));
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(member) {
    setDeleting(true);
    try {
      await deleteMember(member.id);
      setDeleteTarget(null);
      await fetchMembers();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        clearStoredToken();
        navigate('/login', { replace: true });
        return;
      }
      setDeleteTarget(null);
      showFeedback(normalizeError(e), 'Could not delete member');
    } finally {
      setDeleting(false);
    }
  }

  const filteredMembers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return members.filter((m) => {
      if (!memberMatchesLicenseFilter(m, licenseFilter)) return false;
      if (typeFilter !== 'ALL' && !memberRoles(m).includes(typeFilter)) return false;
      if (categoryFilter && memberMiningCategory(m) !== categoryFilter) return false;
      if (!q) return true;
      const licenseStatusLabels = getMemberLicenseEntries(m)
        .map((e) => formatLicenseExpiryStatus(e.status))
        .join(' ');
      return [
        m.companyName,
        m.tinNumber,
        m.miningLicenseNumber,
        m.traderLicenseNumber,
        m.miningLicenseExpiry,
        m.traderLicenseExpiry,
        licenseStatusLabels,
        memberMiningCategory(m) ? miningCategoryLabel(m.miningCategory) : null,
        m.district,
        m.representativeName,
        m.email,
        m.phone,
        m.status,
      ]
        .concat([
          ...memberRoles(m),
          m.mineManager,
          m.mineManagerPhone,
          m.mineEngineer,
          m.mineEngineerPhone,
          m.environmentalist,
          m.environmentalistPhone,
          m.geologist,
          m.geologistPhone,
          m.operationsManager,
          m.operationsManagerContact,
          m.chiefFinanceOfficer,
          m.chiefFinanceOfficerContact,
        ])
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [members, query, typeFilter, licenseFilter, categoryFilter]);

  const categoryCounts = useMemo(() => countMiningCategories(members), [members]);

  const licenseAttention = useMemo(() => {
    let expired = 0;
    let soon = 0;
    let missing = 0;
    members.forEach((m) => {
      getMemberLicenseEntries(m).forEach((entry) => {
        if (entry.status === 'EXPIRED') expired += 1;
        else if (entry.status === 'EXPIRING_SOON') soon += 1;
        else if (entry.status === 'MISSING') missing += 1;
      });
    });
    return { expired, soon, missing, total: expired + soon + missing };
  }, [members]);

  const typeCounts = useMemo(() => {
    const counts = { ALL: members.length, MINING_COMPANY: 0, MINERAL_TRADER: 0, active: 0 };
    members.forEach((m) => {
      memberRoles(m).forEach((role) => {
        if (counts[role] != null) counts[role] += 1;
      });
      if (String(m.status || '').toUpperCase() === 'ACTIVE') counts.active += 1;
    });
    return counts;
  }, [members]);

  const hasFilters = query.trim() !== '' || typeFilter !== 'ALL' || licenseFilter !== '' || categoryFilter !== '';
  const missingCategory = categoryCounts[MINING_CATEGORY_NOT_SET];
  const thClass = 'whitespace-nowrap px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide text-ink-muted';

  function clearFilters() {
    setQuery('');
    setTypeFilter('ALL');
    setLicenseFilter('');
    setCategoryFilter('');
  }

  function renderActions(member) {
    return (
      <div className="flex items-center justify-end gap-0.5">
        <IconButton icon="eye" label={`View ${member.companyName}`} onClick={() => setViewMember(member)} />
        {canMutateMember(member) ? (
          <IconButton icon="edit" label={`Edit ${member.companyName}`} onClick={() => openEditModal(member)} />
        ) : null}
        {canDeleteMember(member) ? (
          <IconButton icon="trash" tone="danger" label={`Delete ${member.companyName}`} onClick={() => setDeleteTarget(member)} />
        ) : null}
      </div>
    );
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
          <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <h2 className="m-0 text-2xl font-bold tracking-tight text-ink-heading">Members</h2>
              <p className="m-0 mt-1 max-w-2xl text-sm text-ink-muted">
                Mining companies and mineral traders, with their licenses, locations and contacts.
              </p>
            </div>
            {canCreateMembers ? (
              <button type="button" className={btn('primary', 'md', 'shrink-0')} onClick={openCreateModal}>
                <Icon name="plus" /> Add member
              </button>
            ) : null}
          </header>

          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Member statistics">
            <StatTile
              icon="users"
              label="Members"
              value={loading ? '…' : typeCounts.ALL.toLocaleString()}
              hint={loading ? '' : `${typeCounts.active.toLocaleString()} active`}
            />
            <StatTile
              icon="tool"
              label="Mining companies"
              value={loading ? '…' : typeCounts.MINING_COMPANY.toLocaleString()}
              hint={loading ? '' : MINING_CATEGORIES.map((c) => `${categoryCounts[c.value]} ${c.label.toLowerCase()}`).join(' · ')}
            />
            <StatTile icon="truck" label="Mineral traders" value={loading ? '…' : typeCounts.MINERAL_TRADER.toLocaleString()} />
            <StatTile
              icon="alert"
              tone={licenseAttention.expired ? 'danger' : licenseAttention.total ? 'warning' : 'default'}
              label="License follow-up"
              value={loading ? '…' : licenseAttention.total.toLocaleString()}
              hint={
                loading
                  ? ''
                  : [
                    licenseAttention.expired ? `${licenseAttention.expired} expired` : null,
                    licenseAttention.soon ? `${licenseAttention.soon} expiring soon` : null,
                    licenseAttention.missing ? `${licenseAttention.missing} missing expiry` : null,
                  ].filter(Boolean).join(' · ') || 'Nothing to follow up'
              }
              onClick={() => setLicenseFilter((prev) => (prev === 'ATTENTION' ? '' : 'ATTENTION'))}
              active={licenseFilter === 'ATTENTION'}
            />
          </section>

          {!loading && missingCategory > 0 ? (
            <section className="flex flex-col gap-3 rounded-rma border border-warning-border bg-warning-bg px-4 py-3 sm:flex-row sm:items-center" aria-live="polite">
              <p className="m-0 flex flex-1 items-start gap-2.5 text-sm text-ink-heading">
                <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                <span>
                  {missingCategory === 1
                    ? '1 mining company has no category yet. Edit it to choose cooperative or exploration.'
                    : `${missingCategory} mining companies have no category yet. Edit them to choose cooperative or exploration.`}
                </span>
              </p>
              {categoryFilter !== MINING_CATEGORY_NOT_SET ? (
                <button type="button" className={btn('secondary', 'sm', 'shrink-0')} onClick={() => setCategoryFilter(MINING_CATEGORY_NOT_SET)}>
                  Show them
                </button>
              ) : null}
            </section>
          ) : null}

          <section className="overflow-hidden rounded-rma-lg border border-border bg-surface shadow-rma">
            <div className="flex flex-col gap-3 border-b border-border p-4">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5" role="group" aria-label="Filter by member type">
                  {TYPE_FILTERS.map((f) => {
                    const active = typeFilter === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setTypeFilter(f.id)}
                        aria-pressed={active}
                        className={cx(
                          'inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold transition',
                          active ? 'border-primary bg-primary text-white' : 'border-border bg-surface text-ink-muted hover:border-border-strong hover:text-ink-heading'
                        )}
                      >
                        {f.label}
                        <span className={cx('rounded-full px-1.5 text-[10px] tabular-nums', active ? 'bg-white/20' : 'bg-canvas')}>
                          {loading ? '·' : typeCounts[f.id]}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <select
                    value={licenseFilter}
                    onChange={(e) => setLicenseFilter(e.target.value)}
                    aria-label="License status"
                    className={cx(inputBase, 'h-10 cursor-pointer px-3 sm:w-44')}
                  >
                    {LICENSE_FILTERS.map((opt) => (
                      <option key={opt.value || 'all'} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                  <select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    aria-label="Mining category"
                    className={cx(inputBase, 'h-10 cursor-pointer px-3 sm:w-52')}
                  >
                    <option value="">All categories</option>
                    {MINING_CATEGORIES.map((cat) => (
                      <option key={cat.value} value={cat.value}>{cat.label}</option>
                    ))}
                    <option value={MINING_CATEGORY_NOT_SET}>Category not specified</option>
                  </select>
                </div>
              </div>
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-ink-faint">
                  <Icon name="search" />
                </span>
                <input
                  type="search"
                  placeholder="Search by company, TIN, license, district, personnel, email…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="Search members"
                  className={cx(inputBase, 'h-10 pl-10 pr-3.5')}
                />
              </div>
              {hasFilters && !loading ? (
                <p className="m-0 flex items-center gap-2 text-xs text-ink-muted">
                  Showing {filteredMembers.length.toLocaleString()} of {members.length.toLocaleString()}
                  <button type="button" onClick={clearFilters} className="cursor-pointer border-0 bg-transparent p-0 text-xs font-semibold text-primary hover:underline">
                    Clear filters
                  </button>
                </p>
              ) : null}
            </div>

            {loading ? (
              <SkeletonRows rows={6} />
            ) : filteredMembers.length === 0 ? (
              <EmptyState
                icon={hasFilters ? 'search' : 'users'}
                title={hasFilters ? 'No members match your filters' : 'No members yet'}
                text={hasFilters ? 'Try a different search or filter.' : 'Registered mining companies and mineral traders will appear here.'}
                action={
                  hasFilters ? (
                    <button type="button" className={btn('secondary')} onClick={clearFilters}>Clear filters</button>
                  ) : canCreateMembers ? (
                    <button type="button" className={btn('primary')} onClick={openCreateModal}>
                      <Icon name="plus" /> Add member
                    </button>
                  ) : null
                }
              />
            ) : (
              <>
                {/* Fixed layout so long names truncate; below 1240px the sidebar leaves too little room for it. */}
                <div className="hidden min-[1240px]:block">
                  <table className="w-full table-fixed border-collapse text-sm">
                    <colgroup>
                      <col />
                      <col className="w-[145px]" />
                      <col className="w-[13%]" />
                      <col className="w-[15%]" />
                      <col className="w-[130px]" />
                      <col className="w-[106px]" />
                      <col className="w-[128px]" />
                    </colgroup>
                    <thead>
                      <tr className="border-b border-border bg-canvas">
                        <th className={cx(thClass, 'pl-5')}>Company</th>
                        <th className={thClass}>Type</th>
                        <th className={thClass}>Location</th>
                        <th className={thClass}>Representative</th>
                        <th className={thClass}>License</th>
                        <th className={thClass}>Status</th>
                        <th className={thClass}><span className="sr-only">Actions</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredMembers.map((member) => (
                        <tr
                          key={member.id}
                          onClick={() => setViewMember(member)}
                          className="cursor-pointer border-b border-border transition-colors last:border-b-0 hover:bg-[#fbfaf8]"
                        >
                          <td className="py-3 pl-5 pr-3 align-middle">
                            <div className="flex min-w-0 items-center gap-3">
                              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary-soft text-xs font-bold text-primary" aria-hidden="true">
                                {initialsOf(member.companyName)}
                              </span>
                              <div className="min-w-0">
                                <p className="m-0 truncate font-semibold text-ink-heading" title={member.companyName}>{member.companyName}</p>
                                <p className="m-0 truncate text-xs tabular-nums text-ink-muted">TIN {member.tinNumber || '—'}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3 align-middle"><MemberType member={member} /></td>
                          <td
                            className="px-3 py-3 align-middle"
                            title={formatLocationPath([member.province, member.district, member.sector, member.cell, member.village]) || undefined}
                          >
                            <p className="m-0 truncate text-ink-heading">{member.district || '—'}</p>
                            {member.sector ? <p className="m-0 mt-0.5 truncate text-xs text-ink-muted">{member.sector}</p> : null}
                          </td>
                          <td className="px-3 py-3 align-middle">
                            <p className="m-0 truncate text-ink-heading" title={member.representativeName || undefined}>{member.representativeName || '—'}</p>
                            {member.phone ? <p className="m-0 mt-0.5 truncate text-xs tabular-nums text-ink-muted">{member.phone}</p> : null}
                          </td>
                          <td className="px-3 py-3 align-middle"><LicenseCell member={member} /></td>
                          <td className="px-3 py-3 align-middle"><StatusBadge status={member.status} /></td>
                          <td className="cursor-default py-3 pl-2 pr-4 align-middle" onClick={(e) => e.stopPropagation()}>{renderActions(member)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Cards on smaller screens */}
                <ul className="m-0 list-none divide-y divide-border p-0 min-[1240px]:hidden">
                  {filteredMembers.map((member) => (
                    <li key={member.id} className="p-4">
                      <div className="flex items-start gap-3">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary-soft text-xs font-bold text-primary" aria-hidden="true">
                          {initialsOf(member.companyName)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="m-0 truncate font-semibold text-ink-heading">{member.companyName}</p>
                          <p className="m-0 truncate text-xs text-ink-muted">
                            TIN {member.tinNumber || '—'}{member.district ? ` · ${member.district}` : ''}
                          </p>
                        </div>
                        <StatusBadge status={member.status} />
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-3 rounded-rma bg-canvas px-3 py-2.5 text-sm">
                        <MemberType member={member} />
                        <LicenseCell member={member} />
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate text-xs text-ink-muted">
                          {[member.representativeName, member.phone].filter(Boolean).join(' · ')}
                        </span>
                        {renderActions(member)}
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </div>
      </main>

      {/* ======================= Add / edit member ======================= */}
      <Modal open={isModalOpen} onClose={closeModal} labelledBy="member-form-title" size="max-w-3xl">
        <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
          <ModalHeader
            id="member-form-title"
            icon={editingMember ? 'edit' : 'plus'}
            title={editingMember ? 'Update member' : 'Add member'}
            subtitle={editingMember ? editingMember.companyName : 'Provide company, role, license, personnel and contact details.'}
            onClose={closeModal}
          />
          <ModalBody>
            <section>
              <SectionTitle icon="users" title="Member type" hint="Select one or both. This decides which license details are needed." />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <RoleCard
                  name="roleMiningCompany"
                  checked={form.roleMiningCompany}
                  onChange={onFieldChange}
                  icon="tool"
                  title="Mining company"
                  text="Includes mine manager, engineer, environmentalist and geologist."
                />
                <RoleCard
                  name="roleMineralTrader"
                  checked={form.roleMineralTrader}
                  onChange={onFieldChange}
                  icon="truck"
                  title="Mineral trader"
                  text="Includes operations manager and finance officer details."
                />
              </div>
            </section>

            <section>
              <SectionTitle icon="file" title="Company details" />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Company name" required>
                  <input name="companyName" value={form.companyName} onChange={onFieldChange} required maxLength={200} className={inputMd} />
                </Field>
                <Field label="TIN number" required>
                  <RuleInput rule="tin" name="tinNumber" value={form.tinNumber} onChange={onFieldChange} required />
                </Field>
                <Field label="Representative name" required>
                  <RuleInput rule="personName" name="representativeName" value={form.representativeName} onChange={onFieldChange} required />
                </Field>
                <Field label="Phone" required>
                  <RuleInput rule="phone" name="phone" value={form.phone} onChange={onFieldChange} required />
                </Field>
                <Field label="Email" required className="sm:col-span-2">
                  <RuleInput rule="email" name="email" value={form.email} onChange={onFieldChange} required />
                </Field>
              </div>
            </section>

            <section>
              <SectionTitle
                icon="pin"
                title="Company location"
                hint={
                  form.roleMiningCompany
                    ? 'Mining companies need a full address down to the village, and no two can share the same one.'
                    : 'Province and district are required.'
                }
              />
              <Field className={cx('rounded-rma border border-border bg-canvas p-4', CASCADE_STYLES)}>
                <LocationCascade
                  required
                  requireFullLocation={form.roleMiningCompany}
                  disabled={saving}
                  value={{
                    province: form.province,
                    district: form.district,
                    sector: form.sector,
                    cell: form.cell,
                    village: form.village,
                  }}
                  onChange={onLocationChange}
                />
              </Field>
            </section>

            {form.roleMiningCompany ? (
              <section>
                <SectionTitle icon="tool" title="Mining license & personnel" />
                <p className="m-0 mb-1.5 text-sm font-medium text-ink-heading">Category <span className="text-danger">*</span></p>
                <div role="radiogroup" aria-label="Mining category" className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {MINING_CATEGORIES.map((cat) => {
                    const selected = form.miningCategory === cat.value;
                    return (
                      <label
                        key={cat.value}
                        className={cx(
                          'flex cursor-pointer items-center gap-3 rounded-rma border px-4 py-3 transition focus-within:ring-4 focus-within:ring-primary/15',
                          selected ? 'border-primary bg-primary-soft' : 'border-border bg-surface hover:border-border-strong'
                        )}
                      >
                        <input
                          type="radio"
                          name="miningCategory"
                          value={cat.value}
                          checked={selected}
                          onChange={onFieldChange}
                          required
                          className="m-0 h-4 w-4 shrink-0 cursor-pointer accent-[rgb(var(--rma-primary-rgb))]"
                        />
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-ink-heading">{cat.label}</span>
                          <span className="block text-xs text-ink-muted">{cat.description}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_200px]">
                  <Field label="Mining license number" required>
                    <input
                      name="miningLicenseNumber"
                      value={form.miningLicenseNumber}
                      onChange={onFieldChange}
                      required
                      maxLength={64}
                      placeholder="Unique mining company license"
                      className={inputMd}
                    />
                  </Field>
                  <Field label="License expiry" required>
                    <input type="date" name="miningLicenseExpiry" value={form.miningLicenseExpiry} onChange={onFieldChange} required className={inputMd} />
                  </Field>
                </div>
                <PersonnelFields people={MINING_PERSONNEL} form={form} onFieldChange={onFieldChange} />
              </section>
            ) : null}

            {form.roleMineralTrader ? (
              <section>
                <SectionTitle icon="truck" title="Trader license & personnel" />
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_200px]">
                  <Field label="Trader license number" required>
                    <input
                      name="traderLicenseNumber"
                      value={form.traderLicenseNumber}
                      onChange={onFieldChange}
                      required
                      maxLength={64}
                      placeholder="Unique mineral trader license"
                      className={inputMd}
                    />
                  </Field>
                  <Field label="License expiry" required>
                    <input type="date" name="traderLicenseExpiry" value={form.traderLicenseExpiry} onChange={onFieldChange} required className={inputMd} />
                  </Field>
                </div>
                <PersonnelFields people={TRADER_PERSONNEL} form={form} onFieldChange={onFieldChange} />
              </section>
            ) : null}

            <section>
              <SectionTitle icon="check" title="Member status" />
              <div role="radiogroup" aria-label="Member status" className="grid grid-cols-3 gap-1 rounded-[10px] bg-canvas p-1">
                {MEMBER_STATUSES.map((s) => {
                  const selected = form.status === s.value;
                  return (
                    <button
                      key={s.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setForm((prev) => ({ ...prev, status: s.value }))}
                      className={cx(
                        'h-9 cursor-pointer rounded-lg border-0 text-sm font-semibold transition focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/20',
                        selected ? 'bg-surface text-ink-heading shadow-sm' : 'bg-transparent text-ink-muted hover:text-ink-heading'
                      )}
                    >
                      {s.label}
                    </button>
                  );
                })}
              </div>
            </section>
          </ModalBody>
          {/* Outside the scrolling body so it is always visible next to the Save button. */}
          {formError ? (
            <div className="border-t border-border px-6 py-3">
              <Alert onDismiss={() => setFormError('')}>{formError}</Alert>
            </div>
          ) : null}
          <ModalFooter>
            <button type="button" className={btn('secondary')} onClick={closeModal} disabled={saving}>Cancel</button>
            <button type="submit" className={btn('primary')} disabled={saving}>
              {saving ? <Spinner /> : <Icon name="tick" />}
              {saving ? 'Saving…' : editingMember ? 'Save changes' : 'Create member'}
            </button>
          </ModalFooter>
        </form>
      </Modal>

      <MemberViewModal
        member={viewMember}
        canEdit={viewMember ? canMutateMember(viewMember) : false}
        canDelete={viewMember ? canDeleteMember(viewMember) : false}
        onClose={() => setViewMember(null)}
        onEdit={() => {
          openEditModal(viewMember);
          setViewMember(null);
        }}
        onDelete={() => {
          setDeleteTarget(viewMember);
          setViewMember(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        busy={deleting}
        title="Delete member?"
        message={
          deleteTarget ? (
            <>
              <span className="font-semibold text-ink-heading">{deleteTarget.companyName}</span> will be permanently removed. This cannot be undone.
            </>
          ) : ''
        }
        confirmLabel="Yes, delete"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => onDelete(deleteTarget)}
      />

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
