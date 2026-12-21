import { useEffect, useMemo, useRef, useState } from 'react';
import {
  createEmployee,
  deleteEmployee,
  listEmployees,
  updateEmployee,
} from '../services/employeeService';
import { ApiError } from '../services/userService';
import { formatRwf } from '../utils/currencyFormat';
import { Icon, IconButton, Modal, btn, inputBase } from '../components/ui/tw';

/* Styled with Tailwind (see tailwind.config.js for the theme tokens). */

const emptyForm = {
  fullName: '',
  jobTitle: '',
  defaultSalary: '',
  defaultTransport: '',
  defaultCommunication: '',
  active: true,
};

const STATUS_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
];

function normalizeError(error) {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Your session expired. Please sign in again.';
    if (error.status === 403) return 'You do not have permission to manage employees.';
    return (typeof error.body === 'string' && error.body) || error.message || 'Request failed';
  }
  return 'Unexpected error. Please try again.';
}

function isActive(row) {
  return row.active !== false;
}

function monthlyTotal(row) {
  return (Number(row.defaultSalary) || 0) + (Number(row.defaultTransport) || 0) + (Number(row.defaultCommunication) || 0);
}

function initials(name) {
  return (
    String(name || '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join('') || '?'
  );
}

function money(value) {
  return value != null && value !== '' ? formatRwf(value) : '—';
}

/* ---------- small UI pieces ---------- */
// Button/input styles come from the shared Tailwind kit.
const btnPrimary = btn('primary');
const btnSecondary = btn('secondary');
const btnDanger = btn('danger');
// Compact variants for the mobile card actions.
const btnCardEdit = btn('secondary', 'sm', 'flex-1');
const btnCardDelete = btn('dangerGhost', 'sm', 'flex-1');



function StatCard({ icon, label, value, hint, tone }) {
  const tones = {
    primary: 'bg-primary-soft text-primary',
    success: 'bg-success-bg text-success',
    amber: 'bg-warning-bg text-warning',
  };
  return (
    <div className="flex items-center gap-4 rounded-rma border border-border bg-surface p-4 shadow-rma">
      <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${tones[tone] || tones.primary}`}>
        <Icon name={icon} className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <p className="m-0 text-xs font-semibold uppercase tracking-wide text-ink-muted">{label}</p>
        <p className="m-0 mt-0.5 truncate text-xl font-bold text-ink-heading">{value}</p>
        {hint ? <p className="m-0 text-xs text-ink-muted">{hint}</p> : null}
      </div>
    </div>
  );
}

function StatusBadge({ active }) {
  return active ? (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-success-border bg-success-bg px-2.5 py-0.5 text-xs font-semibold text-success">
      <span className="h-1.5 w-1.5 rounded-full bg-success" />
      Active
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-canvas px-2.5 py-0.5 text-xs font-semibold text-ink-muted">
      <span className="h-1.5 w-1.5 rounded-full bg-ink-faint" />
      Inactive
    </span>
  );
}

function Avatar({ name, active }) {
  return (
    <span
      className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-xs font-bold ${
        active ? 'bg-primary-soft text-primary' : 'bg-canvas text-ink-faint'
      }`}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}

function MoneyField({ label, name, value, onChange, hint }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-ink-heading">{label}</span>
      <span className="relative block">
        <input
          type="number"
          inputMode="decimal"
          min="0"
          step="0.01"
          name={name}
          value={value}
          onChange={onChange}
          placeholder="0"
          className={`${inputBase} h-11 pl-3.5 pr-14 text-right tabular-nums`}
        />
        <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-xs font-semibold text-ink-faint">
          Rwf
        </span>
      </span>
      {hint ? <span className="mt-1 block text-xs text-ink-muted">{hint}</span> : null}
    </label>
  );
}

/* ---------- page ---------- */

export default function EmployeesPage({ embedded = false }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const nameInputRef = useRef(null);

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

  useEffect(() => {
    if (isModalOpen) {
      const t = setTimeout(() => nameInputRef.current?.focus(), 50);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [isModalOpen]);

  const stats = useMemo(() => {
    const active = rows.filter(isActive);
    return {
      total: rows.length,
      active: active.length,
      inactive: rows.length - active.length,
      payroll: active.reduce((sum, r) => sum + monthlyTotal(r), 0),
    };
  }, [rows]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter === 'active' && !isActive(r)) return false;
      if (statusFilter === 'inactive' && isActive(r)) return false;
      if (!q) return true;
      return [r.fullName, r.jobTitle, r.defaultSalary, r.defaultTransport, r.defaultCommunication]
        .filter((v) => v != null && v !== '')
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [rows, query, statusFilter]);

  const formTotal =
    (Number(form.defaultSalary) || 0) + (Number(form.defaultTransport) || 0) + (Number(form.defaultCommunication) || 0);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setFormError('');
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
    setFormError('');
    setIsModalOpen(true);
  }

  function closeModal() {
    if (!saving) setIsModalOpen(false);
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
      setFormError('Full name is required.');
      return;
    }
    const salary = form.defaultSalary === '' ? null : Number(form.defaultSalary);
    const transport = form.defaultTransport === '' ? null : Number(form.defaultTransport);
    const communication = form.defaultCommunication === '' ? null : Number(form.defaultCommunication);
    if (salary != null && (!Number.isFinite(salary) || salary < 0)) {
      setFormError('Salary must be zero or a positive number.');
      return;
    }
    if (transport != null && (!Number.isFinite(transport) || transport < 0)) {
      setFormError('Transport allowance must be zero or a positive number.');
      return;
    }
    if (communication != null && (!Number.isFinite(communication) || communication < 0)) {
      setFormError('Communication allowance must be zero or a positive number.');
      return;
    }
    setSaving(true);
    setFormError('');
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
      setFormError(normalizeError(err));
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(row) {
    setDeleting(true);
    try {
      await deleteEmployee(row.id);
      setDeleteTarget(null);
      await fetchRows();
    } catch (err) {
      setDeleteTarget(null);
      setError(normalizeError(err));
    } finally {
      setDeleting(false);
    }
  }

  const hasFilters = query.trim() !== '' || statusFilter !== 'all';

  return (
    <main
      className={`tw w-full font-sans text-ink ${
        // Embedded: fill the dashboard column under the top bar and scroll on its own.
        embedded ? 'min-h-0 min-w-0 flex-1 overflow-y-auto p-3 sm:p-5' : 'min-h-screen bg-canvas p-4 sm:p-7'
      }`}
    >
      <div className="mx-auto flex max-w-[1200px] flex-col gap-5">
        {/* Header */}
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="m-0 text-2xl font-bold tracking-tight text-ink-heading">Employees</h2>
            <p className="m-0 mt-1 text-sm text-ink-muted">
              Staff on the payroll. Their default pay is used to pre-fill salary expenses.
            </p>
          </div>
          <div className="flex gap-2">
            <button type="button" className={`${btnPrimary} flex-1 sm:flex-none`} onClick={openCreate}>
              <Icon name="plus" />
              Add employee
            </button>
          </div>
        </header>

        {/* Stats */}
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-3" aria-label="Employee summary">
          <StatCard icon="users" label="Total employees" value={loading ? '…' : stats.total} hint={loading ? null : `${stats.inactive} inactive`} />
          <StatCard icon="check" tone="success" label="Active" value={loading ? '…' : stats.active} hint="Included in payroll" />
          <StatCard icon="wallet" tone="amber" label="Monthly payroll" value={loading ? '…' : formatRwf(stats.payroll)} hint="Active staff, salary + allowances" />
        </section>

        {error ? (
          <div role="alert" className="flex items-start gap-3 rounded-rma border border-danger-border bg-danger-bg px-4 py-3 text-sm text-danger">
            <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="flex-1">{error}</span>
            <button type="button" onClick={() => setError('')} aria-label="Dismiss" className="cursor-pointer border-0 bg-transparent p-0 text-danger">
              <Icon name="close" />
            </button>
          </div>
        ) : null}

        {/* Table card */}
        <section className="overflow-hidden rounded-rma-lg border border-border bg-surface shadow-rma">
          {/* Toolbar */}
          <div className="flex flex-col gap-3 border-b border-border p-4 md:flex-row md:items-center md:justify-between">
            <div className="relative w-full md:max-w-sm">
              <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-ink-faint">
                <Icon name="search" />
              </span>
              <input
                type="search"
                placeholder="Search by name, job title or amount…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className={`${inputBase} h-10 pl-10 pr-3.5`}
                aria-label="Search employees"
              />
            </div>
            <div className="flex items-center justify-between gap-3 md:justify-end">
              <div className="inline-flex rounded-[10px] border border-border bg-canvas p-1" role="group" aria-label="Filter by status">
                {STATUS_FILTERS.map((f) => (
                  <button
                    key={f.value}
                    type="button"
                    onClick={() => setStatusFilter(f.value)}
                    aria-pressed={statusFilter === f.value}
                    className={`cursor-pointer rounded-lg border-0 px-3 py-1.5 text-xs font-semibold transition ${
                      statusFilter === f.value ? 'bg-surface text-primary shadow-sm' : 'bg-transparent text-ink-muted hover:text-ink-heading'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <span className="whitespace-nowrap text-xs text-ink-muted">
                {loading ? '' : `${filtered.length} of ${rows.length}`}
              </span>
            </div>
          </div>

          {loading ? (
            <ul className="m-0 list-none divide-y divide-border p-0" aria-label="Loading employees">
              {[0, 1, 2, 3, 4].map((i) => (
                <li key={i} className="flex animate-pulse items-center gap-3 px-5 py-4">
                  <span className="h-9 w-9 rounded-full bg-canvas" />
                  <span className="flex-1 space-y-2">
                    <span className="block h-3 w-1/3 rounded bg-canvas" />
                    <span className="block h-2.5 w-1/5 rounded bg-canvas" />
                  </span>
                  <span className="hidden h-3 w-24 rounded bg-canvas sm:block" />
                </li>
              ))}
            </ul>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-14 text-center">
              <span className="mb-3 grid h-12 w-12 place-items-center rounded-full bg-primary-soft text-primary">
                <Icon name={hasFilters ? 'search' : 'userPlus'} className="h-5 w-5" />
              </span>
              <p className="m-0 text-base font-semibold text-ink-heading">
                {hasFilters ? 'No employees match your filters' : 'No employees yet'}
              </p>
              <p className="m-0 mt-1 max-w-sm text-sm text-ink-muted">
                {hasFilters
                  ? 'Try a different search term or status.'
                  : 'Add your staff and their default pay so salary expenses can be filled in automatically.'}
              </p>
              <div className="mt-4">
                {hasFilters ? (
                  <button type="button" className={btnSecondary} onClick={() => { setQuery(''); setStatusFilter('all'); }}>
                    Clear filters
                  </button>
                ) : (
                  <button type="button" className={btnPrimary} onClick={openCreate}>
                    <Icon name="plus" />
                    Add employee
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-border bg-canvas">
                      <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-ink-muted">Employee</th>
                      <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wide text-ink-muted">Salary</th>
                      <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wide text-ink-muted">Transport</th>
                      <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wide text-ink-muted">Communication</th>
                      <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wide text-ink-muted">Monthly total</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-ink-muted">Status</th>
                      <th className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wide text-ink-muted">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((row) => (
                      <tr key={row.id} className="group border-b border-border transition-colors last:border-b-0 hover:bg-[#fbfaf8]">
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <Avatar name={row.fullName} active={isActive(row)} />
                            <div className="min-w-0">
                              <p className="m-0 truncate font-semibold text-ink-heading">{row.fullName}</p>
                              <p className="m-0 truncate text-xs text-ink-muted">{row.jobTitle || 'No job title'}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right tabular-nums">{money(row.defaultSalary)}</td>
                        <td className="px-4 py-3.5 text-right tabular-nums text-ink-muted">{money(row.defaultTransport)}</td>
                        <td className="px-4 py-3.5 text-right tabular-nums text-ink-muted">{money(row.defaultCommunication)}</td>
                        <td className="px-4 py-3.5 text-right font-semibold tabular-nums text-ink-heading">{formatRwf(monthlyTotal(row))}</td>
                        <td className="px-4 py-3.5"><StatusBadge active={isActive(row)} /></td>
                        <td className="px-5 py-3.5">
                          <div className="flex justify-end gap-1 opacity-70 transition-opacity group-hover:opacity-100">
                            <IconButton icon="edit" label={`Edit ${row.fullName}`} onClick={() => openEdit(row)} />
                            <IconButton icon="trash" tone="danger" label={`Delete ${row.fullName}`} onClick={() => setDeleteTarget(row)} />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile cards */}
              <ul className="m-0 list-none divide-y divide-border p-0 md:hidden">
                {filtered.map((row) => (
                  <li key={row.id} className="p-4">
                    <div className="flex items-start gap-3">
                      <Avatar name={row.fullName} active={isActive(row)} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="m-0 truncate font-semibold text-ink-heading">{row.fullName}</p>
                            <p className="m-0 truncate text-xs text-ink-muted">{row.jobTitle || 'No job title'}</p>
                          </div>
                          <StatusBadge active={isActive(row)} />
                        </div>
                        <dl className="m-0 mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                          <dt className="text-ink-muted">Salary</dt>
                          <dd className="m-0 text-right tabular-nums">{money(row.defaultSalary)}</dd>
                          <dt className="text-ink-muted">Transport</dt>
                          <dd className="m-0 text-right tabular-nums">{money(row.defaultTransport)}</dd>
                          <dt className="text-ink-muted">Communication</dt>
                          <dd className="m-0 text-right tabular-nums">{money(row.defaultCommunication)}</dd>
                          <dt className="font-semibold text-ink-heading">Monthly total</dt>
                          <dd className="m-0 text-right font-semibold tabular-nums text-ink-heading">{formatRwf(monthlyTotal(row))}</dd>
                        </dl>
                        <div className="mt-3 flex gap-2">
                          <button type="button" className={btnCardEdit} onClick={() => openEdit(row)}>
                            <Icon name="edit" /> Edit
                          </button>
                          <button
                            type="button"
                            className={btnCardDelete}
                            onClick={() => setDeleteTarget(row)}
                          >
                            <Icon name="trash" /> Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>

      {/* Add / edit employee */}
      <Modal open={isModalOpen} onClose={closeModal} labelledBy="employee-modal-title">
        <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col" noValidate>
          <div className="flex items-start gap-3 border-b border-border px-6 py-5">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
              <Icon name={editing ? 'edit' : 'userPlus'} className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 id="employee-modal-title" className="m-0 text-lg font-bold text-ink-heading">
                {editing ? 'Edit employee' : 'Add employee'}
              </h2>
              <p className="m-0 mt-0.5 text-sm text-ink-muted">
                {editing ? `Update details for ${editing.fullName}.` : 'Add a staff member and their default monthly pay.'}
              </p>
            </div>
            <button
              type="button"
              onClick={closeModal}
              aria-label="Close"
              className="grid h-9 w-9 cursor-pointer place-items-center rounded-lg border-0 bg-transparent text-ink-muted transition hover:bg-canvas hover:text-ink-heading"
            >
              <Icon name="close" className="h-5 w-5" />
            </button>
          </div>

          <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
            {formError ? (
              <div role="alert" className="flex items-start gap-2.5 rounded-rma border border-danger-border bg-danger-bg px-3.5 py-2.5 text-sm text-danger">
                <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{formError}</span>
              </div>
            ) : null}

            <fieldset className="m-0 space-y-4 border-0 p-0">
              <legend className="mb-3 p-0 text-xs font-semibold uppercase tracking-wide text-ink-muted">Details</legend>
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-ink-heading">
                  Full name <span className="text-danger">*</span>
                </span>
                <input
                  ref={nameInputRef}
                  name="fullName"
                  value={form.fullName}
                  onChange={onFieldChange}
                  required
                  maxLength={200}
                  placeholder="e.g. Jean Uwimana"
                  autoComplete="off"
                  className={`${inputBase} h-11 px-3.5`}
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-ink-heading">Job title</span>
                <input
                  name="jobTitle"
                  value={form.jobTitle}
                  onChange={onFieldChange}
                  maxLength={120}
                  placeholder="e.g. Accountant"
                  autoComplete="off"
                  className={`${inputBase} h-11 px-3.5`}
                />
              </label>
            </fieldset>

            <fieldset className="m-0 border-0 p-0">
              <legend className="mb-3 p-0 text-xs font-semibold uppercase tracking-wide text-ink-muted">Default monthly pay</legend>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <MoneyField label="Salary" name="defaultSalary" value={form.defaultSalary} onChange={onFieldChange} />
                <MoneyField label="Transport" name="defaultTransport" value={form.defaultTransport} onChange={onFieldChange} />
                <MoneyField label="Communication" name="defaultCommunication" value={form.defaultCommunication} onChange={onFieldChange} />
              </div>
              <div className="mt-3 flex items-center justify-between rounded-rma bg-primary-soft px-4 py-3">
                <span className="text-sm font-medium text-primary-hover">Monthly total</span>
                <span className="text-base font-bold tabular-nums text-primary-hover">{formatRwf(formTotal)}</span>
              </div>
            </fieldset>

            <label className="flex cursor-pointer items-center justify-between gap-4 rounded-rma border border-border px-4 py-3 transition hover:border-border-strong">
              <span>
                <span className="block text-sm font-medium text-ink-heading">Active employee</span>
                <span className="block text-xs text-ink-muted">Inactive staff are left out of payroll pre-fill.</span>
              </span>
              <span className="relative inline-flex shrink-0">
                <input type="checkbox" name="active" checked={form.active} onChange={onFieldChange} className="peer sr-only" />
                <span className="h-6 w-11 rounded-full bg-border-strong transition peer-checked:bg-primary peer-focus-visible:ring-4 peer-focus-visible:ring-primary/20" />
                <span className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition peer-checked:translate-x-5" />
              </span>
            </label>
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-border bg-canvas px-6 py-4 sm:flex-row sm:justify-end">
            <button type="button" className={btnSecondary} onClick={closeModal} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className={btnPrimary} disabled={saving}>
              {saving ? (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />
              ) : null}
              {saving ? 'Saving…' : editing ? 'Save changes' : 'Add employee'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete confirmation */}
      <Modal open={Boolean(deleteTarget)} onClose={() => !deleting && setDeleteTarget(null)} labelledBy="employee-delete-title" size="max-w-md">
        <div className="px-6 pb-2 pt-6 text-center">
          <span className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-full bg-danger-bg text-danger">
            <Icon name="trash" className="h-5 w-5" />
          </span>
          <h3 id="employee-delete-title" className="m-0 text-lg font-bold text-ink-heading">Delete employee?</h3>
          <p className="m-0 mt-2 text-sm text-ink-muted">
            <span className="font-semibold text-ink-heading">{deleteTarget?.fullName}</span> will be removed from the employee list.
            This cannot be undone.
          </p>
        </div>
        <div className="flex flex-col-reverse gap-2 px-6 pb-6 pt-4 sm:flex-row">
          <button type="button" className={`${btnSecondary} flex-1`} onClick={() => setDeleteTarget(null)} disabled={deleting}>
            Cancel
          </button>
          <button type="button" className={`${btnDanger} flex-1`} onClick={() => onDelete(deleteTarget)} disabled={deleting}>
            {deleting ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      </Modal>
    </main>
  );
}
