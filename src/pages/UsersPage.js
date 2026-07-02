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
import './membersPage.css';
import './usersPage.css';

const USER_ROLES = ['ADMIN', 'FINANCE', 'EXSEC', 'CHAIRMAN', 'STAFF', 'MTRADER', 'OPMGR'];

const USER_STATUSES = ['ACTIVE', 'PENDING_APPROVAL', 'INACTIVE', 'REJECTED'];

const STATUS_LABELS = {
  ACTIVE: 'Active',
  PENDING_APPROVAL: 'Pending approval',
  INACTIVE: 'Inactive',
  REJECTED: 'Rejected',
};

const ROLE_LABELS = {
  ADMIN: 'Administrator',
  FINANCE: 'Finance',
  EXSEC: ES_LABEL,
  CHAIRMAN: 'Chairman',
  STAFF: 'Staff',
  MTRADER: 'Mineral trader',
  OPMGR: 'Operation Manager',
};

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
  return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString();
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

function statusChipClass(status) {
  const s = String(status || '').toLowerCase().replace(/_/g, '-');
  if (s === 'active') return 'status-active';
  if (s === 'pending-approval') return 'status-pending';
  if (s === 'rejected') return 'status-review';
  return 'status-expiring';
}

export default function UsersPage({ embedded = false }) {
  const navigate = useNavigate();
  const [users, setUsers] = useState([]);
  const [pendingUsers, setPendingUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [actionUser, setActionUser] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [viewUser, setViewUser] = useState(null);
  const [form, setForm] = useState(emptyForm);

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
      if (e instanceof ApiError && e.status === 401) {
        clearStoredToken();
        navigate('/login', { replace: true });
        return;
      }
      setError(normalizeError(e));
      setUsers([]);
      setPendingUsers([]);
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  function openCreateModal() {
    setEditingUser(null);
    setForm(emptyForm);
    setError('');
    setIsModalOpen(true);
  }

  function openEditModal(user) {
    setActionUser(null);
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
    setError('');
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

  function onLocationChange(location) {
    setForm((prev) => ({
      ...prev,
      assignedProvince: location.province || '',
      assignedDistrict: location.district || '',
    }));
  }

  async function onSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');

    const staffUser = isStaffRole(form.role);
    const payload = buildUserPayload(form);

    if (staffUser) {
      if (!payload.staffFunction) {
        setError('Staff function is required for RMA staff users.');
        setSaving(false);
        return;
      }
      if (!payload.assignedProvince || !payload.assignedDistrict) {
        setError('Assigned province and district are required for RMA staff users.');
        setSaving(false);
        return;
      }
    }

    if (!payload.firstName || !payload.lastName) {
      setError('First and last name are required.');
      setSaving(false);
      return;
    }
    if (!payload.email) {
      setError('Email is required.');
      setSaving(false);
      return;
    }

    try {
      if (editingUser?.id != null) {
        const updatePayload = { ...payload };
        if (form.password.trim()) {
          if (form.password.trim().length < 8) {
            setError('Password must be at least 8 characters.');
            setSaving(false);
            return;
          }
          updatePayload.password = form.password;
        }
        await updateUser(String(editingUser.id), updatePayload);
      } else {
        if (!form.password.trim()) {
          setError('Password is required for new users.');
          setSaving(false);
          return;
        }
        if (form.password.trim().length < 8) {
          setError('Password must be at least 8 characters.');
          setSaving(false);
          return;
        }
        await createUser({ ...payload, password: form.password });
      }
      setIsModalOpen(false);
      await fetchUsers();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearStoredToken();
        navigate('/login', { replace: true });
        return;
      }
      setError(normalizeError(err));
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(user) {
    setActionUser(null);
    try {
      await deleteUser(String(user.id));
      setDeleteTarget(null);
      await fetchUsers();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        clearStoredToken();
        navigate('/login', { replace: true });
        return;
      }
      setError(normalizeError(e));
    }
  }

  async function onApprove(user) {
    setActionUser(null);
    setError('');
    try {
      await approveUser(String(user.id), { role: user.role || 'STAFF' });
      await fetchUsers();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        clearStoredToken();
        navigate('/login', { replace: true });
        return;
      }
      setError(normalizeError(e));
    }
  }

  async function onReject(user) {
    setActionUser(null);
    setError('');
    try {
      await rejectUser(String(user.id));
      await fetchUsers();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        clearStoredToken();
        navigate('/login', { replace: true });
        return;
      }
      setError(normalizeError(e));
    }
  }

  function requestDelete(user) {
    setActionUser(null);
    setDeleteTarget(user);
  }

  const filteredUsers = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) =>
      [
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
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [users, query]);

  const activeCount = useMemo(
    () => users.filter((u) => String(u.status || '').toUpperCase() === 'ACTIVE').length,
    [users]
  );

  const hasStaffUsers = useMemo(
    () => users.some((u) => isStaffRole(u.role)),
    [users]
  );

  return (
    <>
      <main className={`members-page users-page${embedded ? ' members-embedded' : ''}`}>
        <div className="members-shell">
          <header className="members-header">
            <div className="users-header-summary">
              <span>{users.length} user{users.length !== 1 ? 's' : ''}</span>
              <span className="users-header-dot">·</span>
              <span>{activeCount} active</span>
              {pendingUsers.length > 0 ? (
                <>
                  <span className="users-header-dot">·</span>
                  <span className="users-pending-pill">{pendingUsers.length} awaiting approval</span>
                </>
              ) : null}
            </div>
            <div className="members-header-actions">
              <button type="button" className="btn-primary" onClick={openCreateModal}>
                Add user
              </button>
            </div>
          </header>

          <section className="members-toolbar">
            <input
              type="search"
              placeholder="Search by name, email, role, or status…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </section>

          {error && !isModalOpen ? <p className="members-error" role="alert">{error}</p> : null}

          {pendingUsers.length > 0 ? (
            <section className="users-pending-card">
              <div className="users-pending-head">
                <h3>Pending approval</h3>
                <p>Review sign-ups before they can sign in.</p>
              </div>
              <div className="members-table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Email</th>
                      <th>Phone</th>
                      <th>Requested role</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pendingUsers.map((u) => (
                      <tr key={`pending-${u.id}`}>
                        <td data-label="Name">
                          <div className="users-name-cell">
                            <span className="users-avatar" aria-hidden="true">{userInitials(u)}</span>
                            <span>{userDisplayName(u)}</span>
                          </div>
                        </td>
                        <td data-label="Email">{u.email || '—'}</td>
                        <td data-label="Phone">{u.phone || '—'}</td>
                        <td data-label="Requested role">{ROLE_LABELS[normalizeRole(u.role)] || u.role || '—'}</td>
                        <td data-label="Actions" className="users-pending-actions">
                          <button type="button" className="btn-primary users-approve-btn" onClick={() => onApprove(u)}>
                            Approve
                          </button>
                          <button type="button" className="btn-delete users-reject-btn" onClick={() => onReject(u)}>
                            Reject
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          <section className="members-table-card">
            {loading ? (
              <p className="members-loading">Loading users…</p>
            ) : (
              <div className="members-table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Email</th>
                      <th>Phone</th>
                      <th>Role</th>
                      {hasStaffUsers ? <th>Staff function</th> : null}
                      {hasStaffUsers ? <th>Operating area</th> : null}
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUsers.length === 0 ? (
                      <tr>
                        <td colSpan={hasStaffUsers ? 8 : 6} className="members-empty">
                          No users found.
                        </td>
                      </tr>
                    ) : (
                      filteredUsers.map((u) => (
                        <tr key={u.id}>
                          <td data-label="Name">
                            <div className="users-name-cell">
                              <span className="users-avatar" aria-hidden="true">{userInitials(u)}</span>
                              <span className="users-display-name">{userDisplayName(u)}</span>
                            </div>
                          </td>
                          <td data-label="Email">{u.email || '—'}</td>
                          <td data-label="Phone">{u.phone || '—'}</td>
                          <td data-label="Role">{ROLE_LABELS[normalizeRole(u.role)] || u.role || '—'}</td>
                          {hasStaffUsers ? (
                            <td data-label="Staff function">
                              {isStaffRole(u.role) ? staffFunctionLabel(u.staffFunction) || '—' : '—'}
                            </td>
                          ) : null}
                          {hasStaffUsers ? (
                            <td data-label="Operating area">
                              {isStaffRole(u.role)
                                ? formatLocationPath([u.assignedProvince, u.assignedDistrict]) || '—'
                                : '—'}
                            </td>
                          ) : null}
                          <td data-label="Status">
                            <span className={`status-chip ${statusChipClass(u.status)}`}>
                              {STATUS_LABELS[u.status] || u.status || '—'}
                            </span>
                          </td>
                          <td data-label="Actions" className="actions-cell">
                            <button
                              type="button"
                              className="action-icon-btn"
                              aria-label={`Open actions for ${userDisplayName(u)}`}
                              onClick={() => setActionUser(u)}
                            >
                              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" aria-hidden="true">
                                <circle cx="12" cy="5" r="1.8" fill="currentColor" />
                                <circle cx="12" cy="12" r="1.8" fill="currentColor" />
                                <circle cx="12" cy="19" r="1.8" fill="currentColor" />
                              </svg>
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </main>

      {isModalOpen && (
        <div className="member-modal-overlay" role="presentation" onClick={closeModal}>
          <div className="member-modal users-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="member-modal-header">
              <h2>{editingUser ? 'Update user' : 'Add user'}</h2>
              <button
                type="button"
                className="member-modal-close"
                onClick={closeModal}
                disabled={saving}
                aria-label="Close modal"
              >
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 6L6 18M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={onSubmit} className="member-modal-form users-modal-form">
              {error ? (
                <div className="member-modal-error" role="alert">
                  {error}
                </div>
              ) : null}

              <div className="member-form-section">
                <h3 className="member-form-section-title">Account</h3>
                <div className="member-form-row">
                  <label className="member-form-field">
                    <span className="member-form-label">
                      First name <span className="required">*</span>
                    </span>
                    <input name="firstName" value={form.firstName} onChange={onFieldChange} required maxLength={100} />
                  </label>
                  <label className="member-form-field">
                    <span className="member-form-label">
                      Last name <span className="required">*</span>
                    </span>
                    <input name="lastName" value={form.lastName} onChange={onFieldChange} required maxLength={100} />
                  </label>
                </div>
                <div className="member-form-row">
                  <label className="member-form-field">
                    <span className="member-form-label">
                      Email <span className="required">*</span>
                    </span>
                    <input
                      name="email"
                      type="email"
                      value={form.email}
                      onChange={onFieldChange}
                      required
                      maxLength={255}
                      autoComplete="off"
                    />
                  </label>
                  <label className="member-form-field">
                    <span className="member-form-label">Phone</span>
                    <input
                      name="phone"
                      type="tel"
                      value={form.phone}
                      onChange={onFieldChange}
                      placeholder="+250…"
                      maxLength={32}
                    />
                  </label>
                </div>
              </div>

              <div className="member-form-section">
                <h3 className="member-form-section-title">Access</h3>
                <div className="member-form-row">
                  <label className="member-form-field">
                    <span className="member-form-label">
                      Role <span className="required">*</span>
                    </span>
                    <select name="role" value={form.role} onChange={onFieldChange} required>
                      {USER_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {ROLE_LABELS[r] || r}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="member-form-row">
                  <label className="member-form-field">
                    <span className="member-form-label">
                      Status <span className="required">*</span>
                    </span>
                    <select name="status" value={form.status} onChange={onFieldChange} required>
                      {USER_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {STATUS_LABELS[s] || s}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="member-form-field">
                    <span className="member-form-label">
                      {editingUser ? 'New password' : 'Password'}
                      {!editingUser ? <span className="required"> *</span> : null}
                    </span>
                    <input
                      name="password"
                      type="password"
                      value={form.password}
                      onChange={onFieldChange}
                      required={!editingUser}
                      minLength={8}
                      autoComplete="new-password"
                      placeholder={editingUser ? 'Leave blank to keep current' : 'At least 8 characters'}
                    />
                  </label>
                </div>
              </div>

              {isStaffRole(form.role) ? (
                <div className="member-form-section">
                  <h3 className="member-form-section-title">RMA field staff</h3>
                  <div className="member-form-row">
                    <label className="member-form-field">
                      <span className="member-form-label">
                        Staff function <span className="required">*</span>
                      </span>
                      <select
                        name="staffFunction"
                        value={form.staffFunction}
                        onChange={onFieldChange}
                        required
                      >
                        <option value="">Select function</option>
                        {STAFF_FUNCTIONS.map((fn) => (
                          <option key={fn.value} value={fn.value}>
                            {fn.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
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
              ) : null}

              <div className="member-modal-actions">
                <button type="button" className="btn-secondary" onClick={closeModal} disabled={saving}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={saving}>
                  {saving ? 'Saving…' : editingUser ? 'Save changes' : 'Create user'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {actionUser && (
        <div className="row-action-overlay" role="presentation" onClick={() => setActionUser(null)}>
          <div className="row-action-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3>Choose action</h3>
            <p>{userDisplayName(actionUser)}</p>
            <div className="row-action-buttons">
              <button
                type="button"
                className="btn-view"
                onClick={() => {
                  setViewUser(actionUser);
                  setActionUser(null);
                }}
              >
                View details
              </button>
              <button type="button" className="btn-edit" onClick={() => openEditModal(actionUser)}>
                Edit
              </button>
              {String(actionUser.status || '').toUpperCase() === 'PENDING_APPROVAL' ? (
                <>
                  <button type="button" className="btn-primary" onClick={() => onApprove(actionUser)}>
                    Approve
                  </button>
                  <button type="button" className="btn-delete" onClick={() => onReject(actionUser)}>
                    Reject
                  </button>
                </>
              ) : null}
              <button type="button" className="btn-delete" onClick={() => requestDelete(actionUser)}>
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {viewUser && (
        <div className="member-view-overlay" role="presentation" onClick={() => setViewUser(null)}>
          <div
            className="member-view-dialog users-view-dialog"
            role="dialog"
            aria-modal="true"
            aria-label={`Details for ${userDisplayName(viewUser)}`}
            onClick={(e) => e.stopPropagation()}
          >
            <button type="button" className="member-view-close" aria-label="Close" onClick={() => setViewUser(null)}>
              ×
            </button>
            <div className="member-view-head">
              <div className="member-view-avatar users-view-avatar" aria-hidden="true">
                {userInitials(viewUser)}
              </div>
              <div className="member-view-head-info">
                <h2>{userDisplayName(viewUser)}</h2>
                <div className="member-view-head-meta">
                  <span>{viewUser.email}</span>
                  <span className="member-view-sep" aria-hidden="true">·</span>
                  <span className={`status-chip ${statusChipClass(viewUser.status)}`}>
                    {STATUS_LABELS[viewUser.status] || viewUser.status}
                  </span>
                </div>
              </div>
            </div>
            <div className="member-view-body">
              <div className="member-view-section">
                <h3>Account</h3>
                <dl className="member-view-dl">
                  <dt>Phone</dt>
                  <dd>{viewUser.phone || '—'}</dd>
                  <dt>Role</dt>
                  <dd>{ROLE_LABELS[normalizeRole(viewUser.role)] || viewUser.role || '—'}</dd>
                  {isStaffRole(viewUser.role) ? (
                    <>
                      <dt>Staff function</dt>
                      <dd>{staffFunctionLabel(viewUser.staffFunction) || '—'}</dd>
                      <dt>Operating area</dt>
                      <dd>
                        {formatLocationPath([viewUser.assignedProvince, viewUser.assignedDistrict]) || '—'}
                      </dd>
                    </>
                  ) : null}
                  <dt>User ID</dt>
                  <dd className="users-mono">{viewUser.id}</dd>
                  <dt>Created</dt>
                  <dd>{formatInstant(viewUser.createdAt)}</dd>
                  <dt>Updated</dt>
                  <dd>{formatInstant(viewUser.updatedAt)}</dd>
                </dl>
              </div>
            </div>
            <div className="member-view-footer">
              <button type="button" className="btn-secondary" onClick={() => setViewUser(null)}>
                Close
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  setViewUser(null);
                  openEditModal(viewUser);
                }}
              >
                Edit user
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="delete-modal-overlay" role="presentation" onClick={() => setDeleteTarget(null)}>
          <div className="delete-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="delete-modal-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none">
                <path
                  d="M3 6h18M8 6V4a1 1 0 011-1h6a1 1 0 011 1v2m-1 0v13a1 1 0 01-1 1H10a1 1 0 01-1-1V6m3 4v6m4-6v6"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <h3>Delete user</h3>
            <p>
              Are you sure you want to delete <strong>{userDisplayName(deleteTarget)}</strong>? This cannot be undone.
            </p>
            <div className="delete-modal-actions">
              <button type="button" className="btn-secondary" onClick={() => setDeleteTarget(null)}>
                Cancel
              </button>
              <button type="button" className="btn-delete" onClick={() => onDelete(deleteTarget)}>
                Yes, delete
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
