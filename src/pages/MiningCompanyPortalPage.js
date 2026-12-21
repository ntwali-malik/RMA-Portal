import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { clearStoredToken } from '../auth/authStorage';
import { ApiError } from '../services/userService';
import {
  createProduction,
  deleteProduction,
  getMyCompany,
  listCompanyMinerals,
  listMyContributions,
  listMyProductions,
  updateProduction,
} from '../services/miningCompanyService';
import { formatRwf } from '../utils/currencyFormat';
import { getOwnLicenseAlerts, getMemberLicenseEntries, getLicenseDaysLeft, formatLicenseExpiryDate, formatLicenseExpiryStatus, licenseExpiryStatusClass } from '../utils/memberLicenseExpiry';
import { filterSupplyTransactions, formatPeriodLabel, formatSupplyDate, summarizeUmusanzuReport, txDateKey } from '../utils/supplyChainReport';
import { exportUmusanzuPdf } from '../utils/umusanzuPdf';
import './membersPage.css';
import './invoicePage.css';
import './traderInvoicesPage.css';
import './miningCompanyPortal.css';

/** @typedef {'overview'|'production'|'contributions'|'supply'} PortalView */

const VIEW_TEXT = {
  overview: { title: 'My company', subtitle: 'Your production, RMA contributions (Imisanzu) and supply at a glance.' },
  production: { title: 'Mining production', subtitle: 'Record the minerals your mine produces.' },
  contributions: { title: 'My Imisanzu', subtitle: 'RMA contributions recorded when you supplied minerals to traders.' },
  supply: { title: 'Supply tracking', subtitle: 'Where your minerals have been supplied, by mineral trader.' },
};

const EMPTY_FORM = { mineralId: '', productionDate: '', quantity: '', grade: '', siteName: '', notes: '' };

function todayIso() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function startOfYearIso() {
  return `${new Date().getFullYear()}-01-01`;
}

function formatQty(value) {
  const n = Number(value) || 0;
  return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

function errorMessage(err, fallback) {
  if (err instanceof ApiError) {
    const body = err.body;
    if (body && typeof body === 'object') {
      if (Array.isArray(body.errors) && body.errors.length) {
        return body.errors.map((e) => e.defaultMessage || e.message || String(e)).join(' ');
      }
      if (body.message) return String(body.message);
    }
    return err.message || fallback;
  }
  return err?.message || fallback;
}

/** "Cassiterite 1,200 kg · Coltan 300 kg" from a Map of mineral → quantity. */
function describeQuantities(byMineral, unitOf) {
  if (!byMineral.size) return '—';
  return Array.from(byMineral.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([mineral, qty]) => `${mineral} ${formatQty(qty)}${unitOf(mineral) ? ` ${unitOf(mineral)}` : ''}`)
    .join(' · ');
}

/**
 * Self-service screens for Mining Company users (role MCOMPANY).
 * @param {{ view?: PortalView, embedded?: boolean, user?: object|null }} props
 */
export default function MiningCompanyPortalPage({ view = 'overview', embedded = false, user = null }) {
  const navigate = useNavigate();
  const [company, setCompany] = useState(null);
  const [minerals, setMinerals] = useState([]);
  const [productions, setProductions] = useState([]);
  const [contributions, setContributions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const [dateFrom, setDateFrom] = useState(startOfYearIso);
  const [dateTo, setDateTo] = useState(todayIso);
  const [mineralFilter, setMineralFilter] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const me = await getMyCompany();
      setCompany(me);
      const [mineralRows, productionRows, contributionRows] = await Promise.all([
        listCompanyMinerals(),
        view === 'contributions' || view === 'supply' ? Promise.resolve(null) : listMyProductions(),
        view === 'production' ? Promise.resolve(null) : listMyContributions(),
      ]);
      setMinerals(Array.isArray(mineralRows) ? mineralRows : []);
      if (productionRows) setProductions(productionRows);
      if (contributionRows) setContributions(contributionRows);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearStoredToken();
        navigate('/login', { replace: true });
        return;
      }
      setError(errorMessage(err, 'Could not load your company data.'));
    } finally {
      setLoading(false);
    }
  }, [view, navigate]);

  useEffect(() => {
    load();
  }, [load]);

  const unitByMineral = useMemo(() => {
    const map = new Map();
    minerals.forEach((m) => map.set(String(m.name || ''), m.unit || ''));
    return map;
  }, [minerals]);
  const unitOf = useCallback((name) => unitByMineral.get(String(name || '')) || '', [unitByMineral]);

  const periodContributions = useMemo(
    () => filterSupplyTransactions(contributions, { dateFrom, dateTo, mineralId: mineralFilter }),
    [contributions, dateFrom, dateTo, mineralFilter],
  );
  const umusanzu = useMemo(() => summarizeUmusanzuReport(periodContributions), [periodContributions]);

  const supplyRows = useMemo(() => {
    const map = new Map();
    periodContributions.forEach((t) => {
      const key = t.buyerId != null ? `id:${t.buyerId}` : `name:${t.buyerName}`;
      if (!map.has(key)) {
        map.set(key, { key, traderName: t.buyerName || '—', deliveries: 0, totalAmount: 0, byMineral: new Map(), lastDate: '' });
      }
      const row = map.get(key);
      row.deliveries += 1;
      row.totalAmount += Number(t.totalAmount) || 0;
      const mineral = t.mineralName || '—';
      row.byMineral.set(mineral, (row.byMineral.get(mineral) || 0) + (Number(t.quantity) || 0));
      const d = txDateKey(t.transactionDate);
      if (d > row.lastDate) row.lastDate = d;
    });
    return Array.from(map.values()).sort((a, b) => b.totalAmount - a.totalAmount || b.deliveries - a.deliveries);
  }, [periodContributions]);

  const periodProductions = useMemo(
    () => productions.filter((p) => {
      const d = txDateKey(p.productionDate);
      if (dateFrom && d < dateFrom) return false;
      if (dateTo && d > dateTo) return false;
      if (mineralFilter && String(p.mineralId) !== String(mineralFilter)) return false;
      return true;
    }),
    [productions, dateFrom, dateTo, mineralFilter],
  );

  const productionByMineral = useMemo(() => {
    const map = new Map();
    periodProductions.forEach((p) => {
      const name = p.mineralName || '—';
      map.set(name, (map.get(name) || 0) + (Number(p.quantity) || 0));
    });
    return map;
  }, [periodProductions]);

  const suppliedByMineral = useMemo(() => {
    const map = new Map();
    periodContributions.forEach((t) => {
      const name = t.mineralName || '—';
      map.set(name, (map.get(name) || 0) + (Number(t.quantity) || 0));
    });
    return map;
  }, [periodContributions]);

  const licenseAlerts = useMemo(() => getOwnLicenseAlerts(company), [company]);

  function openCreate() {
    setEditing(null);
    setForm({ ...EMPTY_FORM, productionDate: todayIso() });
    setFormError('');
    setFormOpen(true);
  }

  function openEdit(row) {
    setEditing(row);
    setForm({
      mineralId: String(row.mineralId ?? ''),
      productionDate: txDateKey(row.productionDate),
      quantity: String(row.quantity ?? ''),
      grade: row.grade || '',
      siteName: row.siteName || '',
      notes: row.notes || '',
    });
    setFormError('');
    setFormOpen(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    if (!form.mineralId) { setFormError('Select a mineral.'); return; }
    if (!form.productionDate) { setFormError('Enter the production date.'); return; }
    if (form.productionDate > todayIso()) { setFormError('Production date cannot be in the future.'); return; }
    if (!(Number(form.quantity) > 0)) { setFormError('Quantity must be greater than zero.'); return; }
    const payload = {
      mineralId: Number(form.mineralId),
      productionDate: form.productionDate,
      quantity: Number(form.quantity),
      grade: form.grade.trim() || null,
      siteName: form.siteName.trim() || null,
      notes: form.notes.trim() || null,
    };
    setSaving(true);
    setFormError('');
    try {
      if (editing) {
        const saved = await updateProduction(editing.id, payload);
        setProductions((rows) => rows.map((r) => (r.id === saved.id ? saved : r)));
        setInfo('Production record updated.');
      } else {
        const saved = await createProduction(payload);
        setProductions((rows) => [saved, ...rows].sort((a, b) => String(b.productionDate).localeCompare(String(a.productionDate))));
        setInfo('Production recorded.');
      }
      setFormOpen(false);
    } catch (err) {
      setFormError(errorMessage(err, 'Could not save the production record.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(row) {
    const label = `${row.mineralName} · ${formatQty(row.quantity)} ${row.unit || ''} on ${formatSupplyDate(row.productionDate)}`;
    if (!window.confirm(`Delete this production record?\n\n${label}`)) return;
    try {
      await deleteProduction(row.id);
      setProductions((rows) => rows.filter((r) => r.id !== row.id));
      setInfo('Production record deleted.');
    } catch (err) {
      setError(errorMessage(err, 'Could not delete the production record.'));
    }
  }

  async function handleDownloadCertificate() {
    if (!company) return;
    setExporting(true);
    setError('');
    try {
      await exportUmusanzuPdf({
        miningCompany: company,
        dateFrom,
        dateTo,
        rows: umusanzu.rows,
        summary: umusanzu,
        generatedBy: {
          name: [user?.firstName, user?.lastName].filter(Boolean).join(' ') || company.representativeName,
          email: user?.email || company.email,
        },
        generatedAt: new Date(),
      });
    } catch (err) {
      setError(err?.message || 'Could not generate the UMUSANZU certificate.');
    } finally {
      setExporting(false);
    }
  }

  const text = VIEW_TEXT[view] || VIEW_TEXT.overview;
  const showPeriodFilters = view !== 'overview';

  const filters = showPeriodFilters ? (
    <section className="mc-filters" aria-label="Filters">
      <label>
        <span>From</span>
        <input type="date" value={dateFrom} max={dateTo || undefined} onChange={(e) => setDateFrom(e.target.value)} />
      </label>
      <label>
        <span>To</span>
        <input type="date" value={dateTo} min={dateFrom || undefined} onChange={(e) => setDateTo(e.target.value)} />
      </label>
      <label>
        <span>Mineral</span>
        <select value={mineralFilter} onChange={(e) => setMineralFilter(e.target.value)}>
          <option value="">All minerals</option>
          {minerals.map((m) => (
            <option key={m.id} value={m.id}>{m.name}</option>
          ))}
        </select>
      </label>
      <span className="mc-filters-period">{formatPeriodLabel(dateFrom, dateTo)}</span>
    </section>
  ) : null;

  return (
    <main className={`members-page trader-invoices-page mining-company-page${embedded ? ' members-embedded' : ''}`}>
      <div className="members-shell">
        {view === 'overview' && company ? null : (
        <header className="members-header mc-header">
          <div className="invoice-header-summary">
            <h2>{text.title}</h2>
            <p>{company?.companyName ? `${company.companyName} · ${text.subtitle}` : text.subtitle}</p>
          </div>
          {view === 'production' && company ? (
            <button type="button" className="btn-primary" onClick={openCreate}>Record production</button>
          ) : null}
          {view === 'contributions' && company ? (
            <button
              type="button"
              className="btn-primary"
              onClick={handleDownloadCertificate}
              disabled={exporting || umusanzu.rows.length === 0}
              title={umusanzu.rows.length === 0 ? 'No contributions in this period' : undefined}
            >
              {exporting ? 'Preparing PDF…' : 'Download UMUSANZU certificate'}
            </button>
          ) : null}
        </header>
        )}

        {error ? <p className="members-error" role="alert">{error}</p> : null}
        {info ? <p className="invoice-info" role="status">{info}</p> : null}

        {loading ? <p className="members-loading">Loading your company data…</p> : null}

        {!loading && company ? (
          <>
            {view !== 'overview' && licenseAlerts.map((alert) => (
              <div
                key={alert.kind}
                className={`license-alert mc-license-alert${alert.status === 'EXPIRED' ? ' license-alert--expired' : ''}`}
                role="alert"
              >
                <strong>{alert.status === 'EXPIRED' ? `${alert.label} expired` : `${alert.label} expiring soon`}</strong>
                <p>{alert.message} Please renew it and share the new licence with RMA.</p>
              </div>
            ))}

            {filters}

            {view === 'overview' ? (
              <OverviewView
                company={company}
                productions={productions}
                contributions={contributions}
                licenseAlerts={licenseAlerts}
                unitOf={unitOf}
                onNavigate={navigate}
              />
            ) : null}

            {view === 'production' ? (
              <>
                <section className="trader-invoice-stats">
                  <Stat label="Production records" value={periodProductions.length} />
                  <Stat label="Produced" value={describeQuantities(productionByMineral, unitOf)} small />
                  <Stat label="Supplied to traders" value={describeQuantities(suppliedByMineral, unitOf)} small />
                </section>
                <section className="members-table-card">
                  <div className="members-table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Mineral</th>
                          <th className="text-right">Quantity</th>
                          <th>Grade</th>
                          <th>Site / pit</th>
                          <th>Notes</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {periodProductions.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="members-empty">
                              No production recorded in this period. Use “Record production” to add your first entry.
                            </td>
                          </tr>
                        ) : periodProductions.map((p) => (
                          <tr key={p.id}>
                            <td data-label="Date">{formatSupplyDate(p.productionDate)}</td>
                            <td data-label="Mineral">{p.mineralName}</td>
                            <td data-label="Quantity" className="text-right">{formatQty(p.quantity)} {p.unit}</td>
                            <td data-label="Grade">{p.grade || '—'}</td>
                            <td data-label="Site / pit">{p.siteName || '—'}</td>
                            <td data-label="Notes" className="mc-notes">{p.notes || '—'}</td>
                            <td data-label="Actions" className="actions-cell">
                              <div className="trader-invoice-actions">
                                <button type="button" className="btn-secondary btn-sm" onClick={() => openEdit(p)}>Edit</button>
                                <button type="button" className="btn-secondary btn-sm mc-btn-danger" onClick={() => handleDelete(p)}>Delete</button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </>
            ) : null}

            {view === 'contributions' ? (
              <>
                <section className="trader-invoice-stats">
                  <Stat label="Deliveries recorded" value={umusanzu.transactionCount} />
                  <Stat label="Minerals supplied" value={describeQuantities(suppliedByMineral, unitOf)} small />
                  <Stat label="Contribution value" value={formatRwf(umusanzu.totalAmount)} />
                  <Stat label="Traders supplied" value={umusanzu.traderCount} />
                </section>
                <section className="members-table-card">
                  <div className="members-table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Mineral</th>
                          <th className="text-right">Quantity</th>
                          <th>Supplied to (trader)</th>
                          <th>Type</th>
                          <th className="text-right">Unit price</th>
                          <th className="text-right">Contribution</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {periodContributions.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="members-empty">
                              No contributions recorded for your company in this period.
                            </td>
                          </tr>
                        ) : periodContributions.map((t) => {
                          const local = String(t.saleType || '').toUpperCase() === 'LOCAL';
                          return (
                            <tr key={t.id}>
                              <td data-label="Date">{formatSupplyDate(t.transactionDate)}</td>
                              <td data-label="Mineral">{t.mineralName}</td>
                              <td data-label="Quantity" className="text-right">{formatQty(t.quantity)} {unitOf(t.mineralName)}</td>
                              <td data-label="Supplied to">{t.buyerName || '—'}</td>
                              <td data-label="Type">{local ? 'Local' : 'Standard'}</td>
                              <td data-label="Unit price" className="text-right">{local ? '—' : formatRwf(t.unitPrice)}</td>
                              <td data-label="Contribution" className="text-right">
                                <strong className="amount-value">{local ? '—' : formatRwf(t.totalAmount)}</strong>
                              </td>
                              <td data-label="Status">{String(t.status || '').replace(/_/g, ' ').toLowerCase() || '—'}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              </>
            ) : null}

            {view === 'supply' ? (
              <>
                <section className="trader-invoice-stats">
                  <Stat label="Traders supplied" value={supplyRows.length} />
                  <Stat label="Deliveries" value={periodContributions.length} />
                  <Stat label="Minerals supplied" value={describeQuantities(suppliedByMineral, unitOf)} small />
                </section>
                <section className="members-table-card">
                  <div className="members-table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Mineral trader</th>
                          <th className="text-right">Deliveries</th>
                          <th>Minerals and quantities</th>
                          <th className="text-right">Contribution value</th>
                          <th>Last delivery</th>
                        </tr>
                      </thead>
                      <tbody>
                        {supplyRows.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="members-empty">
                              No supplies recorded for your company in this period.
                            </td>
                          </tr>
                        ) : supplyRows.map((row) => (
                          <tr key={row.key}>
                            <td data-label="Mineral trader"><strong>{row.traderName}</strong></td>
                            <td data-label="Deliveries" className="text-right">{row.deliveries}</td>
                            <td data-label="Minerals">{describeQuantities(row.byMineral, unitOf)}</td>
                            <td data-label="Contribution value" className="text-right">{formatRwf(row.totalAmount)}</td>
                            <td data-label="Last delivery">{row.lastDate ? formatSupplyDate(row.lastDate) : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </>
            ) : null}
          </>
        ) : null}
      </div>

      {formOpen ? (
        <div className="invoice-modal-overlay" role="presentation" onClick={() => !saving && setFormOpen(false)}>
          <div
            className="invoice-modal mc-production-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="mc-production-title"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="invoice-modal-head">
              <h3 id="mc-production-title">{editing ? 'Edit production' : 'Record production'}</h3>
              <p>{company?.companyName}</p>
            </header>
            <form className="invoice-modal-form" onSubmit={handleSave}>
              {formError ? <p className="members-error" role="alert">{formError}</p> : null}
              <label>
                Mineral
                <select value={form.mineralId} onChange={(e) => setForm((f) => ({ ...f, mineralId: e.target.value }))} required>
                  <option value="">Select mineral</option>
                  {minerals.map((m) => (
                    <option key={m.id} value={m.id}>{m.name}{m.unit ? ` (${m.unit})` : ''}</option>
                  ))}
                </select>
              </label>
              <label>
                Production date
                <input
                  type="date"
                  max={todayIso()}
                  value={form.productionDate}
                  onChange={(e) => setForm((f) => ({ ...f, productionDate: e.target.value }))}
                  required
                />
              </label>
              <label>
                Quantity{form.mineralId ? ` (${minerals.find((m) => String(m.id) === form.mineralId)?.unit || 'units'})` : ''}
                <input
                  type="number"
                  min="0.0001"
                  step="any"
                  value={form.quantity}
                  onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))}
                  required
                />
              </label>
              <label>
                Grade (optional)
                <input
                  type="text"
                  maxLength={50}
                  placeholder="e.g. 65% Sn"
                  value={form.grade}
                  onChange={(e) => setForm((f) => ({ ...f, grade: e.target.value }))}
                />
              </label>
              <label>
                Site / pit (optional)
                <input
                  type="text"
                  maxLength={200}
                  value={form.siteName}
                  onChange={(e) => setForm((f) => ({ ...f, siteName: e.target.value }))}
                />
              </label>
              <label>
                Notes (optional)
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={form.notes}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                />
              </label>
              <div className="invoice-modal-actions">
                <button type="button" className="btn-secondary" onClick={() => setFormOpen(false)} disabled={saving}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={saving}>
                  {saving ? 'Saving…' : editing ? 'Save changes' : 'Record production'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </main>
  );
}

function Stat({ label, value, small = false }) {
  return (
    <div className="trader-invoice-stat">
      <span className="trader-invoice-stat-label">{label}</span>
      <span className={`trader-invoice-stat-value${small ? ' mc-stat-value--small' : ''}`}>{value}</span>
    </div>
  );
}


/* ---------- Overview (dashboard) ---------- */

const ICON_PATHS = {
  pickaxe: 'M14.5 4.5 19.5 9.5M3 21l9-9M12.5 6.5c2.5-2 6-2.5 8-1.5-1 2-.5 5.5-1.5 8M17.5 11.5c-2.5 1-6 1-8-.5',
  truck: 'M3 7h11v9H3zM14 10h4l3 3v3h-7M7.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM17.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z',
  coins: 'M12 3c4.4 0 8 1.3 8 3s-3.6 3-8 3-8-1.3-8-3 3.6-3 8-3ZM4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6',
  users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 7M22 21a7 7 0 0 0-4-6.3',
  plus: 'M12 5v14M5 12h14',
  receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3',
  route: 'M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM6 15V9a3 3 0 0 1 3-3h7M18 9v6a3 3 0 0 1-3 3H8',
  chevron: 'M9 6l6 6-6 6',
  alert: 'M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z',
  pin: 'M12 21s7-6.1 7-12a7 7 0 1 0-14 0c0 5.9 7 12 7 12ZM12 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  id: 'M3 5h18v14H3zM7 10h4M7 14h6M16 10h1',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 16 0',
  shield: 'M12 3 4 6v6c0 5 3.4 8.5 8 9 4.6-.5 8-4 8-9V6l-8-3ZM9 12l2 2 4-4',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
};

function Icon({ name, size = 18 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}

function initialsOf(name) {
  return String(name || '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('') || '—';
}

function KpiCard({ icon, tone = 'primary', label, value, hint, empty = false }) {
  return (
    <article className={`mc-kpi mc-kpi--${tone}`}>
      <div className="mc-kpi-head">
        <span className="mc-kpi-label">{label}</span>
        <span className="mc-kpi-icon"><Icon name={icon} /></span>
      </div>
      <div className={`mc-kpi-value${empty ? ' mc-kpi-value--empty' : ''}`}>{value}</div>
      {hint ? <p className="mc-kpi-hint">{hint}</p> : null}
    </article>
  );
}

/** Up to two "Mineral qty unit" lines, then "+N more". */
function QuantityList({ byMineral, unitOf }) {
  const entries = Array.from(byMineral.entries()).sort((a, b) => b[1] - a[1]);
  const shown = entries.slice(0, 2);
  return (
    <ul className="mc-kpi-qty">
      {shown.map(([mineral, qty]) => (
        <li key={mineral}>
          <strong>{formatQty(qty)}</strong>
          <span>{unitOf(mineral) || ''} {mineral}</span>
        </li>
      ))}
      {entries.length > 2 ? <li className="mc-kpi-more">+{entries.length - 2} more</li> : null}
    </ul>
  );
}

function OverviewView({ company, productions, contributions, licenseAlerts, unitOf, onNavigate }) {
  const year = new Date().getFullYear();
  const yearStart = `${year}-01-01`;

  const yearProductions = productions.filter((p) => txDateKey(p.productionDate) >= yearStart);
  const yearContributions = contributions.filter((t) => txDateKey(t.transactionDate) >= yearStart);
  const umusanzu = summarizeUmusanzuReport(yearContributions);

  const produced = new Map();
  yearProductions.forEach((p) => produced.set(p.mineralName || '—', (produced.get(p.mineralName || '—') || 0) + (Number(p.quantity) || 0)));
  const supplied = new Map();
  yearContributions.forEach((t) => supplied.set(t.mineralName || '—', (supplied.get(t.mineralName || '—') || 0) + (Number(t.quantity) || 0)));

  const mineralRows = Array.from(new Set([...produced.keys(), ...supplied.keys()]))
    .map((name) => ({ name, produced: produced.get(name) || 0, supplied: supplied.get(name) || 0 }))
    .sort((a, b) => Math.max(b.produced, b.supplied) - Math.max(a.produced, a.supplied));

  const licences = getMemberLicenseEntries(company);
  const location = [company.district, company.sector, company.cell, company.village].filter(Boolean).join(', ');
  const recent = contributions.slice(0, 6);

  const quickActions = [
    { icon: 'plus', title: 'Record production', text: 'Log minerals produced at your mine', to: '/my-production', primary: true },
    { icon: 'receipt', title: 'View my Imisanzu', text: 'Contributions and UMUSANZU certificate', to: '/my-contributions' },
    { icon: 'route', title: 'Track my supply', text: 'Where your minerals were delivered', to: '/my-supply' },
  ];

  return (
    <div className="mc-overview">
      {/* Company hero */}
      <section className="mc-hero">
        <div className="mc-hero-id">
          <div className="mc-hero-avatar" aria-hidden="true">{initialsOf(company.companyName)}</div>
          <div className="mc-hero-text">
            <span className="mc-eyebrow">Mining company · Overview {year}</span>
            <h2>{company.companyName}</h2>
            <ul className="mc-hero-meta">
              {company.tinNumber ? <li><Icon name="id" size={15} />TIN {company.tinNumber}</li> : null}
              {location ? <li><Icon name="pin" size={15} />{location}</li> : null}
              {company.representativeName ? <li><Icon name="user" size={15} />{company.representativeName}</li> : null}
            </ul>
          </div>
        </div>
        <div className="mc-hero-actions">
          <button type="button" className="mc-btn mc-btn--ghost" onClick={() => onNavigate('/my-contributions')}>
            <Icon name="receipt" size={16} />My Imisanzu
          </button>
          <button type="button" className="mc-btn mc-btn--solid" onClick={() => onNavigate('/my-production')}>
            <Icon name="plus" size={16} />Record production
          </button>
        </div>
      </section>

      {/* Licence alerts */}
      {licenseAlerts.map((alert) => {
        const expired = alert.status === 'EXPIRED';
        const days = getLicenseDaysLeft(alert.expiry);
        return (
          <div key={alert.kind} className={`mc-alert${expired ? ' mc-alert--danger' : ''}`} role="alert">
            <span className="mc-alert-icon"><Icon name="alert" size={20} /></span>
            <div className="mc-alert-body">
              <strong>{expired ? `${alert.label} expired` : `${alert.label} expiring soon`}</strong>
              <p>{alert.message} Please renew it and share the new licence with RMA.</p>
            </div>
            {days != null ? (
              <div className="mc-alert-days">
                <span>{Math.abs(days)}</span>
                <small>{expired ? 'days overdue' : 'days left'}</small>
              </div>
            ) : null}
          </div>
        );
      })}

      {/* KPIs */}
      <section className="mc-kpis" aria-label={`Key figures for ${year}`}>
        <KpiCard
          icon="pickaxe"
          label={`Produced in ${year}`}
          value={produced.size ? <QuantityList byMineral={produced} unitOf={unitOf} /> : 'No records'}
          empty={!produced.size}
          hint={`${yearProductions.length} production ${yearProductions.length === 1 ? 'entry' : 'entries'}`}
        />
        <KpiCard
          icon="truck"
          tone="blue"
          label={`Supplied in ${year}`}
          value={supplied.size ? <QuantityList byMineral={supplied} unitOf={unitOf} /> : 'No supplies'}
          empty={!supplied.size}
          hint={`${umusanzu.transactionCount} ${umusanzu.transactionCount === 1 ? 'delivery' : 'deliveries'} to traders`}
        />
        <KpiCard
          icon="coins"
          tone="amber"
          label={`Imisanzu value ${year}`}
          value={formatRwf(umusanzu.totalAmount)}
          hint="RMA contributions on your supplies"
        />
        <KpiCard
          icon="users"
          tone="violet"
          label="Traders supplied"
          value={umusanzu.traderCount}
          hint={`Unique mineral traders in ${year}`}
        />
      </section>

      <section className="mc-main-grid">
        <div className="mc-col">
          {/* Production vs supply */}
          <article className="mc-panel">
            <header className="mc-panel-head">
              <div>
                <h3>Production vs supply</h3>
                <p>By mineral, {year} to date</p>
              </div>
              <div className="mc-legend">
                <span><i className="mc-dot mc-dot--produced" />Produced</span>
                <span><i className="mc-dot mc-dot--supplied" />Supplied</span>
              </div>
            </header>
            {mineralRows.length === 0 ? (
              <EmptyState
                icon="chart"
                title="No activity yet this year"
                text="Record your first production to start tracking output against supply."
                action={{ label: 'Record production', onClick: () => onNavigate('/my-production') }}
              />
            ) : (
              <ul className="mc-bars">
                {mineralRows.map((row) => {
                  const max = Math.max(row.produced, row.supplied) || 1;
                  const unit = unitOf(row.name);
                  return (
                    <li key={row.name}>
                      <div className="mc-bars-label">
                        <strong>{row.name}</strong>
                        <span>{formatQty(row.supplied)} / {formatQty(row.produced)} {unit}</span>
                      </div>
                      <div className="mc-bars-track">
                        <span className="mc-bar mc-bar--produced" style={{ width: `${(row.produced / max) * 100}%` }} />
                      </div>
                      <div className="mc-bars-track">
                        <span className="mc-bar mc-bar--supplied" style={{ width: `${(row.supplied / max) * 100}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </article>

          {/* Latest deliveries */}
          <article className="mc-panel">
            <header className="mc-panel-head">
              <div>
                <h3>Latest deliveries</h3>
                <p>Most recent supplies to mineral traders</p>
              </div>
              {recent.length ? (
                <button type="button" className="mc-link" onClick={() => onNavigate('/my-supply')}>
                  View all <Icon name="chevron" size={14} />
                </button>
              ) : null}
            </header>
            {recent.length === 0 ? (
              <EmptyState
                icon="truck"
                title="No deliveries recorded yet"
                text="Deliveries appear here once a trader records minerals bought from your company."
              />
            ) : (
              <div className="mc-table-wrap">
                <table className="mc-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Mineral</th>
                      <th className="text-right">Quantity</th>
                      <th>Trader</th>
                      <th className="text-right">Imisanzu</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recent.map((t) => {
                      const local = String(t.saleType || '').toUpperCase() === 'LOCAL';
                      return (
                        <tr key={t.id}>
                          <td data-label="Date">{formatSupplyDate(t.transactionDate)}</td>
                          <td data-label="Mineral"><span className="mc-chip">{t.mineralName || '—'}</span></td>
                          <td data-label="Quantity" className="text-right">{formatQty(t.quantity)} {unitOf(t.mineralName)}</td>
                          <td data-label="Trader">{t.buyerName || '—'}</td>
                          <td data-label="Imisanzu" className="text-right mc-strong">{local ? '—' : formatRwf(t.totalAmount)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </article>
        </div>

        <aside className="mc-col">
          {/* Quick actions */}
          <article className="mc-panel">
            <header className="mc-panel-head"><h3>Quick actions</h3></header>
            <div className="mc-actions">
              {quickActions.map((a) => (
                <button
                  key={a.to}
                  type="button"
                  className={`mc-action${a.primary ? ' mc-action--primary' : ''}`}
                  onClick={() => onNavigate(a.to)}
                >
                  <span className="mc-action-icon"><Icon name={a.icon} /></span>
                  <span className="mc-action-text">
                    <strong>{a.title}</strong>
                    <small>{a.text}</small>
                  </span>
                  <span className="mc-action-chevron"><Icon name="chevron" size={16} /></span>
                </button>
              ))}
            </div>
          </article>

          {/* Company profile */}
          <article className="mc-panel">
            <header className="mc-panel-head"><h3>Company profile</h3></header>
            <dl className="mc-profile">
              <div><dt>Company</dt><dd>{company.companyName}</dd></div>
              <div><dt>TIN</dt><dd>{company.tinNumber || '—'}</dd></div>
              <div><dt>Location</dt><dd>{location || '—'}</dd></div>
              <div><dt>Representative</dt><dd>{company.representativeName || '—'}</dd></div>
            </dl>
            {licences.map((l) => {
              const days = getLicenseDaysLeft(l.expiry);
              return (
                <div key={l.kind} className={`mc-licence mc-licence--${String(l.status || '').toLowerCase()}`}>
                  <div className="mc-licence-top">
                    <span className="mc-licence-icon"><Icon name="shield" size={18} /></span>
                    <div className="mc-licence-text">
                      <strong>{l.label}</strong>
                      <span>{l.number || 'No number on file'}</span>
                    </div>
                    <span className={licenseExpiryStatusClass(l.status)}>{formatLicenseExpiryStatus(l.status)}</span>
                  </div>
                  <div className="mc-licence-foot">
                    <span>Expires {formatLicenseExpiryDate(l.expiry)}</span>
                    {days != null ? (
                      <span>{days < 0 ? `${-days} days overdue` : days === 0 ? 'Today' : `${days} days left`}</span>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </article>
        </aside>
      </section>
    </div>
  );
}

function EmptyState({ icon, title, text, action }) {
  return (
    <div className="mc-empty">
      <span className="mc-empty-icon"><Icon name={icon} size={22} /></span>
      <strong>{title}</strong>
      <p>{text}</p>
      {action ? (
        <button type="button" className="mc-btn mc-btn--soft" onClick={action.onClick}>{action.label}</button>
      ) : null}
    </div>
  );
}
