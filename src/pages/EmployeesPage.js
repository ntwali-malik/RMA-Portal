import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  createEmployee,
  deleteEmployee,
  listEmployees,
  updateEmployee,
} from '../services/employeeService';
import { ApiError } from '../services/userService';
import { formatRwf } from '../utils/currencyFormat';
import './membersPage.css';
import './employeesPage.css';

const emptyForm = {
  fullName: '',
  jobTitle: '',
  defaultSalary: '',
  defaultTransport: '',
  defaultCommunication: '',
  active: true,
};

function normalizeError(error) {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Your session expired. Please sign in again.';
    if (error.status === 403) return 'You do not have permission to manage employees.';
    return (typeof error.body === 'string' && error.body) || error.message || 'Request failed';
  }
  return 'Unexpected error. Please try again.';
}

export default function EmployeesPage({ embedded = false }) {
  const navigate = useNavigate();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [actionEmployee, setActionEmployee] = useState(null);
  const [form, setForm] = useState(emptyForm);

  async function fetchRows() {
    setLoading(true);
    setError('');
    try {
      const data = await listEmployees();
      setRows(Array.isArray(data) ? data : []);
    } catch (e) {
      setError(normalizeError(e));
      setRows([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchRows();
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      [r.fullName, r.jobTitle, r.defaultSalary, r.defaultTransport, r.defaultCommunication, r.active ? 'active' : 'inactive']
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [rows, query]);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setIsModalOpen(true);
  }

  function openEdit(row) {
    setEditing(row);
    setForm({
      fullName: row.fullName || '',
      jobTitle: row.jobTitle || '',
      defaultSalary: row.defaultSalary != null ? String(row.defaultSalary) : '',
      defaultTransport: row.defaultTransport != null ? String(row.defaultTransport) : '',
      defaultCommunication: row.defaultCommunication != null ? String(row.defaultCommunication) : '',
      active: row.active !== false,
    });
    setIsModalOpen(true);
  }

  function onFieldChange(e) {
    const { name, value, type, checked } = e.target;
    setForm((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
  }

  async function onSubmit(e) {
    e.preventDefault();
    if (!form.fullName.trim()) {
      setError('Full name is required.');
      return;
    }
    const salary = form.defaultSalary === '' ? null : Number(form.defaultSalary);
    const transport = form.defaultTransport === '' ? null : Number(form.defaultTransport);
    const communication = form.defaultCommunication === '' ? null : Number(form.defaultCommunication);
    if (salary != null && (!Number.isFinite(salary) || salary < 0)) {
      setError('Default salary must be zero or a positive number.');
      return;
    }
    if (transport != null && (!Number.isFinite(transport) || transport < 0)) {
      setError('Default transport must be zero or a positive number.');
      return;
    }
    if (communication != null && (!Number.isFinite(communication) || communication < 0)) {
      setError('Default communication must be zero or a positive number.');
      return;
    }
    setSaving(true);
    setError('');
    const payload = {
      fullName: form.fullName.trim(),
      jobTitle: form.jobTitle.trim() || null,
      defaultSalary: salary,
      defaultTransport: transport,
      defaultCommunication: communication,
      active: form.active,
    };
    try {
      if (editing?.id != null) {
        await updateEmployee(editing.id, payload);
      } else {
        await createEmployee(payload);
      }
      setIsModalOpen(false);
      await fetchRows();
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(row) {
    try {
      await deleteEmployee(row.id);
      setDeleteTarget(null);
      await fetchRows();
    } catch (err) {
      setError(normalizeError(err));
    }
  }

  return (
    <main className={`members-page employees-page${embedded ? ' members-embedded' : ''}`}>
      <div className="members-shell">
        <header className="members-header">
          <div>
            <h2 className="employees-page-title">Employees</h2>
          </div>
          <div className="members-header-actions">
            <button type="button" className="btn-secondary" onClick={() => navigate('/expenses')}>
              Back to expenses
            </button>
            <button type="button" className="btn-primary" onClick={openCreate}>
              Add employee
            </button>
          </div>
        </header>

        <section className="members-toolbar">
          <input
            type="search"
            placeholder="Search by name, title…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </section>

        {error ? <p className="members-error">{error}</p> : null}

        <section className="members-table-card">
          {loading ? (
            <p className="members-loading">Loading employees…</p>
          ) : (
            <div className="members-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Job title</th>
                    <th>Default salary</th>
                    <th>Transport</th>
                    <th>Communication</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="members-empty">No employees found.</td>
                    </tr>
                  ) : (
                    filtered.map((row) => (
                      <tr key={row.id}>
                        <td data-label="Name">{row.fullName}</td>
                        <td data-label="Job title">{row.jobTitle || '—'}</td>
                        <td data-label="Default salary">{row.defaultSalary != null ? formatRwf(row.defaultSalary) : '—'}</td>
                        <td data-label="Transport">{row.defaultTransport != null ? formatRwf(row.defaultTransport) : '—'}</td>
                        <td data-label="Communication">{row.defaultCommunication != null ? formatRwf(row.defaultCommunication) : '—'}</td>
                        <td data-label="Status">
                          <span className={`status-chip status-${row.active !== false ? 'active' : 'inactive'}`}>
                            {row.active !== false ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td data-label="Actions" className="actions-cell">
                          <button
                            type="button"
                            className="action-icon-btn"
                            aria-label={`Open actions for ${row.fullName}`}
                            onClick={() => setActionEmployee(row)}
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

      {isModalOpen && (
        <div className="member-modal-overlay" role="presentation" onClick={() => !saving && setIsModalOpen(false)}>
          <div className="member-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="member-modal-header">
              <h2>{editing ? 'Update employee' : 'Add employee'}</h2>
              <button type="button" className="member-modal-close" onClick={() => !saving && setIsModalOpen(false)} aria-label="Close">
                ×
              </button>
            </div>
            <form className="member-modal-form" onSubmit={onSubmit}>
              <label className="member-form-field">
                <span className="member-form-label">Full name</span>
                <input name="fullName" value={form.fullName} onChange={onFieldChange} required maxLength={200} />
              </label>
              <label className="member-form-field">
                <span className="member-form-label">Job title</span>
                <input name="jobTitle" value={form.jobTitle} onChange={onFieldChange} maxLength={120} />
              </label>
              <label className="member-form-field">
                <span className="member-form-label">Default salary (Rwf)</span>
                <input type="number" min="0" step="0.01" name="defaultSalary" value={form.defaultSalary} onChange={onFieldChange} />
              </label>
              <label className="member-form-field">
                <span className="member-form-label">Transport allowance (Rwf)</span>
                <input type="number" min="0" step="0.01" name="defaultTransport" value={form.defaultTransport} onChange={onFieldChange} />
              </label>
              <label className="member-form-field">
                <span className="member-form-label">Communication allowance (Rwf)</span>
                <input type="number" min="0" step="0.01" name="defaultCommunication" value={form.defaultCommunication} onChange={onFieldChange} />
              </label>
              <label className="member-form-field member-form-field--checkbox">
                <input type="checkbox" name="active" checked={form.active} onChange={onFieldChange} />
                <span>Active employee</span>
              </label>
              <div className="member-modal-actions">
                <button type="button" className="btn-secondary" onClick={() => !saving && setIsModalOpen(false)} disabled={saving}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={saving}>
                  {saving ? 'Saving…' : editing ? 'Save changes' : 'Add employee'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {actionEmployee && (
        <div className="row-action-overlay" role="presentation" onClick={() => setActionEmployee(null)}>
          <div className="row-action-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3>Employee actions</h3>
            <p>{actionEmployee.fullName}</p>
            <div className="row-action-buttons">
              <button
                type="button"
                className="btn-edit"
                onClick={() => {
                  openEdit(actionEmployee);
                  setActionEmployee(null);
                }}
              >
                Edit employee
              </button>
              <button
                type="button"
                className="btn-delete"
                onClick={() => {
                  setDeleteTarget(actionEmployee);
                  setActionEmployee(null);
                }}
              >
                Delete employee
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="delete-modal-overlay" role="presentation" onClick={() => setDeleteTarget(null)}>
          <div className="delete-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3>Delete employee</h3>
            <p>Remove {deleteTarget.fullName}?</p>
            <div className="delete-modal-actions">
              <button type="button" className="btn-secondary" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button type="button" className="btn-delete" onClick={() => onDelete(deleteTarget)}>Delete</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
