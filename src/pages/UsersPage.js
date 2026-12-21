import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { clearStoredToken } from '../auth/authStorage';
import {
  ApiError,
  approveUser,
  createUser,
  deleteUser,
  findAllUsers,
  findPendingApprovalUsers,
  rejectUser,
  updateUser,
} from '../services/userService';
import { ES_LABEL } from '../utils/roleLabels';
import { STAFF_FUNCTIONS, staffFunctionFromApi, staffFunctionLabel, staffFunctionToApi } from '../utils/staffFunctions';
import LocationCascade from '../components/LocationCascade';
import { formatLocationPath } from '../services/locationService';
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
} from '../components/ui/tw';
// LocationCascade renders .member-form-field / .member-form-label (defined here).
import './membersPage.css';

/* Styled with Tailwind — shared pieces live in components/ui/tw.js. */

const USER_ROLES = ['ADMIN', 'FINANCE', 'EXSEC', 'CHAIRMAN', 'STAFF', 'MTRADER', 'MCOMPANY', 'OPMGR'];

const USER_STATUSES = ['ACTIVE', 'PENDING_APPROVAL', 'INACTIVE', 'REJECTED'];

const STATUS_LABELS = {
  ACTIVE: 'Active',
  PENDING_APPROVAL: 'Pending approval',
  INACTIVE: 'Inactive',
  REJECTED: 'Rejected',
};

const STATUS_TONES = {
  ACTIVE: 'success',
  PENDING_APPROVAL: 'warning',
  INACTIVE: 'neutral',
  REJECTED: 'danger',
};

const ROLE_LABELS = {
  ADMIN: 'Administrator',
  FINANCE: 'Finance',
  EXSEC: ES_LABEL,
  CHAIRMAN: 'Chairman',
  STAFF: 'Staff',
  MTRADER: 'Mineral trader',
  MCOMPANY: 'Mining company',
  OPMGR: 'Operation Manager',
};

const ROLE_META = {
  ADMIN: { icon: 'shield', hint: 'Full system access', avatar: 'bg-[#e8eef9] text-[#3056a0]' },
  FINANCE: { icon: 'wallet', hint: 'Invoices & expenses', avatar: 'bg-success-bg text-success' },
  EXSEC: { icon: 'file', hint: 'Approvals & oversight', avatar: 'bg-[#f1ebf9] text-[#6b3fa0]' },
  CHAIRMAN: { icon: 'check', hint: 'Board oversight', avatar: 'bg-[#f1ebf9] text-[#6b3fa0]' },
  STAFF: { icon: 'tool', hint: 'RMA field staff', avatar: 'bg-primary-soft text-primary' },
  MTRADER: { icon: 'truck', hint: 'Trader portal', avatar: 'bg-warning-bg text-warning' },
  MCOMPANY: { icon: 'bank', hint: 'Company portal', avatar: 'bg-warning-bg text-warning' },
  OPMGR: { icon: 'chart', hint: 'Operations', avatar: 'bg-[#e8eef9] text-[#3056a0]' },
};

const STATUS_FILTERS = [
  { id: 'ALL', label: 'All' },
  { id: 'ACTIVE', label: 'Active' },
  { id: 'PENDING_APPROVAL', label: 'Pending' },
  { id: 'INACTIVE', label: 'Inactive' },
  { id: 'REJECTED', label: 'Rejected' },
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

function normalizeRole(role) {
  const value = String(role || '').trim().toUpperCase();
  return USER_ROLES.includes(value) ? value : USER_ROLES[0];
}

function isStaffRole(role) {
  return normalizeRole(role) === 'STAFF';
}

const emptyForm = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  role: 'ADMIN',
  staffFunction: '',
  assignedProvince: '',
  assignedDistrict: '',
  password: '',
  status: 'ACTIVE',
};

function formatInstant(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? String(iso)
    : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function formatJoined(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function userDisplayName(user) {
  const first = user?.firstName?.trim() || '';
  const last = user?.lastName?.trim() || '';
  const name = `${first} ${last}`.trim();
  return name || user?.email || `User #${user?.id}`;
}

function userInitials(user) {
  const name = userDisplayName(user);
  return name
    .split(/\s+/)
    .map((n) => n[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase() || '?';
}

function roleLabel(role) {
  return ROLE_LABELS[normalizeRole(role)] || role || '—';
}

function normalizeError(error) {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return 'Your session expired. Please sign in again.';
    }
    if (error.status === 403) {
      return 'You do not have permission to manage users. Sign in with an ADMIN account.';
    }
    if (typeof error.body === 'string' && error.body) {
      return error.body;
    }
    if (error.body && typeof error.body === 'object') {
      const body = error.body;
      if (typeof body.error === 'string' && body.error) return body.error;
      if (typeof body.message === 'string' && body.message) return body.message;
    }
    return error.message || 'Request failed';
  }
  return 'Unexpected error. Please try again.';
}

function buildUserPayload(form) {
  const staffUser = isStaffRole(form.role);
  const payload = {
    firstName: form.firstName.trim(),
    lastName: form.lastName.trim(),
    email: form.email.trim(),
    phone: form.phone.trim() || null,
    role: normalizeRole(form.role),
    status: form.status,
  };

  if (staffUser) {
    payload.staffFunction = staffFunctionToApi(form.staffFunction) || null;
    payload.assignedProvince = form.assignedProvince.trim() || null;
    payload.assignedDistrict = form.assignedDistrict.trim() || null;
  }

  return payload;
}

/* ---------- small pieces ---------- */

function Avatar({ user, size = 'md' }) {
  const meta = ROLE_META[normalizeRole(user?.role)] || ROLE_META.STAFF;
  const sizes = {
    md: 'h-9 w-9 text-xs',
    lg: 'h-16 w-16 text-xl',
  };
  return (
    <span className={cx('grid shrink-0 place-items-center rounded-full font-bold uppercase', sizes[size], meta.avatar)} aria-hidden="true">
      {userInitials(user)}
    </span>
  );
}

function StatusBadge({ status }) {
  const key = String(status || '').toUpperCase();
  return <Badge tone={STATUS_TONES[key] || 'neutral'} dot>{STATUS_LABELS[key] || status || '—'}</Badge>;
}

function RoleLabel({ role, staffFunction }) {
  const key = normalizeRole(role);
  const meta = ROLE_META[key];
  const fn = key === 'STAFF' ? staffFunctionLabel(staffFunction) : '';
  return (
    <div className="min-w-0">
      <p className="m-0 flex items-center gap-1.5 truncate font-medium text-ink-heading">
        <Icon name={meta?.icon || 'users'} className="h-3.5 w-3.5 shrink-0 text-ink-faint" />
        <span className="truncate">{roleLabel(role)}</span>
      </p>
      {fn ? <p className="m-0 mt-0.5 truncate pl-5 text-xs text-ink-muted">{fn}</p> : null}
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

function Detail({ label, children, mono = false }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className={cx('m-0 mt-0.5 break-words text-sm font-medium text-ink-heading', mono && 'font-mono text-[13px]')}>{children}</dd>
    </div>
  );
}

/* ---------- page ---------- */

export default function UsersPage({ embedded = false }) {
  const navigate = useNavigate();
  const [users, setUsers] = useState([]);
  const [pendingUsers, setPendingUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [viewUser, setViewUser] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [showPassword, setShowPassword] = useState(false);

  const handleAuthError = useCallback(
    (e) => {
      if (e instanceof ApiError && e.status === 401) {
        clearStoredToken();
        navigate('/login', { replace: true });
        return true;
      }
      return false;
    },
    [navigate]
  );

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [allData, pendingData] = await Promise.all([
        findAllUsers(),
        findPendingApprovalUsers().catch(() => []),
      ]);
      setUsers(Array.isArray(allData) ? allData : []);
      setPendingUsers(Array.isArray(pendingData) ? pendingData : []);
    } catch (e) {
      if (handleAuthError(e)) return;
      setError(normalizeError(e));
      setUsers([]);
      setPendingUsers([]);
    } finally {
      setLoading(false);
    }
  }, [handleAuthError]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  function openCreateModal() {
    setEditingUser(null);
    setForm(emptyForm);
    setFormError('');
    setShowPassword(false);
    setIsModalOpen(true);
  }

  function openEditModal(user) {
    setEditingUser(user);
    setForm({
      firstName: user.firstName || '',
      lastName: user.lastName || '',
      email: user.email || '',
      phone: user.phone || '',
      role: normalizeRole(user.role),
      staffFunction: isStaffRole(user.role) ? staffFunctionFromApi(user.staffFunction) : '',
      assignedProvince: isStaffRole(user.role) ? user.assignedProvince || '' : '',
      assignedDistrict: isStaffRole(user.role) ? user.assignedDistrict || '' : '',
      password: '',
      status: user.status || 'ACTIVE',
    });
    setFormError('');
    setShowPassword(false);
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
      if (name === 'role') {
        next.role = normalizeRole(value);
        if (!isStaffRole(next.role)) {
          next.staffFunction = '';
          next.assignedProvince = '';
          next.assignedDistrict = '';
        }
      }
      return next;
    });
  }

  function setField(name, value) {
    onFieldChange({ target: { name, value } });
  }

  function onLocationChange(location) {
    setForm((prev) => ({
      ...prev,
      assignedProvince: location.province || '',
      assignedDistrict: location.district || '',
    }));
  }

  async function onSubmit(e) {
    e.preventDefault();
    setFormError('');

    const staffUser = isStaffRole(form.role);
    const payload = buildUserPayload(form);

    if (staffUser) {
      if (!payload.staffFunction) {
        setFormError('Staff function is required for RMA staff users.');
        return;
      }
      if (!payload.assignedProvince || !payload.assignedDistrict) {
        setFormError('Assigned province and district are required for RMA staff users.');
        return;
      }
    }

    if (!payload.firstName || !payload.lastName) {
      setFormError('First and last name are required.');
      return;
    }
    if (!payload.email) {
      setFormError('Email is required.');
      return;
    }

    const password = form.password.trim();
    if (!editingUser && !password) {
      setFormError('Password is required for new users.');
      return;
    }
    if (password && password.length < 8) {
      setFormError('Password must be at least 8 characters.');
      return;
    }

    setSaving(true);
    try {
      if (editingUser?.id != null) {
        const updatePayload = { ...payload };
        if (password) updatePayload.password = form.password;
        await updateUser(String(editingUser.id), updatePayload);
      } else {
        await createUser({ ...payload, password: form.password });
      }
      setIsModalOpen(false);
      await fetchUsers();
    } catch (err) {
      if (handleAuthError(err)) return;
      setFormError(normalizeError(err));
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(user) {
    setDeleting(true);
    try {
      await deleteUser(String(user.id));
      setDeleteTarget(null);
      await fetchUsers();
    } catch (e) {
      if (handleAuthError(e)) return;
      setDeleteTarget(null);
      setError(normalizeError(e));
    } finally {
      setDeleting(false);
    }
  }

  async function onApprove(user) {
    setError('');
    setBusyId(user.id);
    try {
      await approveUser(String(user.id), { role: user.role || 'STAFF' });
      await fetchUsers();
    } catch (e) {
      if (handleAuthError(e)) return;
      setError(normalizeError(e));
    } finally {
      setBusyId(null);
    }
  }

  async function onReject(user) {
    setError('');
    setBusyId(user.id);
    try {
      await rejectUser(String(user.id));
      setRejectTarget(null);
      await fetchUsers();
    } catch (e) {
      if (handleAuthError(e)) return;
      setRejectTarget(null);
      setError(normalizeError(e));
    } finally {
      setBusyId(null);
    }
  }

  const stats = useMemo(() => {
    const byStatus = { ACTIVE: 0, PENDING_APPROVAL: 0, INACTIVE: 0, REJECTED: 0 };
    const byRole = {};
    users.forEach((u) => {
      const s = String(u.status || '').toUpperCase();
      if (byStatus[s] != null) byStatus[s] += 1;
      const r = normalizeRole(u.role);
      byRole[r] = (byRole[r] || 0) + 1;
    });
    const portal = (byRole.MTRADER || 0) + (byRole.MCOMPANY || 0);
    return { total: users.length, byStatus, byRole, staff: byRole.STAFF || 0, portal };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((u) => {
      if (statusFilter !== 'ALL' && String(u.status || '').toUpperCase() !== statusFilter) return false;
      if (roleFilter !== 'ALL' && normalizeRole(u.role) !== roleFilter) return false;
      if (!q) return true;
      return [
        u.firstName,
        u.lastName,
        u.email,
        u.phone,
        u.role,
        u.staffFunction,
        staffFunctionLabel(u.staffFunction),
        u.assignedProvince,
        u.assignedDistrict,
        u.status,
        STATUS_LABELS[u.status],
        ROLE_LABELS[u.role],
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [users, query, statusFilter, roleFilter]);

  const hasStaffUsers = stats.staff > 0;
  const hasFilters = query.trim() !== '' || statusFilter !== 'ALL' || roleFilter !== 'ALL';
  const thClass = 'whitespace-nowrap px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide text-ink-muted';
  const pendingPassword = form.password.trim();
  const passwordOk = pendingPassword.length >= 8;

  function clearFilters() {
    setQuery('');
    setStatusFilter('ALL');
    setRoleFilter('ALL');
  }

  function renderRowActions(user) {
    const pending = String(user.status || '').toUpperCase() === 'PENDING_APPROVAL';
    const busy = busyId === user.id;
    return (
      // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
      <div className="flex flex-wrap items-center justify-end gap-0.5" onClick={(e) => e.stopPropagation()}>
        {pending ? (
          <>
            <IconButton icon="tick" label={`Approve ${userDisplayName(user)}`} onClick={() => onApprove(user)} disabled={busy} />
            <IconButton icon="close" tone="danger" label={`Reject ${userDisplayName(user)}`} onClick={() => setRejectTarget(user)} disabled={busy} />
          </>
        ) : null}
        <IconButton icon="eye" label={`View ${userDisplayName(user)}`} onClick={() => setViewUser(user)} />
        <IconButton icon="edit" label={`Edit ${userDisplayName(user)}`} onClick={() => openEditModal(user)} />
        <IconButton icon="trash" tone="danger" label={`Delete ${userDisplayName(user)}`} onClick={() => setDeleteTarget(user)} />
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
          {/* Header */}
          <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <h2 className="m-0 text-2xl font-bold tracking-tight text-ink-heading">Users & access</h2>
              <p className="m-0 mt-1 max-w-2xl text-sm text-ink-muted">
                Manage who can sign in to the RMA portal, what role they have, and where field staff operate.
              </p>
            </div>
            <button type="button" className={btn('primary', 'md', 'shrink-0')} onClick={openCreateModal}>
              <Icon name="userPlus" /> Add user
            </button>
          </header>

          {error ? <Alert onDismiss={() => setError('')}>{error}</Alert> : null}

          {/* Stats */}
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="User statistics">
            <StatTile
              icon="users"
              label="Total users"
              value={loading ? '…' : stats.total.toLocaleString()}
              hint={loading ? '' : `${Object.keys(stats.byRole).length} role${Object.keys(stats.byRole).length === 1 ? '' : 's'}`}
            />
            <StatTile
              icon="check"
              tone="success"
              label="Active"
              value={loading ? '…' : stats.byStatus.ACTIVE.toLocaleString()}
              hint={loading ? '' : `${stats.byStatus.INACTIVE.toLocaleString()} inactive`}
              onClick={() => setStatusFilter((p) => (p === 'ACTIVE' ? 'ALL' : 'ACTIVE'))}
              active={statusFilter === 'ACTIVE'}
            />
            <StatTile
              icon="clock"
              tone={pendingUsers.length ? 'warning' : 'default'}
              label="Awaiting approval"
              value={loading ? '…' : pendingUsers.length.toLocaleString()}
              hint={pendingUsers.length ? 'Review below' : 'All caught up'}
            />
            <StatTile
              icon="tool"
              label="Field staff"
              value={loading ? '…' : stats.staff.toLocaleString()}
              hint={loading ? '' : `${stats.portal.toLocaleString()} portal account${stats.portal === 1 ? '' : 's'}`}
              onClick={() => setRoleFilter((p) => (p === 'STAFF' ? 'ALL' : 'STAFF'))}
              active={roleFilter === 'STAFF'}
            />
          </section>

          {/* Pending approvals */}
          {!loading && pendingUsers.length > 0 ? (
            <section className="overflow-hidden rounded-rma-lg border border-warning-border bg-surface shadow-rma">
              <div className="flex items-center gap-3 border-b border-warning-border bg-warning-bg px-5 py-3.5">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-surface text-warning">
                  <Icon name="clock" />
                </span>
                <div className="min-w-0">
                  <h3 className="m-0 text-sm font-bold text-ink-heading">
                    {pendingUsers.length} sign-up{pendingUsers.length === 1 ? '' : 's'} awaiting approval
                  </h3>
                  <p className="m-0 text-xs text-ink-muted">They can&apos;t sign in until you approve them.</p>
                </div>
              </div>
              <ul className="m-0 list-none divide-y divide-border p-0">
                {pendingUsers.map((u) => {
                  const busy = busyId === u.id;
                  return (
                    <li key={`pending-${u.id}`} className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center">
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <Avatar user={u} />
                        <div className="min-w-0">
                          <p className="m-0 truncate font-semibold text-ink-heading">{userDisplayName(u)}</p>
                          <p className="m-0 truncate text-xs text-ink-muted">
                            {u.email || '—'}
                            {u.phone ? ` · ${u.phone}` : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 sm:shrink-0">
                        <span className="text-xs text-ink-muted">
                          Requested <span className="font-semibold text-ink-heading">{roleLabel(u.role)}</span>
                        </span>
                        <div className="ml-auto flex gap-2 sm:ml-0">
                          <button type="button" className={btn('dangerGhost', 'sm')} onClick={() => setRejectTarget(u)} disabled={busy}>
                            Reject
                          </button>
                          <button type="button" className={btn('primary', 'sm')} onClick={() => onApprove(u)} disabled={busy}>
                            {busy ? <Spinner /> : <Icon name="tick" />} Approve
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          {/* Users table */}
          <section className="overflow-hidden rounded-rma-lg border border-border bg-surface shadow-rma">
            <div className="flex flex-col gap-3 border-b border-border p-4 lg:flex-row lg:items-center lg:justify-between">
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
              <div className="flex w-full flex-col gap-2 sm:flex-row lg:w-auto">
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  aria-label="Filter by role"
                  className={cx(inputBase, 'h-10 cursor-pointer px-3 sm:w-48')}
                >
                  <option value="ALL">All roles</option>
                  {USER_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]} ({stats.byRole[r] ?? 0})
                    </option>
                  ))}
                </select>
                <div className="relative w-full sm:w-72">
                  <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-ink-faint">
                    <Icon name="search" />
                  </span>
                  <input
                    type="search"
                    placeholder="Search name, email, phone, area…"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    aria-label="Search users"
                    className={cx(inputBase, 'h-10 pl-10 pr-3.5')}
                  />
                </div>
              </div>
            </div>

            {loading ? (
              <SkeletonRows rows={6} />
            ) : filteredUsers.length === 0 ? (
              <EmptyState
                icon={hasFilters ? 'search' : 'users'}
                title={hasFilters ? 'No users match your filters' : 'No users yet'}
                text={hasFilters ? 'Try a different search, status or role.' : 'Add the first user to give them access to the portal.'}
                action={
                  hasFilters ? (
                    <button type="button" className={btn('secondary')} onClick={clearFilters}>Clear filters</button>
                  ) : (
                    <button type="button" className={btn('primary')} onClick={openCreateModal}>
                      <Icon name="userPlus" /> Add user
                    </button>
                  )
                }
              />
            ) : (
              <>
                {/* Desktop table */}
                <div className="hidden min-[1240px]:block">
                  <table className="w-full table-fixed border-collapse text-sm">
                    <colgroup>
                      <col />
                      <col className="w-[124px]" />
                      <col className="w-[160px]" />
                      {hasStaffUsers ? <col className="w-[14%]" /> : null}
                      <col className="w-[155px]" />
                      <col className="w-[140px]" />
                    </colgroup>
                    <thead>
                      <tr className="border-b border-border bg-canvas">
                        <th className={cx(thClass, 'pl-5')}>User</th>
                        <th className={thClass}>Phone</th>
                        <th className={thClass}>Role</th>
                        {hasStaffUsers ? <th className={thClass}>Operating area</th> : null}
                        <th className={thClass}>Status</th>
                        <th className={cx(thClass, 'pr-5 text-right')}><span className="sr-only">Actions</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredUsers.map((u) => {
                        const area = isStaffRole(u.role) ? formatLocationPath([u.assignedDistrict, u.assignedProvince]) : '';
                        return (
                          <tr
                            key={u.id}
                            onClick={() => setViewUser(u)}
                            className="cursor-pointer border-b border-border transition-colors last:border-b-0 hover:bg-[#fbfaf8]"
                          >
                            <td className="py-3 pl-5 pr-3 align-middle">
                              <div className="flex min-w-0 items-center gap-3">
                                <Avatar user={u} />
                                <div className="min-w-0">
                                  <p className="m-0 truncate font-semibold text-ink-heading" title={userDisplayName(u)}>{userDisplayName(u)}</p>
                                  <p className="m-0 truncate text-xs text-ink-muted" title={u.email || undefined}>{u.email || '—'}</p>
                                </div>
                              </div>
                            </td>
                            <td className="truncate px-3 py-3 align-middle tabular-nums text-ink">{u.phone || <span className="text-ink-faint">—</span>}</td>
                            <td className="px-3 py-3 align-middle">
                              <RoleLabel role={u.role} staffFunction={u.staffFunction} />
                            </td>
                            {hasStaffUsers ? (
                              <td className="px-3 py-3 align-middle">
                                {area ? (
                                  <span className="flex min-w-0 items-center gap-1.5 text-ink-heading" title={area}>
                                    <Icon name="pin" className="h-3.5 w-3.5 shrink-0 text-ink-faint" />
                                    <span className="truncate">{area}</span>
                                  </span>
                                ) : (
                                  <span className="text-ink-faint">—</span>
                                )}
                              </td>
                            ) : null}
                            <td className="px-3 py-3 align-middle"><StatusBadge status={u.status} /></td>
                            <td className="py-3 pl-3 pr-5 align-middle">{renderRowActions(u)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile / tablet cards */}
                <ul className="m-0 list-none divide-y divide-border p-0 min-[1240px]:hidden">
                  {filteredUsers.map((u) => {
                    const area = isStaffRole(u.role) ? formatLocationPath([u.assignedDistrict, u.assignedProvince]) : '';
                    return (
                      <li key={u.id} className="p-4">
                        <div className="flex items-start gap-3">
                          <Avatar user={u} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <p className="m-0 truncate font-semibold text-ink-heading">{userDisplayName(u)}</p>
                              <StatusBadge status={u.status} />
                            </div>
                            <p className="m-0 truncate text-xs text-ink-muted">{u.email || '—'}</p>
                          </div>
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-2 rounded-rma bg-canvas px-3 py-2.5 text-sm">
                          <RoleLabel role={u.role} staffFunction={u.staffFunction} />
                          <div className="min-w-0 text-right">
                            <p className="m-0 truncate tabular-nums text-ink-heading">{u.phone || '—'}</p>
                            {area ? <p className="m-0 truncate text-xs text-ink-muted">{area}</p> : null}
                          </div>
                        </div>
                        <div className="mt-2">
                          {renderRowActions(u)}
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

      {/* ======================= Add / edit user ======================= */}
      <Modal open={isModalOpen} onClose={closeModal} labelledBy="user-form-title" size="max-w-2xl">
        <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col" autoComplete="off">
          <ModalHeader
            id="user-form-title"
            icon={editingUser ? 'edit' : 'userPlus'}
            title={editingUser ? 'Update user' : 'Add user'}
            subtitle={editingUser ? userDisplayName(editingUser) : 'Create a portal login and choose what this person can access.'}
            onClose={closeModal}
          />
          <ModalBody>
            {formError ? <Alert onDismiss={() => setFormError('')}>{formError}</Alert> : null}

            {/* Personal details */}
            <section>
              <SectionTitle icon="users" title="Personal details" />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="First name" required>
                  <input name="firstName" value={form.firstName} onChange={onFieldChange} required maxLength={100} className={inputMd} />
                </Field>
                <Field label="Last name" required>
                  <input name="lastName" value={form.lastName} onChange={onFieldChange} required maxLength={100} className={inputMd} />
                </Field>
                <Field label="Email" required>
                  <input
                    name="email"
                    type="email"
                    value={form.email}
                    onChange={onFieldChange}
                    required
                    maxLength={255}
                    autoComplete="off"
                    placeholder="name@example.com"
                    className={inputMd}
                  />
                </Field>
                <Field label="Phone">
                  <input
                    name="phone"
                    type="tel"
                    value={form.phone}
                    onChange={onFieldChange}
                    placeholder="+250…"
                    maxLength={32}
                    className={inputMd}
                  />
                </Field>
              </div>
            </section>

            {/* Role */}
            <section>
              <SectionTitle icon="shield" title="Role" hint="Decides which pages and actions this user can see." />
              <div role="radiogroup" aria-label="Role" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {USER_ROLES.map((r) => {
                  const selected = form.role === r;
                  const meta = ROLE_META[r];
                  return (
                    <button
                      key={r}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setField('role', r)}
                      className={cx(
                        'flex min-h-[68px] cursor-pointer flex-col items-start justify-center gap-0.5 rounded-rma border px-3 py-2 text-left transition',
                        selected
                          ? 'border-primary bg-primary-soft ring-2 ring-primary/30'
                          : 'border-border bg-surface hover:border-border-strong'
                      )}
                    >
                      <span className={cx('flex items-center gap-1.5 text-sm font-semibold', selected ? 'text-primary-hover' : 'text-ink-heading')}>
                        <Icon name={meta.icon} className="h-4 w-4 shrink-0" />
                        <span className="leading-tight">{ROLE_LABELS[r]}</span>
                      </span>
                      <span className="text-[11px] leading-tight text-ink-muted">{meta.hint}</span>
                    </button>
                  );
                })}
              </div>
              {form.role === 'MCOMPANY' || form.role === 'MTRADER' ? (
                <div className="mt-3">
                  <Alert tone="info">
                    Use the same email as the company&apos;s member record
                    ({form.role === 'MCOMPANY' ? 'registered as a mining company' : 'registered as a mineral trader'}).
                    That is how the portal links this login to the company.
                  </Alert>
                </div>
              ) : null}
            </section>

            {/* Field staff */}
            {isStaffRole(form.role) ? (
              <section className="rounded-rma border border-primary-border bg-canvas p-4">
                <SectionTitle icon="tool" title="RMA field staff" hint="Staff function and the area they report on." />
                <p className="m-0 mb-1.5 text-sm font-medium text-ink-heading">
                  Staff function <span className="text-danger">*</span>
                </p>
                <div role="radiogroup" aria-label="Staff function" className="mb-4 flex flex-wrap gap-2">
                  {STAFF_FUNCTIONS.map((fn) => {
                    const selected = form.staffFunction === fn.value;
                    return (
                      <button
                        key={fn.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setField('staffFunction', fn.value)}
                        className={cx(
                          'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm font-semibold transition',
                          selected ? 'border-primary bg-primary text-white' : 'border-border bg-surface text-ink-heading hover:border-border-strong'
                        )}
                      >
                        {selected ? <Icon name="tick" className="h-3.5 w-3.5" /> : null}
                        {fn.label}
                      </button>
                    );
                  })}
                </div>
                <div className={CASCADE_STYLES}>
                  <LocationCascade
                    levels={2}
                    required
                    value={{
                      province: form.assignedProvince,
                      district: form.assignedDistrict,
                    }}
                    onChange={onLocationChange}
                  />
                </div>
              </section>
            ) : null}

            {/* Access */}
            <section>
              <SectionTitle icon="check" title="Account access" />
              <p className="m-0 mb-1.5 text-sm font-medium text-ink-heading">
                Status <span className="text-danger">*</span>
              </p>
              <div role="radiogroup" aria-label="Status" className="grid grid-cols-2 gap-1 rounded-[10px] bg-canvas p-1 sm:grid-cols-4">
                {USER_STATUSES.map((s) => {
                  const selected = form.status === s;
                  return (
                    <button
                      key={s}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setField('status', s)}
                      className={cx(
                        'h-9 cursor-pointer rounded-lg border-0 text-xs font-semibold transition',
                        selected ? 'bg-surface text-ink-heading shadow-sm' : 'bg-transparent text-ink-muted hover:text-ink-heading'
                      )}
                    >
                      {STATUS_LABELS[s]}
                    </button>
                  );
                })}
              </div>

              <Field
                label={editingUser ? 'New password' : 'Password'}
                required={!editingUser}
                className="mt-4"
                hint={
                  editingUser && !pendingPassword
                    ? 'Leave blank to keep the current password.'
                    : pendingPassword
                      ? passwordOk ? '✓ Long enough' : `${8 - pendingPassword.length} more character${8 - pendingPassword.length === 1 ? '' : 's'} needed`
                      : 'At least 8 characters.'
                }
              >
                <span className="relative block">
                  <input
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    value={form.password}
                    onChange={onFieldChange}
                    required={!editingUser}
                    minLength={8}
                    autoComplete="new-password"
                    placeholder={editingUser ? 'Leave blank to keep current' : 'At least 8 characters'}
                    className={cx(inputMd, 'pr-12', pendingPassword && (passwordOk ? 'border-success-border' : 'border-warning-border'))}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    title={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-1.5 my-auto grid h-8 w-8 cursor-pointer place-items-center rounded-lg border-0 bg-transparent text-ink-faint transition hover:bg-canvas hover:text-ink-heading"
                  >
                    <Icon name={showPassword ? 'close' : 'eye'} />
                  </button>
                </span>
              </Field>
            </section>
          </ModalBody>
          <ModalFooter>
            <button type="button" className={btn('secondary')} onClick={closeModal} disabled={saving}>Cancel</button>
            <button type="submit" className={btn('primary')} disabled={saving}>
              {saving ? <Spinner /> : <Icon name={editingUser ? 'tick' : 'userPlus'} />}
              {saving ? 'Saving…' : editingUser ? 'Save changes' : 'Create user'}
            </button>
          </ModalFooter>
        </form>
      </Modal>

      {/* ======================= View user ======================= */}
      <Modal open={Boolean(viewUser)} onClose={() => setViewUser(null)} labelledBy="user-view-title" size="max-w-lg">
        {viewUser ? (
          <>
            <div className="relative bg-gradient-to-br from-primary to-primary-hover px-6 pb-5 pt-6 text-white">
              <button
                type="button"
                onClick={() => setViewUser(null)}
                aria-label="Close"
                className="absolute right-4 top-4 grid h-9 w-9 cursor-pointer place-items-center rounded-lg border-0 bg-white/10 text-white transition hover:bg-white/20"
              >
                <Icon name="close" className="h-5 w-5" />
              </button>
              <div className="flex items-center gap-4 pr-10">
                <span className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-white/15 text-xl font-bold uppercase ring-2 ring-white/30">
                  {userInitials(viewUser)}
                </span>
                <div className="min-w-0">
                  <h3 id="user-view-title" className="m-0 truncate text-xl font-bold">{userDisplayName(viewUser)}</h3>
                  <p className="m-0 truncate text-sm text-white/80">{viewUser.email}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <StatusBadge status={viewUser.status} />
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-0.5 text-xs font-semibold">
                      <Icon name={ROLE_META[normalizeRole(viewUser.role)]?.icon || 'users'} className="h-3.5 w-3.5" />
                      {roleLabel(viewUser.role)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
            <ModalBody>
              <dl className="m-0 grid grid-cols-1 gap-x-6 gap-y-3 rounded-rma border border-border p-4 sm:grid-cols-2">
                <Detail label="Phone">{viewUser.phone || '—'}</Detail>
                <Detail label="Role">{roleLabel(viewUser.role)}</Detail>
                {isStaffRole(viewUser.role) ? (
                  <>
                    <Detail label="Staff function">{staffFunctionLabel(viewUser.staffFunction) || '—'}</Detail>
                    <Detail label="Operating area">
                      {formatLocationPath([viewUser.assignedProvince, viewUser.assignedDistrict]) || '—'}
                    </Detail>
                  </>
                ) : null}
                <Detail label="User ID" mono>{viewUser.id}</Detail>
                <Detail label="Member since">{formatJoined(viewUser.createdAt) || '—'}</Detail>
                <Detail label="Created">{formatInstant(viewUser.createdAt)}</Detail>
                <Detail label="Last updated">{formatInstant(viewUser.updatedAt)}</Detail>
              </dl>
            </ModalBody>
            <ModalFooter className="sm:justify-between">
              <button
                type="button"
                className={btn('dangerGhost')}
                onClick={() => {
                  setDeleteTarget(viewUser);
                  setViewUser(null);
                }}
              >
                <Icon name="trash" /> Delete
              </button>
              <div className="flex flex-col-reverse gap-2 sm:flex-row">
                <button type="button" className={btn('secondary')} onClick={() => setViewUser(null)}>Close</button>
                <button
                  type="button"
                  className={btn('primary')}
                  onClick={() => {
                    const u = viewUser;
                    setViewUser(null);
                    openEditModal(u);
                  }}
                >
                  <Icon name="edit" /> Edit user
                </button>
              </div>
            </ModalFooter>
          </>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        busy={deleting}
        title="Delete user?"
        message={
          deleteTarget ? (
            <>
              <span className="font-semibold text-ink-heading">{userDisplayName(deleteTarget)}</span> will lose access to the portal.
              This cannot be undone.
            </>
          ) : ''
        }
        confirmLabel="Yes, delete"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => onDelete(deleteTarget)}
      />

      <ConfirmDialog
        open={Boolean(rejectTarget)}
        busy={rejectTarget != null && busyId === rejectTarget.id}
        title="Reject sign-up?"
        message={
          rejectTarget ? (
            <>
              <span className="font-semibold text-ink-heading">{userDisplayName(rejectTarget)}</span> ({rejectTarget.email}) will not be able
              to sign in.
            </>
          ) : ''
        }
        confirmLabel="Reject"
        onCancel={() => setRejectTarget(null)}
        onConfirm={() => onReject(rejectTarget)}
      />
    </>
  );
}
