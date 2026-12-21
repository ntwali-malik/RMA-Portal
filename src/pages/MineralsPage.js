import { useEffect, useMemo, useState } from 'react';
import { createMineral, deleteMineral, listMinerals, updateMineral } from '../services/mineralService';
import { ApiError } from '../services/userService';
import { formatMoney, formatRwf } from '../utils/currencyFormat';
import {
  Alert,
  ConfirmDialog,
  EmptyState,
  Field,
  Icon,
  IconButton,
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
} from '../components/ui/tw';

/* Styled with Tailwind — shared pieces live in components/ui/tw.js. */

const UNIT_SUGGESTIONS = ['kg', 'g', 'ton', 'oz', 'lb', 'ct', 'bag', 'sack'];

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

function formatDay(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? String(iso)
    : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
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

/* ---------- small pieces ---------- */

function MineralMark({ name }) {
  return (
    <span
      className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary-soft text-xs font-bold text-primary"
      aria-hidden="true"
    >
      {String(name || '').trim().slice(0, 2).toUpperCase() || '?'}
    </span>
  );
}

function Price({ mineral }) {
  return (
    <span className="whitespace-nowrap tabular-nums">
      <span className="font-semibold text-ink-heading">{formatMoney(mineral.price)}</span>
      {mineral.unit ? <span className="text-xs text-ink-muted"> / {mineral.unit}</span> : null}
    </span>
  );
}

/* ---------- page ---------- */

export default function MineralsPage({ embedded = false, readOnly = false }) {
  const [minerals, setMinerals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [query, setQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingMineral, setEditingMineral] = useState(null);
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
    setFormError('');
    setIsModalOpen(true);
  }

  function openEditModal(mineral) {
    setEditingMineral(mineral);
    setForm({
      name: mineral.name || '',
      unit: mineral.unit || '',
      price: mineral.price != null ? String(mineral.price) : '',
    });
    setFormError('');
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
    setFormError('');
    const name = form.name.trim();
    const unitTrim = form.unit?.trim() || '';
    const priceNum = Number(form.price);
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      setFormError('Price must be a number greater than zero.');
      return;
    }
    setSaving(true);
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
      setFormError(normalizeError(err));
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(mineral) {
    setDeleting(true);
    try {
      await deleteMineral(mineral.id);
      setDeleteTarget(null);
      await fetchMinerals();
    } catch (e) {
      setDeleteTarget(null);
      setError(normalizeError(e));
    } finally {
      setDeleting(false);
    }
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

  const searching = query.trim() !== '';
  const thClass = 'whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-ink-muted';
  const previewPrice = Number(form.price);

  function renderActions(m) {
    return (
      <div className="flex items-center justify-end gap-0.5">
        <IconButton icon="edit" label={`Edit ${m.name}`} onClick={() => openEditModal(m)} />
        <IconButton icon="trash" tone="danger" label={`Delete ${m.name}`} onClick={() => setDeleteTarget(m)} />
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
              <h2 className="m-0 text-2xl font-bold tracking-tight text-ink-heading">Minerals</h2>
              <p className="m-0 mt-1 max-w-2xl text-sm text-ink-muted">
                The mineral catalog, with the unit and reference price of each mineral.
              </p>
            </div>
            {!readOnly ? (
              <button type="button" className={btn('primary', 'md', 'shrink-0')} onClick={openCreateModal}>
                <Icon name="plus" /> Add mineral
              </button>
            ) : null}
          </header>

          {error ? <Alert onDismiss={() => setError('')}>{error}</Alert> : null}

          <section className="overflow-hidden rounded-rma-lg border border-border bg-surface shadow-rma">
            <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="m-0 text-sm font-semibold text-ink-heading" aria-live="polite">
                {loading
                  ? 'Loading…'
                  : searching
                    ? `${filtered.length} of ${minerals.length} minerals`
                    : `${minerals.length} mineral${minerals.length === 1 ? '' : 's'}`}
              </p>
              <div className="relative w-full sm:max-w-xs">
                <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-ink-faint">
                  <Icon name="search" />
                </span>
                <input
                  type="search"
                  placeholder="Search by name, unit, price…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="Search minerals"
                  className={cx(inputBase, 'h-10 pl-10 pr-3.5')}
                />
              </div>
            </div>

            {loading ? (
              <SkeletonRows rows={5} />
            ) : filtered.length === 0 ? (
              <EmptyState
                icon={searching ? 'search' : 'list'}
                title={searching ? 'No minerals match your search' : 'No minerals yet'}
                text={searching ? 'Try a different name, unit or price.' : 'Minerals added to the catalog will appear here.'}
                action={
                  searching ? (
                    <button type="button" className={btn('secondary')} onClick={() => setQuery('')}>Clear search</button>
                  ) : !readOnly ? (
                    <button type="button" className={btn('primary')} onClick={openCreateModal}>
                      <Icon name="plus" /> Add mineral
                    </button>
                  ) : null
                }
              />
            ) : (
              <>
                {/* Desktop table */}
                <div className="hidden lg:block">
                  <table className="w-full table-fixed border-collapse text-sm">
                    <colgroup>
                      <col />
                      <col className="w-[28%]" />
                      <col className="w-[130px]" />
                      <col className="w-[130px]" />
                      {!readOnly ? <col className="w-[104px]" /> : null}
                    </colgroup>
                    <thead>
                      <tr className="border-b border-border bg-canvas">
                        <th className={cx(thClass, 'pl-5')}>Mineral</th>
                        <th className={cx(thClass, 'text-right')}>Reference price</th>
                        <th className={thClass}>Added</th>
                        <th className={thClass}>Updated</th>
                        {!readOnly ? <th className={thClass}><span className="sr-only">Actions</span></th> : null}
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.map((m) => (
                        <tr key={m.id} className="border-b border-border transition-colors last:border-b-0 hover:bg-[#fbfaf8]">
                          <td className="py-3 pl-5 pr-4 align-middle">
                            <div className="flex min-w-0 items-center gap-3">
                              <MineralMark name={m.name} />
                              <div className="min-w-0">
                                <p className="m-0 truncate font-semibold text-ink-heading" title={m.name}>{m.name}</p>
                                <p className={cx('m-0 truncate text-xs', m.unit ? 'text-ink-muted' : 'italic text-ink-faint')}>
                                  {m.unit ? `Measured in ${m.unit}` : 'No unit set'}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right align-middle"><Price mineral={m} /></td>
                          <td className="whitespace-nowrap px-4 py-3 align-middle text-ink-muted" title={formatInstant(m.createdAt)}>{formatDay(m.createdAt)}</td>
                          <td className="whitespace-nowrap px-4 py-3 align-middle text-ink-muted" title={formatInstant(m.updatedAt)}>{formatDay(m.updatedAt)}</td>
                          {!readOnly ? <td className="py-3 pl-2 pr-4 align-middle">{renderActions(m)}</td> : null}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Cards on smaller screens */}
                <ul className="m-0 list-none divide-y divide-border p-0 lg:hidden">
                  {filtered.map((m) => (
                    <li key={m.id} className="flex items-center gap-3 p-4">
                      <MineralMark name={m.name} />
                      <div className="min-w-0 flex-1">
                        <p className="m-0 truncate font-semibold text-ink-heading">{m.name}</p>
                        <p className="m-0 text-sm"><Price mineral={m} /></p>
                        <p className="m-0 text-xs text-ink-muted">Updated {formatDay(m.updatedAt)}</p>
                      </div>
                      {!readOnly ? renderActions(m) : null}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </div>
      </main>

      {/* ======================= Add / edit mineral ======================= */}
      <Modal open={isModalOpen} onClose={closeModal} labelledBy="mineral-form-title" size="max-w-lg">
        <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
          <ModalHeader
            id="mineral-form-title"
            icon={editingMineral ? 'edit' : 'plus'}
            title={editingMineral ? 'Update mineral' : 'Add mineral'}
            subtitle="Name and unit identify the mineral; the price is used as the reference rate."
            onClose={closeModal}
          />
          <ModalBody>
            {formError ? <Alert onDismiss={() => setFormError('')}>{formError}</Alert> : null}

            <Field label="Mineral name" required>
              <input
                name="name"
                value={form.name}
                onChange={onFieldChange}
                required
                maxLength={100}
                placeholder="e.g. Tin, Tungsten, Coltan"
                autoFocus
                className={inputMd}
              />
            </Field>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Unit of measurement">
                <input
                  name="unit"
                  value={form.unit}
                  onChange={onFieldChange}
                  maxLength={32}
                  placeholder="kg, ton, bag…"
                  list="unit-suggestions"
                  className={inputMd}
                />
                <datalist id="unit-suggestions">
                  {UNIT_SUGGESTIONS.map((u) => <option key={u} value={u} />)}
                </datalist>
              </Field>
              <Field label="Price per unit" required>
                <MoneyInput name="price" step="0.01" min="0" value={form.price} onChange={onFieldChange} required placeholder="0.00" />
              </Field>
            </div>

            {previewPrice > 0 ? (
              <p className="m-0 rounded-rma bg-canvas px-4 py-3 text-sm text-ink-muted">
                One {form.unit.trim() || 'unit'} of {form.name.trim() || 'this mineral'} ={' '}
                <span className="font-semibold tabular-nums text-ink-heading">{formatRwf(previewPrice)}</span>
              </p>
            ) : null}
          </ModalBody>
          <ModalFooter>
            <button type="button" className={btn('secondary')} onClick={closeModal} disabled={saving}>Cancel</button>
            <button type="submit" className={btn('primary')} disabled={saving}>
              {saving ? <Spinner /> : <Icon name="tick" />}
              {saving ? 'Saving…' : editingMineral ? 'Save changes' : 'Add mineral'}
            </button>
          </ModalFooter>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        busy={deleting}
        title="Delete mineral?"
        message={
          deleteTarget ? (
            <>
              <span className="font-semibold text-ink-heading">{deleteTarget.name}</span> will be removed from the catalog. This cannot be undone.
            </>
          ) : ''
        }
        confirmLabel="Yes, delete"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => onDelete(deleteTarget)}
      />
    </>
  );
}
