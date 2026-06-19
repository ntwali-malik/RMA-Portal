import { useEffect, useMemo, useState } from 'react';
import { createMineral, deleteMineral, listMinerals, updateMineral } from '../services/mineralService';
import { ApiError } from '../services/userService';
import { formatMoney } from '../utils/currencyFormat';
import './membersPage.css';

const emptyForm = {
  name: '',
  unit: '',
  price: '',
};

function formatInstant(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString();
}

function normalizeError(error) {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return 'Your session expired. Please sign in again.';
    }
    if (error.status === 403) {
      return 'You do not have permission to manage minerals. Sign in with an ADMIN account.';
    }
    return typeof error.body === 'string' && error.body
      ? error.body
      : error.message || 'Request failed';
  }
  return 'Unexpected error. Please try again.';
}

export default function MineralsPage({ embedded = false, readOnly = false }) {
  const [minerals, setMinerals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingMineral, setEditingMineral] = useState(null);
  const [actionMineral, setActionMineral] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [form, setForm] = useState(emptyForm);

  async function fetchMinerals() {
    setLoading(true);
    setError('');
    try {
      const data = await listMinerals();
      setMinerals(Array.isArray(data) ? data : []);
    } catch (e) {
      setError(normalizeError(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchMinerals();
  }, []);

  function openCreateModal() {
    setEditingMineral(null);
    setForm(emptyForm);
    setError('');
    setIsModalOpen(true);
  }

  function openEditModal(mineral) {
    setActionMineral(null);
    setEditingMineral(mineral);
    setForm({
      name: mineral.name || '',
      unit: mineral.unit || '',
      price: mineral.price != null ? String(mineral.price) : '',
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
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  async function onSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    const name = form.name.trim();
    const unitTrim = form.unit?.trim() || '';
    const priceNum = Number(form.price);
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      setError('Price must be a number greater than zero.');
      setSaving(false);
      return;
    }
    try {
      if (editingMineral?.id != null) {
        await updateMineral(editingMineral.id, {
          name,
          unit: unitTrim || null,
          price: priceNum,
        });
      } else {
        const createPayload = { name, price: priceNum };
        if (unitTrim) createPayload.unit = unitTrim;
        await createMineral(createPayload);
      }
      setIsModalOpen(false);
      await fetchMinerals();
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(mineral) {
    setActionMineral(null);
    try {
      await deleteMineral(mineral.id);
      setDeleteTarget(null);
      await fetchMinerals();
    } catch (e) {
      setError(normalizeError(e));
    }
  }

  function requestDelete(mineral) {
    setActionMineral(null);
    setDeleteTarget(mineral);
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return minerals;
    return minerals.filter((m) =>
      [m.name, m.unit, m.price, m.createdAt, m.updatedAt]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [minerals, query]);

  return (
    <>
      <main className={`members-page${embedded ? ' members-embedded' : ''}`}>
        <div className="members-shell">
          <header className="members-header">
            <div />
            <div className="members-header-actions">
              {!readOnly ? (
                <button type="button" className="btn-primary" onClick={openCreateModal}>
                  Add Mineral
                </button>
              ) : null}
            </div>
          </header>

          <section className="members-toolbar">
            <input
              type="search"
              placeholder="Search by name, unit, price..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </section>

          {error && !isModalOpen ? <p className="members-error" role="alert">{error}</p> : null}

          <section className="members-table-card">
            {loading ? (
              <p className="members-loading">Loading minerals...</p>
            ) : (
              <div className="members-table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Unit</th>
                      <th>Price</th>
                      <th>Created</th>
                      <th>Updated</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="members-empty">
                          No minerals found.
                        </td>
                      </tr>
                    ) : (
                      filtered.map((m) => (
                        <tr key={m.id}>
                          <td data-label="Name">{m.name}</td>
                          <td data-label="Unit">{m.unit || '—'}</td>
                          <td data-label="Price">{formatMoney(m.price)}</td>
                          <td data-label="Created">{formatInstant(m.createdAt)}</td>
                          <td data-label="Updated">{formatInstant(m.updatedAt)}</td>
                          <td data-label="Actions" className="actions-cell">
                            <button
                              type="button"
                              className="action-icon-btn"
                              aria-label={`Open actions for ${m.name}`}
                              onClick={() => setActionMineral(m)}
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
          <div className="member-modal mineral-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="member-modal-head">
              <div>
                <h2>{editingMineral ? 'Update Mineral' : 'Create Mineral'}</h2>
                <p>Add a mineral type with its unit and reference price for the catalog.</p>
              </div>
              <button
                type="button"
                className="member-modal-close"
                onClick={closeModal}
                disabled={saving}
                aria-label="Close mineral form"
              >
                ×
              </button>
            </div>

            <form onSubmit={onSubmit}>
              {error ? (
                <div className="mineral-modal-error" role="alert">
                  {error}
                </div>
              ) : null}

              <div className="mineral-modal-hero" aria-hidden="true">
                <span className="mineral-modal-hero-icon">
                  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <path d="M12 2l8 4.5v9L12 22l-8-4.5v-9L12 2z" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M12 8v8M8 10l8 4" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                <div>
                  <strong>Catalog entry</strong>
                  <span>Name and unit identify the mineral; price is used as the reference rate.</span>
                </div>
              </div>

              <section className="member-form-section">
                <h3>Mineral details</h3>
                <div className="member-form-grid member-form-grid--two">
                  <label className="member-form-field member-form-field--full">
                    <span className="member-form-label">
                      Mineral name <span className="field-required">*</span>
                    </span>
                    <input
                      name="name"
                      value={form.name}
                      onChange={onFieldChange}
                      required
                      maxLength={100}
                      placeholder="e.g. Tin, Tungsten, Coltan"
                      autoFocus
                    />
                  </label>
                  <label className="member-form-field">
                    <span className="member-form-label">Unit of measurement</span>
                    <input
                      name="unit"
                      value={form.unit}
                      onChange={onFieldChange}
                      maxLength={32}
                      placeholder="kg, ton, bag…"
                      list="unit-suggestions"
                    />
                    <datalist id="unit-suggestions">
                      <option value="kg" />
                      <option value="g" />
                      <option value="ton" />
                      <option value="oz" />
                      <option value="lb" />
                      <option value="ct" />
                      <option value="bag" />
                      <option value="sack" />
                    </datalist>
                  </label>
                </div>
              </section>

              <section className="member-form-section">
                <h3>Reference pricing</h3>
                <label className="member-form-field">
                  <span className="member-form-label">
                    Price per unit <span className="field-required">*</span>
                  </span>
                  <div className="mineral-price-input">
                    <span className="mineral-price-prefix">RWF</span>
                    <input
                      name="price"
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0"
                      value={form.price}
                      onChange={onFieldChange}
                      required
                      placeholder="0.00"
                    />
                  </div>
                  <span className="mineral-price-hint">
                    {form.unit
                      ? `Reference amount for one ${form.unit} of ${form.name.trim() || 'this mineral'}.`
                      : 'Set the base reference price per unit (RWF).'}
                  </span>
                </label>
              </section>

              <div className="member-modal-actions">
                <button type="button" className="btn-secondary" onClick={closeModal} disabled={saving}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={saving}>
                  {saving ? 'Saving...' : editingMineral ? 'Update Mineral' : 'Create Mineral'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {actionMineral && (
        <div className="row-action-overlay" role="presentation" onClick={() => setActionMineral(null)}>
          <div className="row-action-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3>Choose action</h3>
            <p>{actionMineral.name}</p>
            <div className="row-action-buttons">
              {!readOnly ? (
                <>
                  <button type="button" className="btn-edit" onClick={() => openEditModal(actionMineral)}>
                    Edit
                  </button>
                  <button type="button" className="btn-delete" onClick={() => requestDelete(actionMineral)}>
                    Delete
                  </button>
                </>
              ) : null}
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
            <h3>Delete Mineral</h3>
            <p>
              Are you sure you want to delete <strong>{deleteTarget.name}</strong>? This action cannot be undone.
            </p>
            <div className="delete-modal-actions">
              <button type="button" className="btn-secondary" onClick={() => setDeleteTarget(null)}>
                Cancel
              </button>
              <button type="button" className="btn-delete" onClick={() => onDelete(deleteTarget)}>
                Yes, Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
