import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AUTH_LOGO_HEIGHT, AUTH_LOGO_LIGHT_SRC, AUTH_LOGO_WIDTH } from '../auth/authLogo';
import { clearStoredToken, isPendingOtp } from '../auth/authStorage';
import {
  canAccessReportsFor,
  canAccessFieldVisitsFor,
  canAccessEnvironmentalInspectionsFor,
  canAccessMiningIncidentsFor,
  canViewAreaMiningIncidentsFor,
  canAccessRecoveryCasesFor,
  canRecordFieldVisitsFor,
  canRecordEnvironmentalInspectionsFor,
  canRecordMiningIncidentsFor,
  canRecordRecoveryCasesFor,
  canAccessVouchersFor,
  canCreateMembersFor,
  canLoadReportCatalogFor,
  canViewFieldVisitReportsFor,
  canViewEnvironmentalInspectionReportsFor,
  canViewMiningIncidentReportsFor,
  canViewRecoveryCaseReportsFor,
  canAccessWeeklyReportsFor,
  canViewAllWeeklyReportsFor,
  canAccessTravelClearanceFor,
  canReviewTravelClearancesFor,
  canAccessLeaveClearanceFor,
  canReviewLeaveClearancesFor,
  canReviewStaffReportsFor,
  canManageExpensesFor,
  canManageEmployeesFor,
  canManagePettyCashFor,
  isAdminRole,
  canManageInvoicesFor,
  canManageMineralTransactionsFor,
  canRecordMineralContributionsFor,
  canManageUsersFor,
  canMutateMemberFor,
  canViewMembersFor,
  canViewMineralTransactionsFor,
  canViewOwnInvoicesFor,
  canViewReportInvoicesFor,
  viewsOwnExpensesOnlyFor,
  getCurrentRole,
  isGeologistStaffUser,
  isEnvironmentalistStaffUser,
  isEnvironmentalCoordinatorStaffUser,
  isMineEngineerStaffUser,
  isRecoveryOfficerStaffUser,
  normalizeRole,
  syncRoleFromUser,
} from '../auth/authSession';
import { formatRoleLabel } from '../utils/reportExport';
import { ES_LABEL, formatExpenseStatusLabel } from '../utils/roleLabels';
import { ApiError, getCurrentUser } from '../services/userService';
import { listMembers } from '../services/memberService';
import { listMinerals } from '../services/mineralService';
import { listMineralTransactions } from '../services/mineralTransactionService';
import { listVouchers } from '../services/voucherService';
import { listExpenses } from '../services/expenseService';
import { listFieldVisits } from '../services/fieldVisitService';
import { listEnvironmentalInspections } from '../services/environmentalInspectionService';
import { listMiningIncidents } from '../services/miningIncidentService';
import { listRecoveryCases } from '../services/recoveryCaseService';
import { listInvoices, listMyInvoices } from '../services/invoiceService';
import { findMineralTraderMemberByEmail, filterTransactionsForTrader } from '../utils/traderMember';
import { getAuthErrorMessage } from '../auth/authErrors';
import { formatCompactRwf, formatRwf } from '../utils/currencyFormat';
import { memberHasRole } from '../utils/memberRoles';
import { sumMonthlySupplierSupply } from '../utils/supplyChainReport';
import MembersPage from './MembersPage';
import MineralsPage from './MineralsPage';
import VouchersPage from './VouchersPage';
import ExpensesPage from './ExpensesPage';
import PettyCashPage from './PettyCashPage';
import EmployeesPage from './EmployeesPage';
import MineralTransactionsPage from './MineralTransactionsPage';
import UsersPage from './UsersPage';
import InvoicePage from './InvoicePage';
import TraderInvoicesPage from './TraderInvoicesPage';
import ReportsPage from './ReportsPage';
import FieldVisitsPage from './FieldVisitsPage';
import EnvironmentalInspectionsPage from './EnvironmentalInspectionsPage';
import MiningIncidentsPage from './MiningIncidentsPage';
import RecoveryCasesPage from './RecoveryCasesPage';
import WeeklyReportsPage from './WeeklyReportsPage';
import TravelClearancePage from './TravelClearancePage';
import LeaveClearancePage from './LeaveClearancePage';
import './dashboard.css';
import './chairmanDashboard.css';
import './reportsPage.css';
import { formatGps } from '../utils/deviceGps';
import { formatLocationPath } from '../services/locationService';
import { incidentTypeLabel, severityLabel, formatMiningIncidentLocation, formatPersonNamesList, investigationStatusLabel } from '../utils/miningIncidentFormat';
import { recoveryStatusLabel, recoveryTypeLabel } from '../utils/recoveryCaseFormat';
import { RMA_THEME_COLORS as TC } from '../themeColors';
import { chairmanApprovalThresholdLabel, requiresChairmanApproval } from '../utils/expenseApproval';

const USER_ADMIN_PATHS = new Set(['/users']);
const OPERATIONS_CATALOG_PATHS = new Set(['/members', '/minerals']);
const INVOICE_PATHS = new Set(['/invoices']);
const TRADER_INVOICE_PATHS = new Set(['/my-invoices']);
const MINERAL_TRANSACTION_PATHS = new Set(['/mineral-transactions']);
const EMPLOYEE_PATHS = new Set(['/employees']);
const EXPENSE_REQUEST_PATHS = new Set(['/expenses', '/expense-requests']);
const FINANCE_OR_ADMIN_ONLY_PATHS = new Set(['/expense-requests', '/expenses', '/employees', '/petty-cash']);
const PETTY_CASH_PATHS = new Set(['/petty-cash']);
const REPORT_PATHS = new Set(['/reports']);
const FIELD_VISIT_PATHS = new Set(['/field-visits']);
const ENV_INSPECTION_PATHS = new Set(['/environmental-inspections']);
const MINING_INCIDENT_PATHS = new Set(['/mining-incidents']);
const RECOVERY_CASE_PATHS = new Set(['/recovery-cases']);
const WEEKLY_REPORT_PATHS = new Set(['/weekly-reports']);
const TRAVEL_CLEARANCE_PATHS = new Set(['/travel-clearance']);
const LEAVE_CLEARANCE_PATHS = new Set(['/leave-clearance']);

/* ── tiny SVG icon helper ── */
function Ic({ d, size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

/* ── nav items ── */
const NAV_GROUPS = [
  {
    label: 'Operations',
    items: [
      { label: 'Dashboard', path: '/dashboard', d: 'M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z M9 22V12h6v10' },
      { label: 'Members', path: '/members', d: 'M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2 M9 11a4 4 0 100-8 4 4 0 000 8 M23 21v-2a4 4 0 00-3-3.87 M16 3.13a4 4 0 010 7.75' },
      { label: 'Minerals', path: '/minerals', d: 'M12 2l8 4.5v9L12 22l-8-4.5v-9L12 2z M12 8v8 M8 10l8 4' },
      { label: 'RMA Contribution', path: '/mineral-transactions', d: 'M5 12h14M12 5l7 7-7 7 M12 19l-7-7 7-7' },
    ],
  },
  {
    label: 'Finance',
    items: [
      { label: 'Expense Requests', path: '/expense-requests', d: 'M3 10h18 M7 15h1m4 0h1 M3 6h18a1 1 0 011 1v10a1 1 0 01-1 1H3a1 1 0 01-1-1V7a1 1 0 011-1z' },
      { label: 'Daily Expenses', path: '/petty-cash', d: 'M2 17h20M6 17V9l3-2 4 2 5-3v11M9 9V6l3-2 3 2v3' },
      { label: 'Employees', path: '/employees', d: 'M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2 M9 11a4 4 0 100-8 4 4 0 000 8 M23 21v-2a4 4 0 00-3-3.87 M16 3.13a4 4 0 010 7.75' },
      { label: 'Monthly Invoices', path: '/invoices', d: 'M9 12h6m-6 4h6M9 8h6m-9 8h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2z M16 2v4M8 2v4' },
      { label: 'My Invoices', path: '/my-invoices', d: 'M9 12h6m-6 4h6M9 8h6m-9 8h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2z M16 2v4M8 2v4' },
      { label: 'Reports', path: '/reports', d: 'M4 19h16M7 16V8m5 8V5m5 11v-6' },
    ],
  },
  {
    label: 'Staff',
    items: [
      { label: 'Weekly reports', path: '/weekly-reports', d: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2z M9 14h6M9 18h4' },
      { label: 'Travel clearance', path: '/travel-clearance', d: 'M3 7h18M5 7V5a2 2 0 012-2h10a2 2 0 012 2v2M7 11h10M9 15h6M10 19h4M12 3v4' },
      { label: 'Leave clearance', path: '/leave-clearance', d: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2z M9 14h6M9 18h4' },
    ],
  },
  {
    label: 'Field work',
    items: [
      { label: 'Field visits', path: '/field-visits', d: 'M12 2a7 7 0 00-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 00-7-7z M12 11a2 2 0 100-4 2 2 0 000 4' },
      { label: 'Environmental inspections', path: '/environmental-inspections', d: 'M3 6h18v12H3z M7 10h4 M7 14h8 M15 10h2' },
      { label: 'Mining incidents', path: '/mining-incidents', d: 'M12 9v4m0 4h.01M5.07 19h13.86a2 2 0 001.74-3L13.74 5a2 2 0 00-3.48 0L3.33 16a2 2 0 001.74 3z' },
      { label: 'Recovery cases', path: '/recovery-cases', d: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4' },
    ],
  },
  {
    label: 'System',
    items: [
      { label: 'Users', path: '/users', d: 'M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2 M12 11a4 4 0 100-8 4 4 0 000 8' },
    ],
  },
];

function navGroupContainsPath(group, pathname) {
  return group.items.some((item) => {
    if (!item.path) return false;
    if (item.path === '/dashboard' && pathname === '/home') return true;
    return pathname === item.path;
  });
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const KPI_PATH_LABELS = {
  '/members': 'members',
  '/minerals': 'minerals catalog',
  '/expense-requests': 'expense requests',
};
const DONUT_COLORS = ['#1f8f77', '#4fb88d', '#d9b13f', '#7f8fe0', '#6ba8e8'];
const PERIOD_OPTIONS = Array.from({ length: 12 }, (_, idx) => {
  const d = new Date();
  d.setMonth(d.getMonth() - idx);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return {
    value: `${y}-${m}`,
    label: d.toLocaleString(undefined, { month: 'short', year: 'numeric' }),
  };
});

/** @param {string} value - YYYY-MM */
function periodFromValue(value) {
  const v = value || PERIOD_OPTIONS[0]?.value || '';
  const [yearStr, monthStr] = v.split('-');
  const year = Number(yearStr) || new Date().getFullYear();
  const monthIndex = Number(monthStr) - 1;
  const monthNum = String(monthStr || '01').padStart(2, '0');
  const safeMonthIndex = monthIndex >= 0 && monthIndex <= 11 ? monthIndex : 0;
  const lastDay = new Date(year, safeMonthIndex + 1, 0).getDate();
  const opt = PERIOD_OPTIONS.find((o) => o.value === v);
  const parsed = new Date(`${yearStr}-${monthNum}-01T12:00:00`);
  const label = opt?.label
    || (Number.isNaN(parsed.getTime())
      ? v
      : parsed.toLocaleString(undefined, { month: 'short', year: 'numeric' }));
  return {
    value: v,
    label,
    year,
    monthIndex: safeMonthIndex,
    monthPrefix: `${yearStr}-${monthNum}`,
    dateFrom: `${yearStr}-${monthNum}-01`,
    dateTo: `${yearStr}-${monthNum}-${String(lastDay).padStart(2, '0')}`,
  };
}

function sumMonthlyMineralSales(transactions, year) {
  const months = Array(12).fill(0);
  for (const t of transactions || []) {
    const td = t.transactionDate;
    if (!td || typeof td !== 'string') continue;
    const y = Number(td.slice(0, 4));
    const m = Number(td.slice(5, 7)) - 1;
    if (y !== year || m < 0 || m > 11) continue;
    const amt = Number(t.totalAmount);
    if (Number.isFinite(amt)) months[m] += amt;
  }
  return months;
}

function formatSupplierQty(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '0';
  return v.toLocaleString('en-RW', { maximumFractionDigits: 2 });
}

const CHART_Y_TICKS = [0, 0.25, 0.5, 0.75, 1];

function niceChartMax(value) {
  if (value <= 0) return 1000;
  const padded = value * 1.12;
  const mag = 10 ** Math.floor(Math.log10(padded));
  const norm = padded / mag;
  let niceNorm = 10;
  if (norm <= 1) niceNorm = 1;
  else if (norm <= 2) niceNorm = 2;
  else if (norm <= 2.5) niceNorm = 2.5;
  else if (norm <= 5) niceNorm = 5;
  return niceNorm * mag;
}

function formatChartAxisRwf(value) {
  const n = Number(value) || 0;
  return formatRwf(n, { maximumFractionDigits: 0, minimumFractionDigits: 0 });
}

/** @param {(value: number) => string} formatLabel */
function chartLeftPad(formatLabel, maxValue) {
  const labels = CHART_Y_TICKS.map((t) => formatLabel(maxValue * t));
  const longestLen = Math.max(...labels.map((label) => label.length), 3);
  return Math.max(76, Math.min(112, Math.ceil(longestLen * 5.6) + 20));
}

function chartViewBox(W, H, leftPad = 8) {
  return `${-leftPad} 0 ${W + leftPad} ${H}`;
}

function monthYearLabel(monthIndex, year) {
  const d = new Date(year, monthIndex, 1);
  return d.toLocaleString(undefined, { month: 'short', year: 'numeric' });
}

function yearTotalMetricLabel(year) {
  return `Total in ${year}`;
}

/** @param {{ monthlyTotals: number[]; year: number; highlightMonthIndex?: number }} props */
function SupplierDeliveryLineChart({ monthlyTotals, year, highlightMonthIndex = 0 }) {
  const [hoverIndex, setHoverIndex] = useState(null);
  const W = 640;
  const H = 240;
  const right = 20;
  const top = 20;
  const bottom = 42;
  const focusMonth = highlightMonthIndex >= 0 && highlightMonthIndex <= 11 ? highlightMonthIndex : 0;
  const data = monthlyTotals.length === 12 ? monthlyTotals : Array(12).fill(0);
  const rawMax = Math.max(...data, 0);
  const maxValue = niceChartMax(rawMax);
  const left = chartLeftPad(formatSupplierQty, maxValue);
  const plotWidth = W - left - right;
  const plotHeight = H - top - bottom;
  const stepX = plotWidth / (data.length - 1);
  const ticks = CHART_Y_TICKS;
  const points = data.map((v, i) => ({
    x: left + i * stepX,
    y: top + plotHeight - (v / maxValue) * plotHeight,
    value: v,
    month: MONTHS[i],
    idx: i,
  }));
  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
    .join(' ');
  const areaPath = [
    `M ${points[0].x.toFixed(2)} ${(top + plotHeight).toFixed(2)}`,
    ...points.map((p) => `L ${p.x.toFixed(2)} ${p.y.toFixed(2)}`),
    `L ${points[points.length - 1].x.toFixed(2)} ${(top + plotHeight).toFixed(2)}`,
    'Z',
  ].join(' ');
  const peakPoint = points.reduce((best, p) => (p.value > best.value ? p : best), points[0]);
  const activePoint = hoverIndex != null ? points[hoverIndex] : null;
  const clearHover = () => setHoverIndex(null);

  return (
    <div className="dash-line-chart-stage" onMouseLeave={clearHover}>
      <svg viewBox={chartViewBox(W, H)} className="sales-chart-svg" role="img" aria-label={`Mining company deliveries by month for ${year}`}>
        <defs>
          <linearGradient id="deliveryAreaFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#22a17f" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#22a17f" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {ticks.map((t) => {
          const y = top + (1 - t) * plotHeight;
          const value = maxValue * t;
          return (
            <g key={`tick-${t}`}>
              <line x1={left} y1={y} x2={W - right} y2={y} stroke="#f0eeea" strokeWidth="1" />
              <text x={left - 10} y={y + 3} textAnchor="end" className="sales-chart-y-label">
                {formatSupplierQty(value)}
              </text>
            </g>
          );
        })}

        {activePoint ? (
          <line
            x1={activePoint.x}
            y1={top}
            x2={activePoint.x}
            y2={top + plotHeight}
            className="dash-line-chart-hover-line"
          />
        ) : null}

        <path d={areaPath} className="sales-chart-area" fill="url(#deliveryAreaFill)" />
        <path d={linePath} className="sales-chart-line" />

        {points.map((p) => {
          const isHover = p.idx === hoverIndex;
          const isFocus = p.idx === focusMonth;
          const isPeak = p.idx === peakPoint.idx && peakPoint.value > 0;
          return (
            <g key={`pt-${p.month}`}>
              <circle
                cx={p.x}
                cy={p.y}
                r={isHover ? 6 : (isFocus ? 4.3 : 3.1)}
                className={`sales-chart-point${isFocus ? ' is-current' : ''}${isPeak ? ' is-peak' : ''}${isHover ? ' is-hover' : ''}`}
              />
              <text
                x={p.x}
                y={H - 12}
                textAnchor="middle"
                className={`sales-chart-x-label${isHover || isFocus ? ' is-focus' : ''}`}
              >
                {p.month}
              </text>
            </g>
          );
        })}

        {points.map((p) => (
          <circle
            key={`hit-${p.month}`}
            cx={p.x}
            cy={p.y}
            r={18}
            fill="transparent"
            className="dash-line-chart-hit"
            onMouseEnter={() => setHoverIndex(p.idx)}
            onFocus={() => setHoverIndex(p.idx)}
            onBlur={clearHover}
            tabIndex={0}
            role="button"
            aria-label={`${monthYearLabel(p.idx, year)}: ${formatSupplierQty(p.value)} kg`}
          />
        ))}
      </svg>

      {activePoint ? (
        <div
          className="dash-line-chart-tooltip is-visible"
          style={{
            left: `${((activePoint.x / W) * 100).toFixed(2)}%`,
            top: `${((activePoint.y / H) * 100).toFixed(2)}%`,
          }}
          role="status"
        >
          <strong>{monthYearLabel(activePoint.idx, year)}</strong>
          <span>{formatSupplierQty(activePoint.value)} kg</span>
        </div>
      ) : null}
    </div>
  );
}

function sumMonthlyExpenses(expenses, year) {
  const months = Array(12).fill(0);
  for (const e of expenses || []) {
    const d = e.expenseDate || e.createdAt;
    if (!d || typeof d !== 'string') continue;
    const y = Number(d.slice(0, 4));
    const m = Number(d.slice(5, 7)) - 1;
    if (y !== year || m < 0 || m > 11) continue;
    const amt = Number(e.amount);
    if (Number.isFinite(amt)) months[m] += amt;
  }
  return months;
}

function greetingForHour() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

function formatSyncedAt(d) {
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return null;
  try {
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return d.toISOString();
  }
}

function formatExpenseStatus(status) {
  return formatExpenseStatusLabel(status);
}

function formatExpenseFeedback(expense) {
  const status = String(expense?.status || '').toUpperCase();
  if (status === 'REJECTED') {
    return expense?.rejectionReason
      ? `Rejected: ${expense.rejectionReason}`
      : 'Rejected by reviewer';
  }
  if (status === 'PENDING_FINANCE') return 'Awaiting Finance review';
  if (status === 'PENDING_EXSEC') {
    return expense?.financeApproverName
      ? `Finance approved by ${expense.financeApproverName}; awaiting ${ES_LABEL}`
      : `Awaiting ${ES_LABEL} review`;
  }
  if (status === 'PENDING_CHAIRMAN') {
    return expense?.exsecApproverName
      ? `${ES_LABEL} approved by ${expense.exsecApproverName}; awaiting Chairman`
      : 'Awaiting Chairman approval';
  }
  if (status === 'APPROVED') {
    const approver = expense?.chairmanApproverName || expense?.exsecApproverName || expense?.financeApproverName;
    if (expense?.paid) {
      return expense?.paidAt
        ? `Paid on ${String(expense.paidAt).slice(0, 10)}`
        : 'Paid';
    }
    return approver ? `Approved by ${approver}` : 'Approved';
  }
  return 'Under review';
}

/** @param {{ monthlyTotals: number[]; year: number }} props */
function SalesMonthlyChart({ monthlyTotals, year }) {
  const [hoverIndex, setHoverIndex] = useState(null);
  const W = 640;
  const H = 240;
  const right = 20;
  const top = 20;
  const bottom = 42;
  const currentMonth = new Date().getMonth();
  const data = monthlyTotals.length === 12 ? monthlyTotals : Array(12).fill(0);
  const rawMax = Math.max(...data, 0);
  const maxValue = niceChartMax(rawMax);
  const left = chartLeftPad(formatChartAxisRwf, maxValue);
  const plotWidth = W - left - right;
  const plotHeight = H - top - bottom;
  const stepX = plotWidth / (data.length - 1);
  const ticks = CHART_Y_TICKS;
  const points = data.map((v, i) => ({
    x: left + i * stepX,
    y: top + plotHeight - (v / maxValue) * plotHeight,
    value: v,
    month: MONTHS[i],
    idx: i,
  }));
  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
    .join(' ');
  const areaPath = [
    `M ${points[0].x.toFixed(2)} ${(top + plotHeight).toFixed(2)}`,
    ...points.map((p) => `L ${p.x.toFixed(2)} ${p.y.toFixed(2)}`),
    `L ${points[points.length - 1].x.toFixed(2)} ${(top + plotHeight).toFixed(2)}`,
    'Z',
  ].join(' ');
  const peakPoint = points.reduce((best, p) => (p.value > best.value ? p : best), points[0]);
  const activePoint = hoverIndex != null ? points[hoverIndex] : null;
  const clearHover = () => setHoverIndex(null);

  return (
    <div className="dash-line-chart-stage" onMouseLeave={clearHover}>
      <svg viewBox={chartViewBox(W, H)} className="sales-chart-svg" role="img" aria-label={`RMA contributions by month for ${year}`}>
        <defs>
          <linearGradient id="salesAreaFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#22a17f" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#22a17f" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {ticks.map((t) => {
          const y = top + (1 - t) * plotHeight;
          const value = maxValue * t;
          return (
            <g key={`tick-${t}`}>
              <line x1={left} y1={y} x2={W - right} y2={y} stroke="#f0eeea" strokeWidth="1" />
              <text x={left - 10} y={y + 3} textAnchor="end" className="sales-chart-y-label">
                {formatChartAxisRwf(value)}
              </text>
            </g>
          );
        })}

        {activePoint ? (
          <line
            x1={activePoint.x}
            y1={top}
            x2={activePoint.x}
            y2={top + plotHeight}
            className="dash-line-chart-hover-line"
          />
        ) : null}

        <path d={areaPath} className="sales-chart-area" />
        <path d={linePath} className="sales-chart-line" />

        {points.map((p) => {
          const isHover = p.idx === hoverIndex;
          const isCurrent = p.idx === currentMonth;
          const isPeak = p.idx === peakPoint.idx && peakPoint.value > 0;
          return (
            <g key={`pt-${p.month}`}>
              <circle
                cx={p.x}
                cy={p.y}
                r={isHover ? 6 : (isCurrent ? 4.3 : 3.1)}
                className={`sales-chart-point${isCurrent ? ' is-current' : ''}${isPeak ? ' is-peak' : ''}${isHover ? ' is-hover' : ''}`}
              />
              <text
                x={p.x}
                y={H - 12}
                textAnchor="middle"
                className={`sales-chart-x-label${isHover || isCurrent ? ' is-focus' : ''}`}
              >
                {p.month}
              </text>
            </g>
          );
        })}

        {points.map((p) => (
          <circle
            key={`hit-${p.month}`}
            cx={p.x}
            cy={p.y}
            r={18}
            fill="transparent"
            className="dash-line-chart-hit"
            onMouseEnter={() => setHoverIndex(p.idx)}
            onFocus={() => setHoverIndex(p.idx)}
            onBlur={clearHover}
            tabIndex={0}
            role="button"
            aria-label={`${monthYearLabel(p.idx, year)}: ${formatChartAxisRwf(p.value)}`}
          />
        ))}
      </svg>

      {activePoint ? (
        <div
          className="dash-line-chart-tooltip is-visible"
          style={{
            left: `${((activePoint.x / W) * 100).toFixed(2)}%`,
            top: `${((activePoint.y / H) * 100).toFixed(2)}%`,
          }}
          role="status"
        >
          <strong>{monthYearLabel(activePoint.idx, year)}</strong>
          <span>{formatChartAxisRwf(activePoint.value)}</span>
        </div>
      ) : null}
    </div>
  );
}

/** @param {{ monthlyTotals: number[]; year: number }} props */
function ExpenseMonthlyChart({ monthlyTotals, year }) {
  const W = 640;
  const H = 240;
  const right = 20;
  const top = 20;
  const bottom = 42;
  const currentMonth = new Date().getMonth();
  const data = monthlyTotals.length === 12 ? monthlyTotals : Array(12).fill(0);
  const rawMax = Math.max(...data, 0);
  const maxValue = niceChartMax(rawMax);
  const left = chartLeftPad(formatChartAxisRwf, maxValue);
  const plotWidth = W - left - right;
  const plotHeight = H - top - bottom;
  const stepX = plotWidth / data.length;
  const barWidth = Math.max(14, stepX - 10);
  const ticks = CHART_Y_TICKS;

  return (
    <svg viewBox={chartViewBox(W, H)} className="expenses-chart-svg" role="img" aria-label={`Monthly expenses for ${year}`}>
      {ticks.map((t) => {
        const y = top + (1 - t) * plotHeight;
        const value = maxValue * t;
        return (
          <g key={`tick-${t}`}>
            <line x1={left} y1={y} x2={W - right} y2={y} stroke="#f0eeea" strokeWidth="1" />
            <text x={left - 10} y={y + 3} textAnchor="end" className="expenses-chart-y-label">
              {formatChartAxisRwf(value)}
            </text>
          </g>
        );
      })}

      {data.map((v, i) => {
        const h = (v / maxValue) * plotHeight;
        const x = left + i * stepX + (stepX - barWidth) / 2;
        const y = top + plotHeight - h;
        return (
          <g key={`bar-${MONTHS[i]}`}>
            <rect
              x={x}
              y={y}
              width={barWidth}
              height={Math.max(2, h)}
              rx={4}
              className={`expenses-chart-bar${i === currentMonth ? ' is-current' : ''}`}
            />
            <text x={x + barWidth / 2} y={H - 12} textAnchor="middle" className="expenses-chart-x-label">
              {MONTHS[i]}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** @param {{ rows: { name: string; count: number }[]; emptyMessage?: string; valueLabel?: string }} props */
function CompanyMetricBarChart({ rows, emptyMessage, valueLabel = 'count' }) {
  if (!rows.length) {
    return (
      <p className="mine-incident-chart-empty">
        {emptyMessage || 'No data to chart yet.'}
      </p>
    );
  }
  const max = Math.max(...rows.map((r) => r.count), 1);
  return (
    <div className="mine-incident-bar-chart" role="img" aria-label="Companies ranked by metric">
      {rows.map((row) => (
        <div key={row.name} className="mine-incident-bar-row">
          <span className="mine-incident-bar-label" title={row.name}>{row.name}</span>
          <div className="mine-incident-bar-track">
            <div className="mine-incident-bar-fill recovery-case-bar-fill" style={{ width: `${(row.count / max) * 100}%` }} />
          </div>
          <span className="mine-incident-bar-count">{valueLabel === 'rwf' ? formatCompactRwf(row.count) : row.count}</span>
        </div>
      ))}
    </div>
  );
}

/** @param {{ rows: { name: string; count: number }[]; emptyMessage?: string }} props */
function EnvironmentalSiteChart({ rows, emptyMessage }) {
  if (!rows.length) {
    return (
      <p className="mine-incident-chart-empty">
        {emptyMessage || 'No inspection data to chart yet. Counts appear once environmentalists record site visits.'}
      </p>
    );
  }
  const max = Math.max(...rows.map((r) => r.count), 1);
  return (
    <div className="mine-incident-bar-chart" role="img" aria-label="Mining sites ranked by environmental inspections">
      {rows.map((row) => (
        <div key={row.name} className="mine-incident-bar-row">
          <span className="mine-incident-bar-label" title={row.name}>{row.name}</span>
          <div className="mine-incident-bar-track">
            <div className="mine-incident-bar-fill env-inspection-bar-fill" style={{ width: `${(row.count / max) * 100}%` }} />
          </div>
          <span className="mine-incident-bar-count">{row.count}</span>
        </div>
      ))}
    </div>
  );
}

/** @param {{ monthlyTotals: number[]; year: number }} props */
function InspectionMonthlyChart({ monthlyTotals, year }) {
  const W = 640;
  const H = 220;
  const right = 20;
  const top = 20;
  const bottom = 42;
  const currentMonth = new Date().getMonth();
  const data = monthlyTotals.length === 12 ? monthlyTotals : Array(12).fill(0);
  const rawMax = Math.max(...data, 0);
  const maxValue = Math.max(rawMax, 1);
  const left = 36;
  const plotWidth = W - left - right;
  const plotHeight = H - top - bottom;
  const stepX = plotWidth / data.length;
  const barWidth = Math.max(14, stepX - 10);

  return (
    <svg viewBox={chartViewBox(W, H)} className="env-inspection-monthly-chart" role="img" aria-label={`Environmental inspections by month for ${year}`}>
      {data.map((v, i) => {
        const h = (v / maxValue) * plotHeight;
        const x = left + i * stepX + (stepX - barWidth) / 2;
        const y = top + plotHeight - h;
        return (
          <g key={`env-bar-${MONTHS[i]}`}>
            <rect
              x={x}
              y={y}
              width={barWidth}
              height={Math.max(2, h)}
              rx={4}
              className={`env-inspection-monthly-bar${i === currentMonth ? ' is-current' : ''}`}
            />
            <text x={x + barWidth / 2} y={H - 12} textAnchor="middle" className="env-inspection-monthly-x">
              {MONTHS[i]}
            </text>
            {v > 0 ? (
              <text x={x + barWidth / 2} y={y - 6} textAnchor="middle" className="env-inspection-monthly-value">
                {v}
              </text>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}

/** @param {{ rows: { name: string; count: number }[]; emptyMessage?: string }} props */
function IncidentCompanyChart({ rows, emptyMessage }) {
  if (!rows.length) {
    return (
      <p className="mine-incident-chart-empty">
        {emptyMessage || 'No incident data to chart yet. Report incidents to see company rankings.'}
      </p>
    );
  }
  const max = Math.max(...rows.map((r) => r.count), 1);
  return (
    <div className="mine-incident-bar-chart" role="img" aria-label="Mining companies ranked by reported incidents">
      {rows.map((row) => (
        <div key={row.name} className="mine-incident-bar-row">
          <span className="mine-incident-bar-label" title={row.name}>{row.name}</span>
          <div className="mine-incident-bar-track">
            <div className="mine-incident-bar-fill" style={{ width: `${(row.count / max) * 100}%` }} />
          </div>
          <span className="mine-incident-bar-count">{row.count}</span>
        </div>
      ))}
    </div>
  );
}

/* ── main component ── */
export default function RmaDashboard() {
  const navigate = useNavigate();
  const location = useLocation();
  const [user,       setUser]       = useState(null);
  const [error,      setError]      = useState('');
  const [loading,    setLoading]    = useState(true);
  const [sideOpen,   setSideOpen]   = useState(false);
  const [expandedNavGroups, setExpandedNavGroups] = useState(() => new Set());
  const [selectedPeriod, setSelectedPeriod] = useState(() => PERIOD_OPTIONS[0]?.value || '');

  function isNavGroupOpen(label, groupHasActive) {
    if (expandedNavGroups.has(`-${label}`)) return false;
    if (expandedNavGroups.has(label)) return true;
    return groupHasActive;
  }

  function toggleNavGroup(label, groupHasActive) {
    const isOpen = isNavGroupOpen(label, groupHasActive);
    setExpandedNavGroups((prev) => {
      const next = new Set(prev);
      next.delete(label);
      next.delete(`-${label}`);
      if (isOpen) next.add(`-${label}`);
      else next.add(label);
      return next;
    });
  }
  const [dashboardSupplierId, setDashboardSupplierId] = useState('all');
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [overview, setOverview] = useState(
    /** @type {Record<string, unknown[]>} */ ({})
  );
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [overviewRefreshing, setOverviewRefreshing] = useState(false);
  const [lastRefreshedAt, setLastRefreshedAt] = useState(/** @type {Date | null} */ (null));
  /** Bump periodically so relative activity times stay fresh without full refetch */
  const [activityClock, bumpActivityClock] = useReducer((n) => n + 1, 0);
  const overviewSyncActiveRef = useRef(false);
  const userRole = useMemo(() => {
    const fromProfile = normalizeRole(user?.role);
    if (fromProfile) {
      return fromProfile;
    }
    return getCurrentRole();
  }, [user?.role]);
  const canAccessMembers = canViewMembersFor(userRole);
  const canCreateMembers = canCreateMembersFor(userRole);
  const canAccessUsers = canManageUsersFor(userRole);
  const canViewMineralTransactions = canViewMineralTransactionsFor(userRole, user);
  const canManageMineralTransactions = canManageMineralTransactionsFor(userRole, user);
  const canRecordContributions = canRecordMineralContributionsFor(userRole, user);
  const canAccessExpenses = canManageExpensesFor(userRole);
  const canAccessPettyCash = canManagePettyCashFor(userRole);
  const canAccessEmployees = canManageEmployeesFor(userRole);
  const isAdminUser = isAdminRole(userRole);
  const canAccessInvoices = canManageInvoicesFor(userRole);
  const canViewReportInvoices = canViewReportInvoicesFor(userRole);
  const canLoadReportCatalog = canLoadReportCatalogFor(userRole);
  const canViewOwnInvoices = canViewOwnInvoicesFor(userRole);
  const canAccessVouchersPage = canAccessVouchersFor(userRole);
  const canAccessFieldVisits = canAccessFieldVisitsFor(userRole, user);
  const canRecordFieldVisits = canRecordFieldVisitsFor(userRole, user);
  const canViewFieldVisitReports = canViewFieldVisitReportsFor(userRole);
  const canAccessEnvironmentalInspections = canAccessEnvironmentalInspectionsFor(userRole, user);
  const canRecordEnvironmentalInspections = canRecordEnvironmentalInspectionsFor(userRole, user);
  const canViewEnvironmentalInspectionReports = canViewEnvironmentalInspectionReportsFor(userRole, user);
  const canAccessMiningIncidents = canAccessMiningIncidentsFor(userRole, user);
  const canRecordMiningIncidents = canRecordMiningIncidentsFor(userRole, user);
  const canViewAreaMiningIncidents = canViewAreaMiningIncidentsFor(userRole, user);
  const canViewMiningIncidentReports = canViewMiningIncidentReportsFor(userRole);
  const canAccessRecoveryCases = canAccessRecoveryCasesFor(userRole, user);
  const canRecordRecoveryCases = canRecordRecoveryCasesFor(userRole, user);
  const canViewRecoveryCaseReports = canViewRecoveryCaseReportsFor(userRole);
  const canViewReports = canAccessReportsFor(userRole);
  const canAccessWeeklyReports = canAccessWeeklyReportsFor(userRole);
  const canViewAllWeeklyReports = canViewAllWeeklyReportsFor(userRole);
  const canSubmitWeeklyReports = userRole === 'STAFF' || userRole === 'ADMIN' || userRole === 'OPMGR';
  const canAccessTravelClearance = canAccessTravelClearanceFor(userRole);
  const canReviewTravelClearances = canReviewTravelClearancesFor(userRole);
  const canSubmitTravelClearance = userRole === 'STAFF' || userRole === 'ADMIN' || userRole === 'OPMGR';
  const canAccessLeaveClearance = canAccessLeaveClearanceFor(userRole);
  const canReviewLeaveClearances = canReviewLeaveClearancesFor(userRole);
  const canSubmitLeaveClearance = userRole === 'STAFF' || userRole === 'ADMIN' || userRole === 'OPMGR';
  const canReviewStaffReports = canReviewStaffReportsFor(userRole);

  function handleLogout() { clearStoredToken(); navigate('/login', { replace: true }); }
  function openLogoutModal() {
    setSideOpen(false);
    setShowLogoutModal(true);
  }

  function isItemActive(item) {
    if (!item.path) return false;
    if (item.path === '/dashboard' && location.pathname === '/home') return true;
    return location.pathname === item.path;
  }

  const accountLabel = useMemo(() => {
    if (!user) return 'Administrator';
    const first = user.firstName?.trim() || '';
    const last  = user.lastName?.trim()  || '';
    return (first || last) ? `${first} ${last}`.trim() : user.email || 'Administrator';
  }, [user]);

  const initials = accountLabel.split(' ').map((n) => n[0]).slice(0, 2).join('').toUpperCase();
  const isUsersRoute = location.pathname === '/users';
  const isMembersRoute = location.pathname === '/members';
  const isInvoicesRoute = location.pathname === '/invoices';
  const isMyInvoicesRoute = location.pathname === '/my-invoices';
  const isMineralsRoute = location.pathname === '/minerals';
  const isMineralTransactionsRoute = location.pathname === '/mineral-transactions';
  const isVouchersRoute = location.pathname === '/vouchers';
  const isExpensesRoute = EXPENSE_REQUEST_PATHS.has(location.pathname);
  const isPettyCashRoute = location.pathname === '/petty-cash';
  const isEmployeesRoute = location.pathname === '/employees';
  const isReportsRoute = location.pathname === '/reports';
  const isFieldVisitsRoute = location.pathname === '/field-visits';
  const isEnvironmentalInspectionsRoute = location.pathname === '/environmental-inspections';
  const isMiningIncidentsRoute = location.pathname === '/mining-incidents';
  const isRecoveryCasesRoute = location.pathname === '/recovery-cases';
  const isWeeklyReportsRoute = location.pathname === '/weekly-reports';
  const isTravelClearanceRoute = location.pathname === '/travel-clearance';
  const isLeaveClearanceRoute = location.pathname === '/leave-clearance';
  const isAdminCatalogRoute = isMembersRoute || isMineralsRoute;

  const mayManageAdminCatalog = canViewMembersFor(userRole);
  const isFinanceDashboard = userRole === 'FINANCE' && !mayManageAdminCatalog;
  const isChairmanDashboard = userRole === 'CHAIRMAN';
  const isOperationDashboard = userRole === 'OPMGR';
  const viewsOwnExpensesOnly = viewsOwnExpensesOnlyFor(userRole);
  const isStaffDashboard = userRole === 'STAFF' && !mayManageAdminCatalog;
  const isGeologistStaff = isGeologistStaffUser(user);
  const isGeologistDashboard = isStaffDashboard && isGeologistStaff;
  const isEnvironmentalistStaff = isEnvironmentalistStaffUser(user);
  const isEnvironmentalistDashboard = isStaffDashboard && isEnvironmentalistStaff;
  const isEnvironmentalCoordinatorStaff = isEnvironmentalCoordinatorStaffUser(user);
  const isEnvironmentalCoordinatorDashboard = isStaffDashboard && isEnvironmentalCoordinatorStaff;
  const isMineEngineerStaff = isMineEngineerStaffUser(user);
  const isMineEngineerDashboard = isStaffDashboard && isMineEngineerStaff;
  const isRecoveryOfficerStaff = isRecoveryOfficerStaffUser(user);
  const isRecoveryOfficerDashboard = isStaffDashboard && isRecoveryOfficerStaff;
  const viewsStaffAreaMiningIncidents =
    (isMineEngineerDashboard && canAccessMiningIncidents)
    || (isGeologistDashboard && canViewAreaMiningIncidents);
  const isStaffFunctionDashboard =
    isGeologistDashboard
    || isEnvironmentalistDashboard
    || isMineEngineerDashboard
    || isRecoveryOfficerDashboard
    || isEnvironmentalCoordinatorDashboard;
  const showMiningIncidentChart = viewsStaffAreaMiningIncidents || canViewMiningIncidentReports;
  const isMiningIncidentChartReviewer = showMiningIncidentChart && !viewsStaffAreaMiningIncidents;
  const showEnvironmentalInspectionChart = isEnvironmentalCoordinatorDashboard && canAccessEnvironmentalInspections;
  const showRecoveryCaseChart = (isRecoveryOfficerDashboard && canAccessRecoveryCases) || canViewRecoveryCaseReports;
  const isTraderDashboard = userRole === 'MTRADER' && !mayManageAdminCatalog;
  const showSupplierSupplyChart = (mayManageAdminCatalog || isOperationDashboard || isChairmanDashboard)
    && !isTraderDashboard
    && !isStaffDashboard;
  const currentUserId = useMemo(() => {
    const id = Number(user?.id);
    return Number.isFinite(id) ? id : null;
  }, [user?.id]);

  const navGroups = useMemo(() => {
    return NAV_GROUPS.map((group) => {
      return {
        ...group,
        items: group.items.filter((item) => {
          if (!item.path) return true;
          if (isAdminUser && !TRADER_INVOICE_PATHS.has(item.path)) return true;
          if (USER_ADMIN_PATHS.has(item.path)) return canAccessUsers;
          if (OPERATIONS_CATALOG_PATHS.has(item.path)) return canAccessMembers;
          if (MINERAL_TRANSACTION_PATHS.has(item.path)) return canViewMineralTransactions;
          if (FINANCE_OR_ADMIN_ONLY_PATHS.has(item.path)) {
            if (PETTY_CASH_PATHS.has(item.path)) return canAccessPettyCash;
            if (EMPLOYEE_PATHS.has(item.path)) return canAccessEmployees;
            if (EXPENSE_REQUEST_PATHS.has(item.path)) return canAccessExpenses;
            return canAccessExpenses;
          }
          if (REPORT_PATHS.has(item.path)) return canViewReports;
          if (FIELD_VISIT_PATHS.has(item.path)) return canAccessFieldVisits;
          if (ENV_INSPECTION_PATHS.has(item.path)) return canAccessEnvironmentalInspections;
          if (MINING_INCIDENT_PATHS.has(item.path)) return canAccessMiningIncidents;
          if (RECOVERY_CASE_PATHS.has(item.path)) return canAccessRecoveryCases;
          if (WEEKLY_REPORT_PATHS.has(item.path)) return canAccessWeeklyReports || canViewAllWeeklyReports;
          if (TRAVEL_CLEARANCE_PATHS.has(item.path)) return canAccessTravelClearance || canReviewTravelClearances;
          if (LEAVE_CLEARANCE_PATHS.has(item.path)) return canAccessLeaveClearance || canReviewLeaveClearances;
          if (INVOICE_PATHS.has(item.path)) return canAccessInvoices;
          if (TRADER_INVOICE_PATHS.has(item.path)) return canViewOwnInvoices;
          if (item.path === '/vouchers') return canAccessVouchersPage;
          return true;
        }),
      };
    }).filter((group) => group.items.length > 0);
  }, [isAdminUser, canAccessUsers, canAccessMembers, canViewMineralTransactions, canAccessExpenses, canAccessPettyCash, canAccessEmployees, canViewReports, canAccessInvoices, canViewOwnInvoices, canAccessVouchersPage, canAccessFieldVisits, canAccessEnvironmentalInspections, canAccessMiningIncidents, canAccessRecoveryCases, canAccessWeeklyReports, canViewAllWeeklyReports, canAccessTravelClearance, canReviewTravelClearances, canAccessLeaveClearance, canReviewLeaveClearances]);

  const pageHeading = useMemo(() => {
    if (isUsersRoute) {
      return {
        title: 'User management',
        subtitle: 'Create portal accounts, assign roles, and approve new sign-ups.',
      };
    }
    if (isMembersRoute) {
      return {
        title: 'Members Management',
        subtitle: isOperationDashboard
          ? 'View all members and register mining companies, mineral traders, or both.'
          : 'Create, update and manage all registered members.',
      };
    }
    if (isMineralsRoute) {
      return {
        title: 'Minerals',
        subtitle: 'Manage mineral types, units, and reference price per unit.',
      };
    }
    if (isVouchersRoute) {
      return {
        title: 'Vouchers',
        subtitle: 'Field vouchers linked to members; GPS captured from the device on save.',
      };
    }
    if (isMineralTransactionsRoute) {
      return {
        title: 'RMA Contribution',
        subtitle: canRecordContributions
          ? 'Record RMA contributions from mining companies.'
          : 'View RMA contribution history.',
      };
    }
    if (isExpensesRoute) {
      return {
        title: 'Expense Requests',
        subtitle: isChairmanDashboard
          ? ''
          : 'Submit and track expense requests through Finance, E.S, and Chairman approval.',
      };
    }
    if (isPettyCashRoute) {
      return {
        title: 'Daily Expenses',
        subtitle: 'Top up the daily expenses float and record payments for approved requests.',
      };
    }
    if (isEmployeesRoute) {
      return {
        title: 'Payroll roster',
        subtitle: 'Manage employees for salary expense line items.',
      };
    }
    if (isInvoicesRoute) {
      return {
        title: 'Monthly Invoices',
        subtitle: 'Generate and manage monthly mineral trading invoices for each trader.',
      };
    }
    if (isMyInvoicesRoute) {
      return {
        title: 'My Invoices',
        subtitle: 'View invoices issued to your company and submit payments.',
      };
    }
    if (isReportsRoute) {
      return {
        title: 'Reports',
        subtitle: 'Operational exports and certificates.',
      };
    }
    if (isFieldVisitsRoute) {
      return {
        title: 'Field visits',
        subtitle: 'Record geology site visits with report PDFs and GPS coordinates.',
      };
    }
    if (isEnvironmentalInspectionsRoute) {
      return {
        title: 'Environmental inspections',
        subtitle: isEnvironmentalCoordinatorStaff
          ? 'Monitor area-wide environmental inspections and environmentalist field activity.'
          : 'Record site environmental inspections with Rwanda administrative location.',
      };
    }
    if (isMiningIncidentsRoute) {
      return {
        title: 'Mining incidents',
        subtitle: 'Report operational accidents and safety incidents at mining companies.',
      };
    }
    if (isRecoveryCasesRoute) {
      return {
        title: 'Recovery cases',
        subtitle: 'Log contribution recovery follow-ups and finance support actions.',
      };
    }
    if (isWeeklyReportsRoute) {
      return {
        title: 'Weekly reports',
        subtitle: canViewAllWeeklyReports
          ? 'Staff weekly activity summaries and uploaded PDF reports (Monday – Sunday).'
          : 'Submit your weekly tasks summary and attach the PDF report for the week.',
      };
    }
    if (isTravelClearanceRoute) {
      return {
        title: 'Travel clearance',
        subtitle: canReviewTravelClearances
          ? 'Review staff travel clearance requests and provide approval feedback.'
          : 'Submit travel clearance requests and download the completed form.',
      };
    }
    if (isLeaveClearanceRoute) {
      return {
        title: 'Leave clearance',
        subtitle: canReviewLeaveClearances
          ? 'Review staff leave clearance requests and provide approval feedback.'
          : 'Submit leave clearance requests and download the completed form.',
      };
    }
    return {
      title: isChairmanDashboard ? 'Executive Dashboard' : isStaffFunctionDashboard ? 'My dashboard' : 'Dashboard',
      subtitle: isChairmanDashboard
        ? 'Organization-wide performance, operational oversight, and final approval on high-value expenses.'
        : isMineEngineerDashboard
          ? 'Mining safety overview for your operating area — incidents, casualties, and your submitted reports.'
          : isGeologistDashboard
            ? 'Field visits, site geology reports, and mining incident intelligence for your operating area.'
            : isEnvironmentalistDashboard
              ? 'Environmental inspection activity and site coverage across your assigned area.'
              : isEnvironmentalCoordinatorDashboard
                ? 'Area-wide environmental compliance, inspection coverage, and officer activity.'
                : isRecoveryOfficerDashboard
                  ? 'Contribution recovery oversight, outstanding balances, and RMA collections.'
                  : isStaffDashboard
                    ? 'Your expense requests, weekly reports, and operational tools.'
                    : userRole === 'FINANCE'
                      ? ''
                      : 'Overview of members, RMA contributions and expenses.',
    };
  }, [isUsersRoute, isMembersRoute, isMineralsRoute, isMineralTransactionsRoute, isVouchersRoute, isExpensesRoute, isPettyCashRoute, isEmployeesRoute, isInvoicesRoute, isMyInvoicesRoute, isReportsRoute, isFieldVisitsRoute, isEnvironmentalInspectionsRoute, isMiningIncidentsRoute, isRecoveryCasesRoute, isWeeklyReportsRoute, isTravelClearanceRoute, isLeaveClearanceRoute, userRole, isChairmanDashboard, isStaffFunctionDashboard, isMineEngineerDashboard, isGeologistDashboard, isEnvironmentalistDashboard, isEnvironmentalCoordinatorDashboard, isRecoveryOfficerDashboard, isStaffDashboard, isOperationDashboard, canRecordContributions, isEnvironmentalCoordinatorStaff, canViewAllWeeklyReports, canReviewTravelClearances, canReviewLeaveClearances]);

  const isDashboardHome = useMemo(
    () =>
      !isUsersRoute &&
      !isMembersRoute &&
      !isMineralsRoute &&
      !isVouchersRoute &&
      !isMineralTransactionsRoute &&
      !isExpensesRoute &&
      !isPettyCashRoute &&
      !isEmployeesRoute &&
      !isInvoicesRoute &&
      !isMyInvoicesRoute &&
      !isReportsRoute &&
      !isFieldVisitsRoute &&
      !isEnvironmentalInspectionsRoute &&
      !isMiningIncidentsRoute &&
      !isRecoveryCasesRoute &&
      !isWeeklyReportsRoute &&
      !isTravelClearanceRoute &&
      !isLeaveClearanceRoute,
    [
      isUsersRoute,
      isMembersRoute,
      isMineralsRoute,
      isVouchersRoute,
      isMineralTransactionsRoute,
      isExpensesRoute,
      isPettyCashRoute,
      isEmployeesRoute,
      isInvoicesRoute,
      isMyInvoicesRoute,
      isReportsRoute,
      isFieldVisitsRoute,
      isEnvironmentalInspectionsRoute,
      isMiningIncidentsRoute,
      isRecoveryCasesRoute,
      isWeeklyReportsRoute,
      isTravelClearanceRoute,
      isLeaveClearanceRoute,
    ]
  );

  /** Dashboard and Reports share the same overview payload (members, transactions, etc.). */
  const shouldSyncOverview = isDashboardHome
    || (isReportsRoute && canViewReports)
    || (isAdminUser && (
      isFieldVisitsRoute
      || isEnvironmentalInspectionsRoute
      || isMiningIncidentsRoute
      || isRecoveryCasesRoute
      || isWeeklyReportsRoute
      || isTravelClearanceRoute
      || isLeaveClearanceRoute
    ));

  useEffect(() => {
    if (isPendingOtp()) { navigate('/verify-otp', { replace: true }); return; }
    let cancelled = false;
    (async () => {
      try {
        const me = await getCurrentUser();
        if (!cancelled) {
          setUser(me.user);
          syncRoleFromUser(me.user);
        }
      } catch (e) {
        if (!cancelled) {
          if (e instanceof ApiError && e.status === 401) {
            clearStoredToken(); navigate('/login', { replace: true }); return;
          }
          setError(getAuthErrorMessage(e));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [navigate]);

  useEffect(() => {
    if (loading || isAdminUser) return;
    if (isAdminCatalogRoute && !canAccessMembers) {
      navigate('/dashboard', { replace: true });
    }
  }, [loading, isAdminUser, isAdminCatalogRoute, canAccessMembers, navigate]);

  useEffect(() => {
    if (loading || isAdminUser) return;
    if (isUsersRoute && !canAccessUsers) {
      navigate('/dashboard', { replace: true });
    }
  }, [loading, isAdminUser, isUsersRoute, canAccessUsers, navigate]);

  useEffect(() => {
    if (loading || isAdminUser) return;
    if (isMineralTransactionsRoute && !canViewMineralTransactions) {
      navigate('/dashboard', { replace: true });
    }
  }, [loading, isAdminUser, isMineralTransactionsRoute, canViewMineralTransactions, navigate]);

  useEffect(() => {
    if (loading || isAdminUser) return;
    if (isVouchersRoute && !canAccessVouchersPage) {
      navigate('/dashboard', { replace: true });
    }
  }, [loading, isAdminUser, isVouchersRoute, canAccessVouchersPage, navigate]);

  useEffect(() => {
    if (loading) return;
    if (location.pathname === '/expenses') {
      navigate('/expense-requests', { replace: true });
    }
  }, [loading, location.pathname, navigate]);

  useEffect(() => {
    if (loading || isAdminUser) return;
    if (isExpensesRoute && !canAccessExpenses) {
      navigate('/dashboard', { replace: true });
    }
  }, [loading, isAdminUser, isExpensesRoute, canAccessExpenses, navigate]);

  useEffect(() => {
    if (loading || isAdminUser) return;
    if (isPettyCashRoute && !canAccessPettyCash) {
      navigate('/dashboard', { replace: true });
    }
  }, [loading, isAdminUser, isPettyCashRoute, canAccessPettyCash, navigate]);

  useEffect(() => {
    if (loading || isAdminUser) return;
    if (isEmployeesRoute && !canAccessEmployees) {
      navigate('/dashboard', { replace: true });
    }
  }, [loading, isAdminUser, isEmployeesRoute, canAccessEmployees, navigate]);

  useEffect(() => {
    if (loading || isAdminUser) return;
    if (isInvoicesRoute && !canAccessInvoices) {
      navigate('/dashboard', { replace: true });
    }
  }, [loading, isAdminUser, isInvoicesRoute, canAccessInvoices, navigate]);

  useEffect(() => {
    if (loading || isAdminUser) return;
    if (isMyInvoicesRoute && canAccessInvoices && userRole !== 'MTRADER') {
      navigate('/invoices', { replace: true });
      return;
    }
    if (isMyInvoicesRoute && !canViewOwnInvoices) {
      navigate('/dashboard', { replace: true });
    }
  }, [loading, isAdminUser, isMyInvoicesRoute, canViewOwnInvoices, canAccessInvoices, userRole, navigate]);

  useEffect(() => {
    if (loading || isAdminUser) return;
    if (isReportsRoute && !canViewReports) {
      navigate('/dashboard', { replace: true });
    }
  }, [loading, isAdminUser, isReportsRoute, canViewReports, navigate]);

  useEffect(() => {
    if (loading || isAdminUser) return;
    if (isFieldVisitsRoute && !canAccessFieldVisits) {
      navigate('/dashboard', { replace: true });
    }
  }, [loading, isAdminUser, isFieldVisitsRoute, canAccessFieldVisits, navigate]);

  useEffect(() => {
    if (loading || isAdminUser) return;
    if (isEnvironmentalInspectionsRoute && !canAccessEnvironmentalInspections) {
      navigate('/dashboard', { replace: true });
    }
  }, [loading, isAdminUser, isEnvironmentalInspectionsRoute, canAccessEnvironmentalInspections, navigate]);

  useEffect(() => {
    if (loading || isAdminUser) return;
    if (isMiningIncidentsRoute && !canAccessMiningIncidents) {
      navigate('/dashboard', { replace: true });
    }
  }, [loading, isAdminUser, isMiningIncidentsRoute, canAccessMiningIncidents, navigate]);

  useEffect(() => {
    if (loading || isAdminUser) return;
    if (isRecoveryCasesRoute && !canAccessRecoveryCases) {
      navigate('/dashboard', { replace: true });
    }
  }, [loading, isAdminUser, isRecoveryCasesRoute, canAccessRecoveryCases, navigate]);

  useEffect(() => {
    if (loading || isAdminUser) return;
    if (isWeeklyReportsRoute && !canAccessWeeklyReports && !canViewAllWeeklyReports) {
      navigate('/dashboard', { replace: true });
    }
  }, [loading, isAdminUser, isWeeklyReportsRoute, canAccessWeeklyReports, canViewAllWeeklyReports, navigate]);

  useEffect(() => {
    if (loading || isAdminUser) return;
    if (isTravelClearanceRoute && !canAccessTravelClearance && !canReviewTravelClearances) {
      navigate('/dashboard', { replace: true });
    }
  }, [loading, isAdminUser, isTravelClearanceRoute, canAccessTravelClearance, canReviewTravelClearances, navigate]);

  useEffect(() => {
    if (loading || isAdminUser) return;
    if (isLeaveClearanceRoute && !canAccessLeaveClearance && !canReviewLeaveClearances) {
      navigate('/dashboard', { replace: true });
    }
  }, [loading, isAdminUser, isLeaveClearanceRoute, canAccessLeaveClearance, canReviewLeaveClearances, navigate]);

  const refreshOverview = useCallback(
    async (silent) => {
      const next = /** @type {Record<string, unknown[]>} */ ({});
      const tasks = [];

      const track = (promise, assign) => {
        tasks.push(
          promise
            .then((d) => { assign(Array.isArray(d) ? d : []); })
            .catch(() => { assign([]); })
        );
      };

      if (mayManageAdminCatalog) {
        track(listMembers(), (d) => { next.members = d; });
        track(listMinerals(), (d) => { next.minerals = d; });
        track(listVouchers(), (d) => { next.vouchers = d; });
      } else if (canLoadReportCatalog) {
        track(listMembers(), (d) => { next.members = d; });
        track(listMinerals(), (d) => { next.minerals = d; });
      }
      if (canViewMineralTransactions) {
        track(listMineralTransactions(), (d) => { next.transactions = d; });
      }
      if (canAccessExpenses) {
        track(listExpenses(), (d) => { next.expenses = d; });
      }
      if (canAccessFieldVisits || canViewFieldVisitReports) {
        track(listFieldVisits(), (d) => { next.fieldVisits = d; });
      }
      if (canAccessEnvironmentalInspections || canViewEnvironmentalInspectionReports) {
        track(listEnvironmentalInspections(), (d) => { next.environmentalInspections = d; });
      }
      if (canAccessMiningIncidents || canViewAreaMiningIncidents || canViewMiningIncidentReports) {
        track(listMiningIncidents(), (d) => { next.miningIncidents = d; });
      }
      if (canAccessRecoveryCases || canViewRecoveryCaseReports) {
        track(listRecoveryCases(), (d) => { next.recoveryCases = d; });
      }
      if (canAccessInvoices || canViewReportInvoices) {
        track(listInvoices(), (d) => { next.invoices = d; });
      }
      if (canViewOwnInvoices) {
        track(listMembers(), (d) => { next.members = d; });
        track(listMyInvoices(), (d) => { next.invoices = d; });
      }

      try {
        await Promise.all(tasks);
      } catch {
        /* individual catches above */
      }

      if (!overviewSyncActiveRef.current) return;
      setOverview(next);
      setLastRefreshedAt(new Date());
      if (!silent) setOverviewLoading(false);
      else setOverviewRefreshing(false);
    },
    [mayManageAdminCatalog, canLoadReportCatalog, canViewMineralTransactions, canAccessExpenses, canAccessFieldVisits, canViewFieldVisitReports, canAccessEnvironmentalInspections, canViewEnvironmentalInspectionReports, canAccessMiningIncidents, canViewAreaMiningIncidents, canViewMiningIncidentReports, canAccessRecoveryCases, canViewRecoveryCaseReports, canAccessInvoices, canViewReportInvoices, canViewOwnInvoices]
  );

  const traderMember = useMemo(() => {
    if (!isTraderDashboard || !user?.email) return null;
    return findMineralTraderMemberByEmail(overview.members, user.email);
  }, [isTraderDashboard, user?.email, overview.members]);

  const scopedTransactions = useMemo(() => {
    const tx = Array.isArray(overview.transactions) ? overview.transactions : [];
    if (!isTraderDashboard) return tx;
    if (!traderMember) return [];
    return filterTransactionsForTrader(tx, traderMember);
  }, [overview.transactions, isTraderDashboard, traderMember]);

  useEffect(() => {
    if (!shouldSyncOverview) {
      overviewSyncActiveRef.current = false;
      return;
    }
    overviewSyncActiveRef.current = true;
    let cancelled = false;

    (async () => {
      setOverviewLoading(true);
      if (!cancelled) await refreshOverview(false);
    })();

    const pollMs = 45_000;
    const intervalId = setInterval(() => {
      if (document.hidden || cancelled) return;
      setOverviewRefreshing(true);
      refreshOverview(true);
    }, pollMs);

    const onVisible = () => {
      if (cancelled) return;
      if (document.visibilityState !== 'visible') return;
      setOverviewRefreshing(true);
      refreshOverview(true);
    };
    document.addEventListener('visibilitychange', onVisible);

    const clockId = setInterval(() => {
      if (!cancelled) bumpActivityClock();
    }, 60_000);

    return () => {
      cancelled = true;
      overviewSyncActiveRef.current = false;
      setOverviewRefreshing(false);
      clearInterval(intervalId);
      clearInterval(clockId);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [shouldSyncOverview, refreshOverview]);

  useEffect(() => {
    if (!shouldSyncOverview || overviewLoading) return undefined;
    const t = setTimeout(() => bumpActivityClock(), 15_000);
    return () => clearTimeout(t);
  }, [shouldSyncOverview, overviewLoading, bumpActivityClock]);

  const chartYear = new Date().getFullYear();
  const selectedPeriodMeta = useMemo(
    () => periodFromValue(selectedPeriod),
    [selectedPeriod]
  );
  const dashboardTransactions = isTraderDashboard ? scopedTransactions : overview.transactions;

  const monthlySales = useMemo(() => {
    const tx = dashboardTransactions;
    if (!Array.isArray(tx)) return Array(12).fill(0);
    return sumMonthlyMineralSales(tx, chartYear);
  }, [dashboardTransactions, chartYear]);

  const scopedExpenses = useMemo(() => {
    const expenses = Array.isArray(overview.expenses) ? overview.expenses : [];
    if (!viewsOwnExpensesOnly) return expenses;
    if (!Number.isFinite(currentUserId)) return [];
    return expenses.filter((e) => Number(e.staffId) === currentUserId);
  }, [overview.expenses, viewsOwnExpensesOnly, currentUserId]);

  const monthlyExpenses = useMemo(() => {
    const ex = scopedExpenses;
    if (!Array.isArray(ex)) return Array(12).fill(0);
    return sumMonthlyExpenses(ex, chartYear);
  }, [scopedExpenses, chartYear]);

  const salesYearTotal = useMemo(() => monthlySales.reduce((a, b) => a + b, 0), [monthlySales]);
  const salesTxThisYear = useMemo(() => {
    const tx = dashboardTransactions;
    if (!Array.isArray(tx)) return 0;
    return tx.filter((t) => typeof t.transactionDate === 'string' && String(t.transactionDate).startsWith(String(chartYear))).length;
  }, [dashboardTransactions, chartYear]);

  const expensesYearTotal = useMemo(() => monthlyExpenses.reduce((a, b) => a + b, 0), [monthlyExpenses]);
  const currentMonthIndex = new Date().getMonth();
  const salesThisMonth = monthlySales[currentMonthIndex] || 0;
  const expensesThisMonth = monthlyExpenses[currentMonthIndex] || 0;
  const avgMonthlySales = useMemo(() => Math.round(salesYearTotal / 12), [salesYearTotal]);
  const topSalesMonths = useMemo(() => {
    return monthlySales
      .map((v, i) => ({ month: MONTHS[i], value: v }))
      .filter((x) => x.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 3);
  }, [monthlySales]);
  const expensePeak = useMemo(() => {
    let idx = 0;
    let value = 0;
    monthlyExpenses.forEach((v, i) => {
      if (v > value) {
        value = v;
        idx = i;
      }
    });
    return { month: MONTHS[idx], value };
  }, [monthlyExpenses]);
  const avgMonthlyExpense = useMemo(() => Math.round(expensesYearTotal / 12), [expensesYearTotal]);
  const topExpenseMonths = useMemo(() => {
    return monthlyExpenses
      .map((v, i) => ({ month: MONTHS[i], value: v }))
      .filter((x) => x.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 3);
  }, [monthlyExpenses]);

  const miningCompanies = useMemo(() => {
    const members = Array.isArray(overview.members) ? overview.members : [];
    return members
      .filter((m) => memberHasRole(m, 'MINING_COMPANY'))
      .sort((a, b) => String(a.companyName || '').localeCompare(String(b.companyName || '')));
  }, [overview.members]);

  const isAllSuppliersView = dashboardSupplierId === 'all';

  const selectedDashboardSupplier = useMemo(
    () => {
      if (isAllSuppliersView) return null;
      return miningCompanies.find((m) => String(m.id) === String(dashboardSupplierId)) || null;
    },
    [miningCompanies, dashboardSupplierId, isAllSuppliersView]
  );

  const supplierChartYear = selectedPeriodMeta.year;

  const topSuppliersInPeriod = useMemo(() => {
    if (!isAllSuppliersView) return [];
    const tx = Array.isArray(overview.transactions) ? overview.transactions : [];
    /** @type {Map<string, { id: string | number; name: string; qty: number }>} */
    const bySeller = new Map();
    for (const t of tx) {
      const td = t.transactionDate;
      if (!td || typeof td !== 'string' || td.slice(0, 7) !== selectedPeriodMeta.monthPrefix) continue;
      const sid = t.sellerId ?? t.seller_id;
      if (sid == null || sid === '') continue;
      const key = String(sid);
      if (!bySeller.has(key)) {
        const member = miningCompanies.find((m) => String(m.id) === key);
        bySeller.set(key, {
          id: sid,
          name: member?.companyName || String(t.sellerName || 'Unknown').trim() || 'Unknown',
          qty: 0,
        });
      }
      bySeller.get(key).qty += Number(t.quantity) || 0;
    }
    return Array.from(bySeller.values())
      .sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name));
  }, [isAllSuppliersView, overview.transactions, selectedPeriodMeta.monthPrefix, miningCompanies]);

  const topSuppliersDisplay = useMemo(
    () => topSuppliersInPeriod.slice(0, 3),
    [topSuppliersInPeriod]
  );
  const moreSuppliersCount = Math.max(0, topSuppliersInPeriod.length - topSuppliersDisplay.length);

  const supplierMonthlyData = useMemo(() => {
    const tx = Array.isArray(overview.transactions) ? overview.transactions : [];
    return sumMonthlySupplierSupply(tx, dashboardSupplierId, supplierChartYear);
  }, [overview.transactions, dashboardSupplierId, supplierChartYear]);

  const supplierMonthlyQty = supplierMonthlyData.quantities;
  const supplierPeriodIndex = selectedPeriodMeta.monthIndex;
  const supplierPeriodQty = supplierMonthlyQty[supplierPeriodIndex] || 0;

  const supplierYearQty = useMemo(
    () => supplierMonthlyQty.reduce((a, b) => a + b, 0),
    [supplierMonthlyQty]
  );
  const supplierDeliveriesYear = useMemo(
    () => supplierMonthlyData.deliveries.reduce((a, b) => a + b, 0),
    [supplierMonthlyData.deliveries]
  );
  const avgMonthlySupplierQty = useMemo(
    () => Math.round(supplierYearQty / 12),
    [supplierYearQty]
  );
  const supplierPeak = useMemo(() => {
    let maxIdx = 0;
    let maxVal = 0;
    supplierMonthlyQty.forEach((v, i) => {
      if (v > maxVal) {
        maxVal = v;
        maxIdx = i;
      }
    });
    return { month: MONTHS[maxIdx], value: maxVal };
  }, [supplierMonthlyQty]);
  const topSupplierMonths = useMemo(() => {
    return supplierMonthlyQty
      .map((v, i) => ({ month: MONTHS[i], value: v }))
      .filter((x) => x.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 3);
  }, [supplierMonthlyQty]);

  const kpiCards = useMemo(() => {
    const out = [];
    const members = overview.members;
    const minerals = overview.minerals;
    const transactions = overview.transactions;
    const expenses = scopedExpenses;

    if (mayManageAdminCatalog && Array.isArray(members)) {
      const active = members.filter((m) => String(m.status || '').toUpperCase() === 'ACTIVE').length;
      out.push({
        key: 'members',
        label: 'Registered members',
        value: members.length.toLocaleString(),
        sub: `${active.toLocaleString()} active`,
        delta: null,
        up: true,
        color: TC.primary,
        bg: TC.primarySoft,
        icon: 'M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2 M9 11a4 4 0 100-8 4 4 0 000 8',
        path: '/members',
      });
    }
    if (mayManageAdminCatalog && Array.isArray(minerals)) {
      out.push({
        key: 'minerals',
        label: 'Mineral types',
        value: minerals.length.toLocaleString(),
        sub: 'In catalog',
        delta: null,
        up: true,
        color: TC.primary,
        bg: TC.primarySoft,
        icon: 'M12 2l8 4.5v9L12 22l-8-4.5v-9L12 2z M12 8v8 M8 10l8 4',
        path: '/minerals',
      });
    }
    if (mayManageAdminCatalog && canAccessExpenses && Array.isArray(expenses)) {
      const pendFin = expenses.filter((e) => e.status === 'PENDING_FINANCE').length;
      const pendEx = expenses.filter((e) => e.status === 'PENDING_EXSEC').length;
      const pendChair = expenses.filter((e) => e.status === 'PENDING_CHAIRMAN').length;
      const pendingExp = pendFin + pendEx + pendChair;
      if (pendingExp > 0) {
        out.push({
          key: 'pending-exp',
          label: 'Expenses awaiting review',
          value: pendingExp.toLocaleString(),
          sub: `${pendFin} finance · ${pendEx} ${ES_LABEL}${pendChair ? ` · ${pendChair} Chairman` : ''}`,
          delta: null,
          up: false,
          color: '#c05621',
          bg: '#fef4ec',
          icon: 'M12 9v4 M12 17h.01 M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z',
          path: '/expense-requests',
        });
      }
    }
    if (mayManageAdminCatalog && Array.isArray(transactions)) {
      const vol = transactions.reduce((acc, t) => acc + (Number(t.totalAmount) || 0), 0);
      out.push({
        key: 'volume',
        label: 'Recorded contributions (all time)',
        value: formatCompactRwf(vol),
        sub: `${transactions.length.toLocaleString()} contribution record(s)`,
        delta: null,
        up: true,
        color: TC.primaryHover,
        bg: TC.primarySoft,
        icon: 'M12 2a10 10 0 100 20A10 10 0 0012 2z M12 6v6l4 2',
      });
    }

    if (isTraderDashboard) {
      const traderTx = Array.isArray(scopedTransactions) ? scopedTransactions : [];
      const traderInvoices = Array.isArray(overview.invoices) ? overview.invoices : [];
      const salesTotal = traderTx.reduce((sum, t) => sum + (Number(t.totalAmount) || 0), 0);
      const outstanding = traderInvoices.reduce((sum, inv) => sum + (Number(inv.balanceDue) || 0), 0);
      const unpaidCount = traderInvoices.filter((inv) => inv.status !== 'PAID').length;
      out.push(
        {
          key: 'tr1',
          label: 'My contributions this month',
          value: formatCompactRwf(salesThisMonth),
          sub: `Your purchases in ${MONTHS[currentMonthIndex]}`,
          delta: null,
          up: true,
          color: TC.primaryHover,
          bg: TC.primarySoft,
          icon: 'M12 2a10 10 0 100 20A10 10 0 0012 2z M12 6v6l4 2',
        },
        {
          key: 'tr2',
          label: 'My contributions (total)',
          value: formatCompactRwf(salesTotal),
          sub: `${traderTx.length.toLocaleString()} purchase record(s)`,
          delta: null,
          up: true,
          color: TC.primary,
          bg: TC.primarySoft,
          icon: 'M5 12h14M12 5l7 7-7 7 M12 19l-7-7 7-7',
        },
        {
          key: 'tr3',
          label: 'Outstanding invoices',
          value: formatCompactRwf(outstanding),
          sub: unpaidCount > 0 ? `${unpaidCount} invoice(s) awaiting payment` : 'All invoices settled',
          delta: null,
          up: false,
          color: '#c05621',
          bg: '#fef4ec',
          icon: 'M9 12h6m-6 4h6M9 8h6m-9 8h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2z',
        },
        {
          key: 'tr4',
          label: 'Invoices issued',
          value: traderInvoices.length.toLocaleString(),
          sub: traderMember?.companyName || 'Your company',
          delta: null,
          up: true,
          color: TC.primary,
          bg: TC.primarySoft,
          icon: 'M9 12h6m-6 4h6M9 8h6m-9 8h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2z M16 2v4M8 2v4',
        }
      );
    }

    if (isChairmanDashboard && canAccessExpenses && Array.isArray(expenses)) {
      const members = Array.isArray(overview.members) ? overview.members : [];
      const transactionsList = Array.isArray(transactions) ? transactions : [];
      const pendingChair = expenses.filter((e) => e.status === 'PENDING_CHAIRMAN');
      const pendingChairTotal = pendingChair.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
      const activeMembers = members.filter((m) => String(m.status || '').toUpperCase() === 'ACTIVE').length;
      const salesTotal = transactionsList.reduce((sum, t) => sum + (Number(t.totalAmount) || 0), 0);
      const approvedHighValue = expenses.filter(
        (e) => e.status === 'APPROVED' && requiresChairmanApproval(e.amount)
      ).length;

      out.push(
        {
          key: 'ch-pending',
          label: 'Awaiting your approval',
          value: pendingChair.length.toLocaleString(),
          sub: pendingChair.length > 0
            ? `${formatCompactRwf(pendingChairTotal)} · ${chairmanApprovalThresholdLabel()}+`
            : `No requests at ${chairmanApprovalThresholdLabel()}+ pending`,
          delta: null,
          up: false,
          color: '#4338ca',
          bg: '#eef2ff',
          icon: 'M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z',
          path: '/expense-requests',
        },
        {
          key: 'ch-members',
          label: 'Registered members',
          value: members.length.toLocaleString(),
          sub: `${activeMembers.toLocaleString()} active`,
          delta: null,
          up: true,
          color: TC.primary,
          bg: TC.primarySoft,
          icon: 'M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2 M9 11a4 4 0 100-8 4 4 0 000 8',
        },
        {
          key: 'ch-contrib-month',
          label: 'Contributions this month',
          value: formatCompactRwf(salesThisMonth),
          sub: `RMA collections in ${MONTHS[currentMonthIndex]}`,
          delta: null,
          up: true,
          color: TC.primaryHover,
          bg: TC.primarySoft,
          icon: 'M12 2a10 10 0 100 20A10 10 0 0012 2z M12 6v6l4 2',
        },
        {
          key: 'ch-contrib-total',
          label: 'Total contributions',
          value: formatCompactRwf(salesTotal),
          sub: `${transactionsList.length.toLocaleString()} recorded`,
          delta: null,
          up: true,
          color: TC.primary,
          bg: TC.primarySoft,
          icon: 'M5 12h14M12 5l7 7-7 7 M12 19l-7-7 7-7',
        },
        {
          key: 'ch-exp-month',
          label: `Expenses in ${MONTHS[currentMonthIndex]}`,
          value: formatCompactRwf(expensesThisMonth),
          sub: 'Organization spend this month',
          delta: null,
          up: true,
          color: '#0f766e',
          bg: '#ecfdf5',
          icon: 'M3 10h18 M7 15h1m4 0h1 M3 6h18a1 1 0 011 1v10a1 1 0 01-1 1H3a1 1 0 01-1-1V7a1 1 0 011-1z',
        },
        {
          key: 'ch-approved-hv',
          label: 'High-value approved',
          value: approvedHighValue.toLocaleString(),
          sub: `Requests at ${chairmanApprovalThresholdLabel()}+ cleared`,
          delta: null,
          up: true,
          color: '#3730a3',
          bg: '#eef2ff',
          icon: 'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z',
          path: '/reports',
        }
      );
    }

    if (!mayManageAdminCatalog && !isTraderDashboard && !isChairmanDashboard && canAccessExpenses && Array.isArray(expenses)) {
      const transactionsList = Array.isArray(transactions) ? transactions : [];
      const pendFin = expenses.filter((e) => e.status === 'PENDING_FINANCE').length;
      const pendEx = expenses.filter((e) => e.status === 'PENDING_EXSEC').length;
      const pendChair = expenses.filter((e) => e.status === 'PENDING_CHAIRMAN').length;
      const salesTotal = transactionsList.reduce((sum, t) => sum + (Number(t.totalAmount) || 0), 0);
      out.push(
        {
          key: 'ex1',
          label: `Expenses in ${MONTHS[currentMonthIndex]} ${chartYear}`,
          value: formatCompactRwf(expensesThisMonth),
          sub: 'Total for current month',
          delta: null,
          up: true,
          color: TC.primary,
          bg: TC.primarySoft,
          icon: 'M3 10h18 M7 15h1m4 0h1 M3 6h18a1 1 0 011 1v10a1 1 0 01-1 1H3a1 1 0 01-1-1V7a1 1 0 011-1z',
        },
        {
          key: 'ex2',
          label: 'Contributions this month',
          value: formatCompactRwf(salesThisMonth),
          sub: `Total RMA contributions in ${MONTHS[currentMonthIndex]}`,
          delta: null,
          up: true,
          color: TC.primaryHover,
          bg: TC.primarySoft,
          icon: 'M12 2a10 10 0 100 20A10 10 0 0012 2z M12 6v6l4 2',
        },
        {
          key: 'ex3',
          label: 'Contributions done in total',
          value: formatCompactRwf(salesTotal),
          sub: `${transactionsList.length.toLocaleString()} recorded contribution(s)`,
          delta: null,
          up: true,
          color: TC.primary,
          bg: TC.primarySoft,
          icon: 'M5 12h14M12 5l7 7-7 7 M12 19l-7-7 7-7',
        },
        {
          key: 'ex4',
          label: 'Expenses pending review',
          value: (pendFin + pendEx + pendChair).toLocaleString(),
          sub: `${pendFin} finance · ${pendEx} ${ES_LABEL}${pendChair ? ` · ${pendChair} Chairman` : ''}`,
          delta: null,
          up: false,
          color: '#c05621',
          bg: '#fef4ec',
          icon: 'M12 9v4 M12 17h.01 M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z',
          path: '/expense-requests',
        }
      );
    }

    if (out.length === 0 && !isTraderDashboard) {
      out.push({
        key: 'empty',
        label: 'Dashboard',
        value: '—',
        sub: 'Use the menu for your available tools.',
        delta: null,
        up: true,
        color: '#64748b',
        bg: '#f1f5f9',
        icon: 'M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z M9 22V12h6v10',
      });
    }

    return out;
  }, [overview, scopedExpenses, scopedTransactions, mayManageAdminCatalog, canAccessExpenses, isTraderDashboard, isChairmanDashboard, traderMember, chartYear, currentMonthIndex, expensesThisMonth, salesThisMonth]);

  const mineralTypeBreakdown = useMemo(() => {
    void activityClock;
    const tx = Array.isArray(dashboardTransactions) ? dashboardTransactions : [];
    const currentMonth = new Date().getMonth();
    const currentYear = new Date().getFullYear();
    const grouped = new Map();

    tx.forEach((row) => {
      const rawDate = String(row.transactionDate || '');
      if (!rawDate) return;
      const d = new Date(rawDate);
      if (Number.isNaN(d.getTime())) return;
      if (d.getFullYear() !== currentYear || d.getMonth() !== currentMonth) return;
      const key = row.mineralName || row.mineralType || row.mineral || 'Other';
      const amount = Number(row.totalAmount) || 0;
      grouped.set(key, (grouped.get(key) || 0) + amount);
    });

    const items = [...grouped.entries()]
      .map(([label, value]) => ({ label: String(label), value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 5);

    const total = items.reduce((sum, item) => sum + item.value, 0);
    if (total <= 0) {
      return {
        total: 0,
        items: [],
        gradient: 'conic-gradient(#e2e8f0 0 100%)',
      };
    }

    let current = 0;
    const gradientStops = items.map((item, idx) => {
      const pct = (item.value / total) * 100;
      const start = current;
      current += pct;
      return `${DONUT_COLORS[idx % DONUT_COLORS.length]} ${start}% ${current}%`;
    });

    return {
      total,
      items: items.map((item, idx) => ({
        ...item,
        color: DONUT_COLORS[idx % DONUT_COLORS.length],
        pct: Math.round((item.value / total) * 1000) / 10,
      })),
      gradient: `conic-gradient(${gradientStops.join(', ')})`,
    };
  }, [dashboardTransactions, activityClock]);

  const recentContributionRows = useMemo(() => {
    const tx = Array.isArray(dashboardTransactions) ? dashboardTransactions : [];
    return [...tx]
      .sort((a, b) => {
        const da = String(a.transactionDate || '');
        const db = String(b.transactionDate || '');
        if (da !== db) return db.localeCompare(da);
        return (Number(b.id) || 0) - (Number(a.id) || 0);
      })
      .slice(0, isTraderDashboard ? 5 : 3);
  }, [dashboardTransactions, isTraderDashboard]);

  const traderInvoiceStats = useMemo(() => {
    if (!isTraderDashboard) return null;
    const invoices = Array.isArray(overview.invoices) ? overview.invoices : [];
    return {
      outstanding: invoices.reduce((sum, inv) => sum + (Number(inv.balanceDue) || 0), 0),
      issued: invoices.length,
      unpaid: invoices.filter((inv) => inv.status !== 'PAID').length,
    };
  }, [isTraderDashboard, overview.invoices]);

  const chairmanStats = useMemo(() => {
    if (!isChairmanDashboard) return null;
    const expenses = Array.isArray(scopedExpenses) ? scopedExpenses : [];
    const members = Array.isArray(overview.members) ? overview.members : [];
    const fieldVisits = Array.isArray(overview.fieldVisits) ? overview.fieldVisits : [];
    const inspections = Array.isArray(overview.environmentalInspections) ? overview.environmentalInspections : [];
    const incidents = Array.isArray(overview.miningIncidents) ? overview.miningIncidents : [];
    const recoveryCases = Array.isArray(overview.recoveryCases) ? overview.recoveryCases : [];
    const now = new Date();
    const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    const pendingChair = expenses.filter((e) => e.status === 'PENDING_CHAIRMAN');
    const pendingChairTotal = pendingChair.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    const pipelineExsec = expenses.filter(
      (e) => e.status === 'PENDING_EXSEC' && requiresChairmanApproval(e.amount)
    ).length;
    const openRecovery = recoveryCases.filter((c) => {
      const s = String(c.status || '').toUpperCase();
      return s !== 'CLOSED' && s !== 'RESOLVED';
    }).length;
    const recoveryOutstanding = recoveryCases.reduce(
      (sum, c) => sum + (Number(c.outstandingBalance ?? c.balanceDue ?? c.amountOutstanding) || 0),
      0
    );

    return {
      pendingChairCount: pendingChair.length,
      pendingChairTotal,
      pipelineExsec,
      activeMembers: members.filter((m) => String(m.status || '').toUpperCase() === 'ACTIVE').length,
      totalMembers: members.length,
      fieldVisitsMonth: fieldVisits.filter((v) => String(v.visitDate || '').startsWith(monthPrefix)).length,
      inspectionsMonth: inspections.filter((v) => String(v.visitDate || '').startsWith(monthPrefix)).length,
      openIncidents: incidents.filter((i) => {
        const s = String(i.investigationStatus || i.status || '').toUpperCase();
        return s !== 'CLOSED' && s !== 'RESOLVED';
      }).length,
      openRecovery,
      recoveryOutstanding,
    };
  }, [isChairmanDashboard, scopedExpenses, overview]);

  const chairmanPendingRows = useMemo(() => {
    if (!isChairmanDashboard) return [];
    const ex = Array.isArray(scopedExpenses) ? scopedExpenses : [];
    return ex
      .filter((e) => e.status === 'PENDING_CHAIRMAN')
      .sort((a, b) => {
        const amtDiff = (Number(b.amount) || 0) - (Number(a.amount) || 0);
        if (amtDiff !== 0) return amtDiff;
        const da = String(a.expenseDate || a.createdAt || '');
        const db = String(b.expenseDate || b.createdAt || '');
        if (da !== db) return db.localeCompare(da);
        return (Number(b.id) || 0) - (Number(a.id) || 0);
      })
      .slice(0, 8);
  }, [isChairmanDashboard, scopedExpenses]);

  const pendingExpenseRows = useMemo(() => {
    const ex = Array.isArray(scopedExpenses) ? scopedExpenses : [];
    return ex
      .filter((e) => {
        const status = String(e.status || '').toUpperCase();
        if (isChairmanDashboard) return status === 'PENDING_CHAIRMAN';
        return status === 'PENDING_FINANCE' || status === 'PENDING_EXSEC' || status === 'PENDING_CHAIRMAN';
      })
      .sort((a, b) => {
        const da = String(a.expenseDate || a.createdAt || '');
        const db = String(b.expenseDate || b.createdAt || '');
        if (da !== db) return db.localeCompare(da);
        return (Number(b.id) || 0) - (Number(a.id) || 0);
      })
      .slice(0, isChairmanDashboard ? 5 : 3);
  }, [scopedExpenses, isChairmanDashboard]);

  const welcomeStats = useMemo(() => {
    const expenses = scopedExpenses;
    const members = overview.members;

    const pendingExp =
      canAccessExpenses && Array.isArray(expenses)
        ? expenses.filter((e) => e.status === 'PENDING_FINANCE' || e.status === 'PENDING_EXSEC' || e.status === 'PENDING_CHAIRMAN').length
        : null;
    const activeMembers =
      mayManageAdminCatalog && Array.isArray(members)
        ? members.filter((m) => String(m.status || '').toUpperCase() === 'ACTIVE').length
        : null;

    return {
      pendingExp,
      activeMembers,
      salesThisMonth: monthlySales[currentMonthIndex] || 0,
      expensesThisMonth: monthlyExpenses[currentMonthIndex] || 0,
      salesYearTotal,
    };
  }, [overview, scopedExpenses, mayManageAdminCatalog, canAccessExpenses, monthlySales, monthlyExpenses, currentMonthIndex, salesYearTotal]);

  const ownFieldVisits = useMemo(() => {
    if (!isGeologistDashboard || !canAccessFieldVisits) return [];
    const visits = Array.isArray(overview.fieldVisits) ? overview.fieldVisits : [];
    return [...visits]
      .sort((a, b) => {
        const da = String(a.visitDate || a.createdAt || '');
        const db = String(b.visitDate || b.createdAt || '');
        if (da !== db) return db.localeCompare(da);
        return (Number(b.id) || 0) - (Number(a.id) || 0);
      })
      .slice(0, 8);
  }, [isGeologistDashboard, canAccessFieldVisits, overview.fieldVisits]);

  const ownEnvironmentalInspections = useMemo(() => {
    if (!isEnvironmentalistDashboard || !canAccessEnvironmentalInspections) return [];
    const rows = Array.isArray(overview.environmentalInspections) ? overview.environmentalInspections : [];
    return [...rows]
      .sort((a, b) => {
        const da = String(a.visitDate || a.createdAt || '');
        const db = String(b.visitDate || b.createdAt || '');
        if (da !== db) return db.localeCompare(da);
        return (Number(b.id) || 0) - (Number(a.id) || 0);
      })
      .slice(0, 8);
  }, [isEnvironmentalistDashboard, canAccessEnvironmentalInspections, overview.environmentalInspections]);

  const envAreaInspections = useMemo(() => {
    if (!isEnvironmentalCoordinatorDashboard || !canAccessEnvironmentalInspections) return [];
    return Array.isArray(overview.environmentalInspections) ? overview.environmentalInspections : [];
  }, [isEnvironmentalCoordinatorDashboard, canAccessEnvironmentalInspections, overview.environmentalInspections]);

  const envCoordinatorStats = useMemo(() => {
    const rows = envAreaInspections;
    const now = new Date();
    const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const sites = new Set(rows.map((r) => String(r.memberId)).filter(Boolean));
    const officers = new Set(rows.map((r) => String(r.staffId)).filter(Boolean));
    const thisMonth = rows.filter((r) => String(r.visitDate || '').startsWith(monthPrefix)).length;
    return { total: rows.length, sites: sites.size, officers: officers.size, thisMonth };
  }, [envAreaInspections]);

  const envInspectionCompanyChart = useMemo(() => {
    if (!showEnvironmentalInspectionChart) return [];
    const counts = new Map();
    for (const row of envAreaInspections) {
      const name = row.memberName || `Site #${row.memberId}`;
      counts.set(name, (counts.get(name) || 0) + 1);
    }
    return [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 8);
  }, [showEnvironmentalInspectionChart, envAreaInspections]);

  const envInspectionMonthlyTotals = useMemo(() => {
    if (!isEnvironmentalCoordinatorDashboard) return Array(12).fill(0);
    const months = Array(12).fill(0);
    const year = chartYear;
    for (const row of envAreaInspections) {
      const d = String(row.visitDate || '');
      if (!d.startsWith(String(year))) continue;
      const mi = Number(d.slice(5, 7)) - 1;
      if (mi >= 0 && mi < 12) months[mi] += 1;
    }
    return months;
  }, [isEnvironmentalCoordinatorDashboard, envAreaInspections, chartYear]);

  const envOfficerActivity = useMemo(() => {
    if (!isEnvironmentalCoordinatorDashboard) return [];
    const byStaff = new Map();
    for (const row of envAreaInspections) {
      const key = String(row.staffId ?? row.staffName ?? 'unknown');
      const name = row.staffName || `Officer #${row.staffId}`;
      if (!byStaff.has(key)) byStaff.set(key, { name, count: 0, lastDate: '' });
      const entry = byStaff.get(key);
      entry.count += 1;
      const d = String(row.visitDate || '');
      if (d > entry.lastDate) entry.lastDate = d;
    }
    return [...byStaff.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, 6);
  }, [isEnvironmentalCoordinatorDashboard, envAreaInspections]);

  const recentAreaInspections = useMemo(() => {
    if (!isEnvironmentalCoordinatorDashboard) return [];
    return [...envAreaInspections]
      .sort((a, b) => {
        const da = String(a.visitDate || a.createdAt || '');
        const db = String(b.visitDate || b.createdAt || '');
        if (da !== db) return db.localeCompare(da);
        return (Number(b.id) || 0) - (Number(a.id) || 0);
      })
      .slice(0, 8);
  }, [isEnvironmentalCoordinatorDashboard, envAreaInspections]);

  const staffAreaMiningIncidents = useMemo(() => {
    if (!viewsStaffAreaMiningIncidents) return [];
    return Array.isArray(overview.miningIncidents) ? overview.miningIncidents : [];
  }, [viewsStaffAreaMiningIncidents, overview.miningIncidents]);

  const staffAreaIncidentStats = useMemo(() => {
    const rows = staffAreaMiningIncidents;
    const now = new Date();
    const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const myRows = currentUserId != null
      ? rows.filter((row) => Number(row.staffId) === Number(currentUserId))
      : [];
    const open = rows.filter((row) => {
      const status = String(row.investigationStatus || '').toUpperCase();
      return status !== 'CLOSED';
    }).length;
    const injured = rows.reduce((sum, row) => sum + (Number(row.personsInjured) || 0), 0);
    const fatalities = rows.reduce((sum, row) => sum + (Number(row.fatalities) || 0), 0);
    const sites = new Set(rows.map((row) => String(row.memberId)).filter(Boolean));
    return {
      total: rows.length,
      thisMonth: rows.filter((row) => String(row.incidentDate || '').startsWith(monthPrefix)).length,
      myReports: myRows.length,
      myThisMonth: myRows.filter((row) => String(row.incidentDate || '').startsWith(monthPrefix)).length,
      open,
      injured,
      fatalities,
      sites: sites.size,
    };
  }, [staffAreaMiningIncidents, currentUserId]);

  const staffAreaIncidentMonthlyTotals = useMemo(() => {
    if (!viewsStaffAreaMiningIncidents) return Array(12).fill(0);
    const months = Array(12).fill(0);
    for (const row of staffAreaMiningIncidents) {
      const d = String(row.incidentDate || '');
      if (!d.startsWith(String(chartYear))) continue;
      const monthIndex = Number(d.slice(5, 7)) - 1;
      if (monthIndex >= 0 && monthIndex < 12) months[monthIndex] += 1;
    }
    return months;
  }, [viewsStaffAreaMiningIncidents, staffAreaMiningIncidents, chartYear]);

  const staffAreaIncidentSeverityChart = useMemo(() => {
    if (!viewsStaffAreaMiningIncidents) return [];
    const counts = new Map();
    for (const row of staffAreaMiningIncidents) {
      const label = severityLabel(row.severity);
      counts.set(label, (counts.get(label) || 0) + 1);
    }
    return [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [viewsStaffAreaMiningIncidents, staffAreaMiningIncidents]);

  const staffAreaIncidentCompanyChart = useMemo(() => {
    if (!viewsStaffAreaMiningIncidents) return [];
    const counts = new Map();
    for (const row of staffAreaMiningIncidents) {
      const name = row.memberName || `Site #${row.memberId}`;
      counts.set(name, (counts.get(name) || 0) + 1);
    }
    return [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 8);
  }, [viewsStaffAreaMiningIncidents, staffAreaMiningIncidents]);

  const recentAreaMiningIncidents = useMemo(() => {
    if (!viewsStaffAreaMiningIncidents) return [];
    return [...staffAreaMiningIncidents]
      .sort((a, b) => {
        const da = String(a.incidentDate || a.createdAt || '');
        const db = String(b.incidentDate || b.createdAt || '');
        if (da !== db) return db.localeCompare(da);
        return (Number(b.id) || 0) - (Number(a.id) || 0);
      })
      .slice(0, 8);
  }, [viewsStaffAreaMiningIncidents, staffAreaMiningIncidents]);

  const allAreaMiningIncidents = useMemo(() => {
    if (!viewsStaffAreaMiningIncidents) return [];
    return [...staffAreaMiningIncidents]
      .sort((a, b) => {
        const da = String(a.incidentDate || a.createdAt || '');
        const db = String(b.incidentDate || b.createdAt || '');
        if (da !== db) return db.localeCompare(da);
        return (Number(b.id) || 0) - (Number(a.id) || 0);
      });
  }, [viewsStaffAreaMiningIncidents, staffAreaMiningIncidents]);

  const geologistFieldVisits = useMemo(() => {
    if (!isGeologistDashboard || !canAccessFieldVisits) return [];
    return Array.isArray(overview.fieldVisits) ? overview.fieldVisits : [];
  }, [isGeologistDashboard, canAccessFieldVisits, overview.fieldVisits]);

  const geologistStats = useMemo(() => {
    const rows = geologistFieldVisits;
    const now = new Date();
    const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const sites = new Set(rows.map((row) => String(row.memberId)).filter(Boolean));
    const withPdf = rows.filter((row) => row.hasPdf).length;
    return {
      total: rows.length,
      thisMonth: rows.filter((row) => String(row.visitDate || '').startsWith(monthPrefix)).length,
      sites: sites.size,
      withPdf,
    };
  }, [geologistFieldVisits]);

  const geologistSiteChart = useMemo(() => {
    if (!isGeologistDashboard) return [];
    const counts = new Map();
    for (const row of geologistFieldVisits) {
      const name = row.memberName || `Site #${row.memberId}`;
      counts.set(name, (counts.get(name) || 0) + 1);
    }
    return [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 8);
  }, [isGeologistDashboard, geologistFieldVisits]);

  const geologistMonthlyTotals = useMemo(() => {
    if (!isGeologistDashboard) return Array(12).fill(0);
    const months = Array(12).fill(0);
    for (const row of geologistFieldVisits) {
      const d = String(row.visitDate || '');
      if (!d.startsWith(String(chartYear))) continue;
      const monthIndex = Number(d.slice(5, 7)) - 1;
      if (monthIndex >= 0 && monthIndex < 12) months[monthIndex] += 1;
    }
    return months;
  }, [isGeologistDashboard, geologistFieldVisits, chartYear]);

  const environmentalistInspections = useMemo(() => {
    if (!isEnvironmentalistDashboard || !canAccessEnvironmentalInspections) return [];
    return Array.isArray(overview.environmentalInspections) ? overview.environmentalInspections : [];
  }, [isEnvironmentalistDashboard, canAccessEnvironmentalInspections, overview.environmentalInspections]);

  const environmentalistStats = useMemo(() => {
    const rows = environmentalistInspections;
    const now = new Date();
    const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const sites = new Set(rows.map((row) => String(row.memberId)).filter(Boolean));
    return {
      total: rows.length,
      thisMonth: rows.filter((row) => String(row.visitDate || '').startsWith(monthPrefix)).length,
      sites: sites.size,
    };
  }, [environmentalistInspections]);

  const environmentalistSiteChart = useMemo(() => {
    if (!isEnvironmentalistDashboard) return [];
    const counts = new Map();
    for (const row of environmentalistInspections) {
      const name = row.memberName || `Site #${row.memberId}`;
      counts.set(name, (counts.get(name) || 0) + 1);
    }
    return [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 8);
  }, [isEnvironmentalistDashboard, environmentalistInspections]);

  const environmentalistMonthlyTotals = useMemo(() => {
    if (!isEnvironmentalistDashboard) return Array(12).fill(0);
    const months = Array(12).fill(0);
    for (const row of environmentalistInspections) {
      const d = String(row.visitDate || '');
      if (!d.startsWith(String(chartYear))) continue;
      const monthIndex = Number(d.slice(5, 7)) - 1;
      if (monthIndex >= 0 && monthIndex < 12) months[monthIndex] += 1;
    }
    return months;
  }, [isEnvironmentalistDashboard, environmentalistInspections, chartYear]);

  const staffExpenseStats = useMemo(() => {
    if (!viewsOwnExpensesOnly || !canAccessExpenses) return null;
    const rows = Array.isArray(scopedExpenses) ? scopedExpenses : [];
    const pending = rows.filter((row) => {
      const status = String(row.status || '').toUpperCase();
      return status.startsWith('PENDING_');
    }).length;
    const approved = rows.filter((row) => String(row.status || '').toUpperCase() === 'APPROVED').length;
    return { total: rows.length, pending, approved };
  }, [viewsOwnExpensesOnly, canAccessExpenses, scopedExpenses]);

  const ownMiningIncidents = useMemo(() => {
    if (!isMineEngineerDashboard || !canAccessMiningIncidents) return [];
    return [...staffAreaMiningIncidents]
      .filter((row) => currentUserId != null && Number(row.staffId) === currentUserId)
      .sort((a, b) => {
        const da = String(a.incidentDate || a.createdAt || '');
        const db = String(b.incidentDate || b.createdAt || '');
        if (da !== db) return db.localeCompare(da);
        return (Number(b.id) || 0) - (Number(a.id) || 0);
      })
      .slice(0, 8);
  }, [isMineEngineerDashboard, canAccessMiningIncidents, staffAreaMiningIncidents, currentUserId]);

  const incidentCompanyChart = useMemo(() => {
    if (viewsStaffAreaMiningIncidents) return staffAreaIncidentCompanyChart;
    if (!showMiningIncidentChart) return [];
    const rows = Array.isArray(overview.miningIncidents) ? overview.miningIncidents : [];
    const counts = new Map();
    for (const row of rows) {
      const name = row.memberName || `Site #${row.memberId}`;
      counts.set(name, (counts.get(name) || 0) + 1);
    }
    return [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 8);
  }, [viewsStaffAreaMiningIncidents, staffAreaIncidentCompanyChart, showMiningIncidentChart, overview.miningIncidents]);

  const recoveryCompanyChart = useMemo(() => {
    if (!showRecoveryCaseChart) return [];
    const rows = Array.isArray(overview.recoveryCases) ? overview.recoveryCases : [];
    const totals = new Map();
    for (const row of rows) {
      const name = row.memberName || `Trader #${row.memberId}`;
      const outstanding = Number(row.outstandingBalance) || 0;
      if (outstanding <= 0) continue;
      totals.set(name, (totals.get(name) || 0) + outstanding);
    }
    return [...totals.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 8);
  }, [showRecoveryCaseChart, overview.recoveryCases]);

  const ownRecoveryCases = useMemo(() => {
    if (!isRecoveryOfficerDashboard || !canAccessRecoveryCases) return [];
    const rows = Array.isArray(overview.recoveryCases) ? overview.recoveryCases : [];
    return [...rows]
      .filter((row) => currentUserId != null && Number(row.staffId) === currentUserId)
      .sort((a, b) => {
        const da = String(a.recoveryDate || a.createdAt || '');
        const db = String(b.recoveryDate || b.createdAt || '');
        if (da !== db) return db.localeCompare(da);
        return (Number(b.id) || 0) - (Number(a.id) || 0);
      })
      .slice(0, 8);
  }, [isRecoveryOfficerDashboard, canAccessRecoveryCases, overview.recoveryCases, currentUserId]);

  const recoveryRecentContributions = useMemo(() => {
    if (!isRecoveryOfficerDashboard || !canViewMineralTransactions) return [];
    const rows = Array.isArray(overview.transactions) ? overview.transactions : [];
    return [...rows]
      .sort((a, b) => {
        const da = String(a.transactionDate || a.createdAt || '');
        const db = String(b.transactionDate || b.createdAt || '');
        if (da !== db) return db.localeCompare(da);
        return (Number(b.id) || 0) - (Number(a.id) || 0);
      })
      .slice(0, 8);
  }, [isRecoveryOfficerDashboard, canViewMineralTransactions, overview.transactions]);

  const ownExpenseRequests = useMemo(() => {
    if (!viewsOwnExpensesOnly || !canAccessExpenses || !Array.isArray(scopedExpenses)) return [];
    return [...scopedExpenses]
      .sort((a, b) => {
        const da = String(a.expenseDate || a.createdAt || '');
        const db = String(b.expenseDate || b.createdAt || '');
        if (da !== db) return db.localeCompare(da);
        return (Number(b.id) || 0) - (Number(a.id) || 0);
      })
      .slice(0, 8);
  }, [viewsOwnExpensesOnly, canAccessExpenses, scopedExpenses]);

  const chartPeak = useMemo(() => {
    let maxIdx = 0;
    let maxVal = 0;
    monthlySales.forEach((v, i) => {
      if (v > maxVal) {
        maxVal = v;
        maxIdx = i;
      }
    });
    return { month: MONTHS[maxIdx], value: maxVal };
  }, [monthlySales]);

  if (loading) return <div className="rma-splash"><span className="splash-ring" />Loading…</div>;

  return (
    <div className="rma-root">

      {/* ── OVERLAY (mobile) ── */}
      {sideOpen && <div className="side-overlay" onClick={() => setSideOpen(false)} />}

      {/* ════════════════════════════════════
          SIDEBAR
      ════════════════════════════════════ */}
      <aside className={`rma-side${sideOpen ? ' side-open' : ''}`}>

        {/* brand */}
        <div className="side-brand">
          <img
            src={AUTH_LOGO_LIGHT_SRC}
            alt="RMA logo"
            className="side-logo"
            width={AUTH_LOGO_WIDTH}
            height={AUTH_LOGO_HEIGHT}
            decoding="async"
          />
          <div className="brand-text">
            <strong>RMA Portal</strong>
            <span>Rwanda Mining Assoc.</span>
          </div>
          <button type="button" className="side-close" onClick={() => setSideOpen(false)} aria-label="Close menu">
            <Ic d="M6 18L18 6M6 6l12 12" size={16} />
          </button>
        </div>

        {/* navigation groups */}
        <nav className="side-nav">
          {navGroups.map((grp) => {
            const groupHasActive = navGroupContainsPath(grp, location.pathname);
            const isGroupOpen = isNavGroupOpen(grp.label, groupHasActive);
            return (
              <div
                key={grp.label}
                className={`nav-group${isGroupOpen ? ' nav-group--open' : ''}${groupHasActive ? ' nav-group--active' : ''}`}
              >
                <button
                  type="button"
                  className="nav-group-toggle"
                  aria-expanded={isGroupOpen}
                  onClick={() => toggleNavGroup(grp.label, groupHasActive)}
                >
                  <span className="nav-group-label">{grp.label}</span>
                  <span className="nav-group-chevron" aria-hidden="true">
                    <Ic d="M6 9l6 6 6-6" size={14} />
                  </span>
                </button>
                <div className="nav-group-items" aria-hidden={!isGroupOpen}>
                  <div className="nav-group-items-inner">
                    {grp.items.map((item) => (
                      <button
                        type="button"
                        key={item.label}
                        className={`nav-item${isItemActive(item) ? ' nav-active' : ''}`}
                        onClick={() => {
                          setSideOpen(false);
                          if (item.path) navigate(item.path);
                        }}
                      >
                        <span className="nav-icon">
                          <Ic d={item.d} size={15} />
                        </span>
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </nav>

        {/* profile */}
        <div className="side-profile">
          <div className="profile-avatar">{initials}</div>
          <div className="profile-info">
            <strong>{accountLabel}</strong>
            <span>{user?.email || 'admin@rma.rw'}</span>
          </div>
          <button type="button" className="logout-btn" onClick={openLogoutModal} title="Sign out">
            <Ic d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" size={14} />
          </button>
        </div>
      </aside>

      {/* ════════════════════════════════════
          MAIN CONTENT
      ════════════════════════════════════ */}
      <div className="rma-main">

        {/* ── TOP BAR ── */}
        <header className={`rma-topbar${isDashboardHome ? ' rma-topbar--home' : ''}`}>
          <div className="topbar-left">
            <button type="button" className="hamburger" onClick={() => setSideOpen(true)} aria-label="Open menu">
              <Ic d="M4 6h16M4 12h16M4 18h16" size={20} />
            </button>
            <div className={`topbar-heading${isDashboardHome ? ' topbar-heading--home' : ''}`}>
              <h1 className="topbar-title">{pageHeading.title}</h1>
              {pageHeading.subtitle ? (
                <p className="topbar-desc">{pageHeading.subtitle}</p>
              ) : null}
            </div>
          </div>
          <div className="topbar-right">
            {isDashboardHome ? (
              <div className={`topbar-sync${overviewRefreshing ? ' topbar-sync--busy' : ''}`}>
                <span className="topbar-sync-text">
                  {overviewLoading
                    ? 'Loading data…'
                    : lastRefreshedAt
                      ? `Updated ${formatSyncedAt(lastRefreshedAt)}`
                      : 'Not synced yet'}
                </span>
                <button
                  type="button"
                  className="topbar-sync-btn"
                  disabled={overviewLoading || overviewRefreshing}
                  onClick={() => {
                    setOverviewRefreshing(true);
                    refreshOverview(true);
                  }}
                >
                  Refresh
                </button>
              </div>
            ) : null}
            {isDashboardHome ? (
              <div className="topbar-actions">
                <label className="topbar-period">
                  <span className="sr-only">Period</span>
                  <select
                    value={selectedPeriod}
                    onChange={(e) => setSelectedPeriod(e.target.value)}
                    aria-label="Select period"
                  >
                    {PERIOD_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            ) : null}
            <span className="role-badge">{formatRoleLabel(userRole) || 'Guest'}</span>
            <button type="button" className="topbar-bell" aria-label="Notifications">
              <Ic d="M18 8a6 6 0 10-12 0c0 7-3 8-3 8h18s-3-1-3-8 M13.73 21a2 2 0 01-3.46 0" size={16} />
              <span className="topbar-bell-dot" />
            </button>
            <div className="topbar-user">
              <span className="topbar-user-name">{accountLabel}</span>
              <div className="topbar-avatar" title={accountLabel}>{initials}</div>
            </div>
          </div>
        </header>

        {error && <p className="rma-err" role="alert">{error}</p>}

        {isUsersRoute && (canAccessUsers || isAdminUser) ? (
          <UsersPage embedded />
        ) : isMembersRoute && (canAccessMembers || isAdminUser) ? (
          <MembersPage
            embedded
            userRole={userRole}
            canCreateMembers={canCreateMembers}
            canMutateMember={(member) => canMutateMemberFor(userRole, member)}
          />
        ) : isMineralsRoute && (canAccessMembers || isAdminUser) ? (
          <MineralsPage embedded readOnly={!canCreateMembers && !isAdminUser} />
        ) : isVouchersRoute && (canAccessVouchersPage || isAdminUser) ? (
          <VouchersPage embedded />
        ) : isMineralTransactionsRoute && (canViewMineralTransactions || isAdminUser) ? (
          <MineralTransactionsPage
            embedded
            readOnly={!canRecordContributions && !isAdminUser}
            profileUser={user}
          />
        ) : isExpensesRoute && (canAccessExpenses || isAdminUser) ? (
          <ExpensesPage embedded />
        ) : isPettyCashRoute && (canAccessPettyCash || isAdminUser) ? (
          <PettyCashPage embedded />
        ) : isEmployeesRoute && (canAccessEmployees || isAdminUser) ? (
          <EmployeesPage embedded />
        ) : isInvoicesRoute && (canAccessInvoices || isAdminUser) ? (
          <InvoicePage embedded />
        ) : isMyInvoicesRoute && canViewOwnInvoices ? (
          <TraderInvoicesPage embedded />
        ) : isReportsRoute && (canViewReports || isAdminUser) ? (
          <ReportsPage
            embedded
            overview={overview}
            overviewLoading={overviewLoading}
            currentUserId={currentUserId}
            currentUser={user}
          />
        ) : isFieldVisitsRoute && (canAccessFieldVisits || isAdminUser) ? (
          <FieldVisitsPage
            embedded
            currentUserId={currentUserId}
            currentUser={user}
            isReviewer={canViewFieldVisitReports}
            canRecord={canRecordFieldVisits}
            canReviewReports={canReviewStaffReports}
          />
        ) : isEnvironmentalInspectionsRoute && (canAccessEnvironmentalInspections || isAdminUser) ? (
          <EnvironmentalInspectionsPage
            embedded
            currentUserId={currentUserId}
            currentUser={user}
            isReviewer={canViewEnvironmentalInspectionReports && !isEnvironmentalCoordinatorStaff}
            isCoordinatorView={isEnvironmentalCoordinatorStaff}
            canRecord={canRecordEnvironmentalInspections}
            canReviewReports={canReviewStaffReports}
          />
        ) : isMiningIncidentsRoute && (canAccessMiningIncidents || isAdminUser) ? (
          <MiningIncidentsPage
            embedded
            currentUserId={currentUserId}
            currentUser={user}
            isReviewer={canViewMiningIncidentReports}
            canRecord={canRecordMiningIncidents}
            canReviewReports={canReviewStaffReports}
          />
        ) : isRecoveryCasesRoute && (canAccessRecoveryCases || isAdminUser) ? (
          <RecoveryCasesPage
            embedded
            currentUserId={currentUserId}
            currentUser={user}
            isReviewer={canViewRecoveryCaseReports}
            canRecord={canRecordRecoveryCases}
            canReviewReports={canReviewStaffReports}
          />
        ) : isWeeklyReportsRoute && (canAccessWeeklyReports || canViewAllWeeklyReports || isAdminUser) ? (
          <WeeklyReportsPage
            embedded
            currentUserId={currentUserId}
            currentUser={user}
            isReviewer={canViewAllWeeklyReports}
            canSubmit={canSubmitWeeklyReports}
            canReviewReports={canReviewStaffReports}
          />
        ) : isTravelClearanceRoute && (canAccessTravelClearance || canReviewTravelClearances || isAdminUser) ? (
          <TravelClearancePage
            embedded
            currentUserId={currentUserId}
            currentUser={user}
            isReviewer={canReviewTravelClearances}
            canSubmit={canSubmitTravelClearance}
          />
        ) : isLeaveClearanceRoute && (canAccessLeaveClearance || canReviewLeaveClearances || isAdminUser) ? (
          <LeaveClearancePage
            embedded
            currentUserId={currentUserId}
            currentUser={user}
            isReviewer={canReviewLeaveClearances}
            canSubmit={canSubmitLeaveClearance}
          />
        ) : (
          <div className="dash-content">
            {/* ── WELCOME BANNER ── */}
            <section className={`dash-intro${isEnvironmentalCoordinatorDashboard ? ' dash-intro--env-coord' : ''}${isChairmanDashboard ? ' dash-intro--chairman' : ''}${isMineEngineerDashboard ? ' dash-intro--mine-engineer' : ''}`}>
              <div className="dash-intro-text">
                <h2>
                  {greetingForHour()}, {accountLabel.split(' ')[0] || accountLabel}
                </h2>
                <p>
                  {isGeologistDashboard
                    ? 'Record geology field visits and monitor all operational accidents reported in your operating area.'
                    : isEnvironmentalistDashboard
                    ? 'Record environmental site inspections with sector, cell, and village location details.'
                    : isEnvironmentalCoordinatorDashboard
                    ? 'Oversee environmental compliance across your operating area — track inspection coverage, site activity, and environmentalist performance.'
                    : isMineEngineerDashboard
                    ? 'Report operational accidents at mining companies and track incident trends by site.'
                    : isRecoveryOfficerDashboard
                    ? 'Log contribution recovery cases, monitor outstanding balances, and support finance with nationwide contribution oversight.'
                    : isStaffDashboard
                    ? 'Submit weekly activity reports and track your expense requests.'
                    : isTraderDashboard
                    ? 'Your mineral purchases, contribution history, and invoice payments.'
                    : isChairmanDashboard
                    ? `Executive overview of RMA performance, field operations, and final sign-off on expenses of ${chairmanApprovalThresholdLabel()} and above.`
                    : isFinanceDashboard
                    ? 'Monthly finance overview for expenses and RMA contributions.'
                    : isOperationDashboard
                    ? 'Operational overview for members, RMA contributions, and vouchers.'
                    : isAdminUser
                    ? 'Full portal access — members, finance, field operations, staff reports, and all reporting registers.'
                    : 'Summary of members, RMA contributions, vouchers, and expenses.'}
                </p>
              </div>
              {!isStaffDashboard || isStaffFunctionDashboard ? (
                <div className={`dash-intro-metrics${isEnvironmentalCoordinatorDashboard ? ' dash-intro-metrics--env-coord' : ''}${isChairmanDashboard ? ' dash-intro-metrics--chairman' : ''}${isMineEngineerDashboard ? ' dash-intro-metrics--mine-engineer' : ''}`}>
                  {isEnvironmentalCoordinatorDashboard ? (
                    <>
                      <div className="dash-metric">
                        <span className="dash-metric-label">Inspections this month</span>
                        <strong>{envCoordinatorStats.thisMonth.toLocaleString()}</strong>
                      </div>
                      <div className="dash-metric">
                        <span className="dash-metric-label">Mining sites covered</span>
                        <strong>{envCoordinatorStats.sites.toLocaleString()}</strong>
                      </div>
                      <div className="dash-metric">
                        <span className="dash-metric-label">Environmentalists active</span>
                        <strong>{envCoordinatorStats.officers.toLocaleString()}</strong>
                      </div>
                      <div className="dash-metric">
                        <span className="dash-metric-label">Total inspections</span>
                        <strong>{envCoordinatorStats.total.toLocaleString()}</strong>
                      </div>
                    </>
                  ) : isMineEngineerDashboard ? (
                    <>
                      <div className="dash-metric">
                        <span className="dash-metric-label">Incidents this month</span>
                        <strong>{staffAreaIncidentStats.thisMonth.toLocaleString()}</strong>
                      </div>
                      <div className="dash-metric">
                        <span className="dash-metric-label">My reports</span>
                        <strong>{staffAreaIncidentStats.myReports.toLocaleString()}</strong>
                      </div>
                      <div className="dash-metric">
                        <span className="dash-metric-label">Open investigations</span>
                        <strong>{staffAreaIncidentStats.open.toLocaleString()}</strong>
                      </div>
                      <div className="dash-metric">
                        <span className="dash-metric-label">Persons injured</span>
                        <strong>{staffAreaIncidentStats.injured.toLocaleString()}</strong>
                      </div>
                    </>
                  ) : isGeologistDashboard ? (
                    <>
                      <div className="dash-metric">
                        <span className="dash-metric-label">Visits this month</span>
                        <strong>{geologistStats.thisMonth.toLocaleString()}</strong>
                      </div>
                      <div className="dash-metric">
                        <span className="dash-metric-label">Area incidents</span>
                        <strong>{staffAreaIncidentStats.total.toLocaleString()}</strong>
                      </div>
                      <div className="dash-metric">
                        <span className="dash-metric-label">Open investigations</span>
                        <strong>{staffAreaIncidentStats.open.toLocaleString()}</strong>
                      </div>
                      <div className="dash-metric">
                        <span className="dash-metric-label">Persons injured</span>
                        <strong>{staffAreaIncidentStats.injured.toLocaleString()}</strong>
                      </div>
                    </>
                  ) : isEnvironmentalistDashboard ? (
                    <>
                      <div className="dash-metric">
                        <span className="dash-metric-label">Inspections this month</span>
                        <strong>{environmentalistStats.thisMonth.toLocaleString()}</strong>
                      </div>
                      <div className="dash-metric">
                        <span className="dash-metric-label">Sites covered</span>
                        <strong>{environmentalistStats.sites.toLocaleString()}</strong>
                      </div>
                      <div className="dash-metric">
                        <span className="dash-metric-label">Total inspections</span>
                        <strong>{environmentalistStats.total.toLocaleString()}</strong>
                      </div>
                      <div className="dash-metric">
                        <span className="dash-metric-label">Expense requests</span>
                        <strong>{staffExpenseStats?.total?.toLocaleString() ?? '—'}</strong>
                      </div>
                    </>
                  ) : isChairmanDashboard && chairmanStats ? (
                    <>
                      <div className="dash-metric dash-metric--chairman-priority">
                        <span className="dash-metric-label">Awaiting your approval</span>
                        <strong>{chairmanStats.pendingChairCount.toLocaleString()}</strong>
                      </div>
                      <div className="dash-metric">
                        <span className="dash-metric-label">Pending amount</span>
                        <strong>{formatCompactRwf(chairmanStats.pendingChairTotal)}</strong>
                      </div>
                      <div className="dash-metric">
                        <span className="dash-metric-label">Contributions this month</span>
                        <strong>{formatCompactRwf(welcomeStats.salesThisMonth)}</strong>
                      </div>
                      <div className="dash-metric">
                        <span className="dash-metric-label">Active members</span>
                        <strong>{chairmanStats.activeMembers.toLocaleString()}</strong>
                      </div>
                    </>
                  ) : (
                    <>
                  <div className="dash-metric">
                    <span className="dash-metric-label">
                      {isTraderDashboard ? 'My purchases this month' : 'Contributions this month'}
                    </span>
                    <strong>{formatCompactRwf(welcomeStats.salesThisMonth)}</strong>
                  </div>
                  {isTraderDashboard ? (
                    <>
                      <div className="dash-metric">
                        <span className="dash-metric-label">Outstanding invoices</span>
                        <strong>{formatCompactRwf(traderInvoiceStats?.outstanding || 0)}</strong>
                      </div>
                      <div className="dash-metric">
                        <span className="dash-metric-label">Invoices issued</span>
                        <strong>{traderInvoiceStats?.issued ?? '—'}</strong>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="dash-metric">
                        <span className="dash-metric-label">{isFinanceDashboard ? 'Expenses this month' : 'Expenses in review'}</span>
                        <strong>
                          {isFinanceDashboard
                            ? formatCompactRwf(welcomeStats.expensesThisMonth)
                            : (welcomeStats.pendingExp != null ? welcomeStats.pendingExp : '—')}
                        </strong>
                      </div>
                      <div className="dash-metric">
                        <span className="dash-metric-label">{isFinanceDashboard ? yearTotalMetricLabel(chartYear) : 'Active members'}</span>
                        <strong>
                          {isFinanceDashboard
                            ? formatCompactRwf(welcomeStats.salesYearTotal)
                            : (welcomeStats.activeMembers != null ? welcomeStats.activeMembers : '—')}
                        </strong>
                      </div>
                    </>
                  )}
                    </>
                  )}
                </div>
              ) : null}
            </section>

            {isGeologistDashboard ? (
              <nav className="dash-shortcuts" aria-label="Quick navigation">
                {canAccessWeeklyReports ? (
                  <button type="button" className="dash-shortcut" onClick={() => navigate('/weekly-reports')}>Weekly reports</button>
                ) : null}
                <button type="button" className="dash-shortcut" onClick={() => navigate('/field-visits')}>Field visits</button>
                {canViewAreaMiningIncidents ? (
                  <button
                    type="button"
                    className="dash-shortcut"
                    onClick={() => navigate('/reports', { state: { activeTab: 'area-mining-incidents' } })}
                  >
                    Area incidents
                  </button>
                ) : null}
                {canAccessExpenses ? (
                  <button type="button" className="dash-shortcut" onClick={() => navigate('/expense-requests')}>Expense requests</button>
                ) : null}
                {canViewReports ? (
                  <button type="button" className="dash-shortcut" onClick={() => navigate('/reports')}>Reports</button>
                ) : null}
              </nav>
            ) : null}
            {isEnvironmentalCoordinatorDashboard ? (
              <nav className="dash-shortcuts" aria-label="Quick navigation">
                {canAccessWeeklyReports ? (
                  <button type="button" className="dash-shortcut" onClick={() => navigate('/weekly-reports')}>Weekly reports</button>
                ) : null}
                <button type="button" className="dash-shortcut" onClick={() => navigate('/environmental-inspections')}>Environmental inspections</button>
                {canViewReports ? (
                  <button type="button" className="dash-shortcut" onClick={() => navigate('/reports', { state: { activeTab: 'environmental-inspections' } })}>Inspection reports</button>
                ) : null}
                {canAccessExpenses ? (
                  <button type="button" className="dash-shortcut" onClick={() => navigate('/expense-requests')}>Expense requests</button>
                ) : null}
              </nav>
            ) : null}
            {isEnvironmentalistDashboard ? (
              <nav className="dash-shortcuts" aria-label="Quick navigation">
                {canAccessWeeklyReports ? (
                  <button type="button" className="dash-shortcut" onClick={() => navigate('/weekly-reports')}>Weekly reports</button>
                ) : null}
                <button type="button" className="dash-shortcut" onClick={() => navigate('/environmental-inspections')}>Environmental inspections</button>
                {canAccessExpenses ? (
                  <button type="button" className="dash-shortcut" onClick={() => navigate('/expense-requests')}>Expense requests</button>
                ) : null}
                {canViewReports ? (
                  <button type="button" className="dash-shortcut" onClick={() => navigate('/reports')}>Reports</button>
                ) : null}
              </nav>
            ) : null}
            {isMineEngineerDashboard ? (
              <nav className="dash-shortcuts" aria-label="Quick navigation">
                {canAccessWeeklyReports ? (
                  <button type="button" className="dash-shortcut" onClick={() => navigate('/weekly-reports')}>Weekly reports</button>
                ) : null}
                <button type="button" className="dash-shortcut" onClick={() => navigate('/mining-incidents')}>Mining incidents</button>
                {canAccessExpenses ? (
                  <button type="button" className="dash-shortcut" onClick={() => navigate('/expense-requests')}>Expense requests</button>
                ) : null}
                {canViewReports ? (
                  <button type="button" className="dash-shortcut" onClick={() => navigate('/reports')}>Reports</button>
                ) : null}
              </nav>
            ) : null}
            {isRecoveryOfficerDashboard ? (
              <nav className="dash-shortcuts" aria-label="Quick navigation">
                {canAccessWeeklyReports ? (
                  <button type="button" className="dash-shortcut" onClick={() => navigate('/weekly-reports')}>Weekly reports</button>
                ) : null}
                <button type="button" className="dash-shortcut" onClick={() => navigate('/recovery-cases')}>Recovery cases</button>
                <button type="button" className="dash-shortcut" onClick={() => navigate('/mineral-transactions')}>RMA Contribution</button>
                {canAccessExpenses ? (
                  <button type="button" className="dash-shortcut" onClick={() => navigate('/expense-requests')}>Expense requests</button>
                ) : null}
                {canViewReports ? (
                  <button type="button" className="dash-shortcut" onClick={() => navigate('/reports')}>Reports</button>
                ) : null}
              </nav>
            ) : null}
            {isStaffDashboard && !isStaffFunctionDashboard && canAccessWeeklyReports ? (
              <nav className="dash-shortcuts" aria-label="Quick navigation">
                <button type="button" className="dash-shortcut" onClick={() => navigate('/weekly-reports')}>Weekly reports</button>
                {canAccessTravelClearance ? (
                  <button type="button" className="dash-shortcut" onClick={() => navigate('/travel-clearance')}>Travel clearance</button>
                ) : null}
                {canAccessLeaveClearance ? (
                  <button type="button" className="dash-shortcut" onClick={() => navigate('/leave-clearance')}>Leave clearance</button>
                ) : null}
                {canAccessExpenses ? (
                  <button type="button" className="dash-shortcut" onClick={() => navigate('/expense-requests')}>Expense requests</button>
                ) : null}
              </nav>
            ) : null}
            {isTraderDashboard ? (
              <nav className="dash-shortcuts" aria-label="Quick navigation">
                <button type="button" className="dash-shortcut" onClick={() => navigate('/my-invoices')}>My Invoices</button>
                <button type="button" className="dash-shortcut" onClick={() => navigate('/mineral-transactions')}>RMA Contribution</button>
                <button type="button" className="dash-shortcut" onClick={() => navigate('/reports')}>Reports</button>
              </nav>
            ) : null}
            {isChairmanDashboard ? (
              <nav className="dash-shortcuts" aria-label="Quick navigation">
                <button type="button" className="dash-shortcut dash-shortcut--chairman" onClick={() => navigate('/expense-requests')}>
                  Review approvals
                </button>
                {canViewAllWeeklyReports ? (
                  <button type="button" className="dash-shortcut" onClick={() => navigate('/weekly-reports')}>Staff weekly reports</button>
                ) : null}
                {canReviewTravelClearances ? (
                  <button type="button" className="dash-shortcut" onClick={() => navigate('/travel-clearance')}>Travel clearance</button>
                ) : null}
                {canReviewLeaveClearances ? (
                  <button type="button" className="dash-shortcut" onClick={() => navigate('/leave-clearance')}>Leave clearance</button>
                ) : null}
                <button type="button" className="dash-shortcut" onClick={() => navigate('/reports', { state: { activeTab: 'expenses' } })}>Expense reports</button>
                <button type="button" className="dash-shortcut" onClick={() => navigate('/reports', { state: { activeTab: 'supply' } })}>UMUSANZU</button>
                <button type="button" className="dash-shortcut" onClick={() => navigate('/mineral-transactions')}>Contributions</button>
                <button type="button" className="dash-shortcut" onClick={() => navigate('/reports')}>All reports</button>
              </nav>
            ) : null}
            {!isStaffDashboard && !isTraderDashboard && !isChairmanDashboard && (canAccessMembers || canAccessExpenses) ? (
              <nav className="dash-shortcuts" aria-label="Quick navigation">
                {canAccessUsers ? (
                  <button type="button" className="dash-shortcut" onClick={() => navigate('/users')}>Users</button>
                ) : null}
                {canAccessMembers ? (
                  <>
                    <button type="button" className="dash-shortcut" onClick={() => navigate('/members')}>Members</button>
                    <button type="button" className="dash-shortcut" onClick={() => navigate('/minerals')}>Minerals</button>
                    <button type="button" className="dash-shortcut" onClick={() => navigate('/mineral-transactions')}>RMA Contribution</button>
                  </>
                ) : null}
                {canAccessExpenses ? (
                  <button type="button" className="dash-shortcut" onClick={() => navigate('/expense-requests')}>Expense Requests</button>
                ) : null}
                {canViewMineralTransactions && !canAccessMembers ? (
                  <button type="button" className="dash-shortcut" onClick={() => navigate('/mineral-transactions')}>RMA Contribution</button>
                ) : null}
                {canViewReports ? (
                  <button type="button" className="dash-shortcut" onClick={() => navigate('/reports')}>Reports</button>
                ) : null}
                {canAccessPettyCash ? (
                  <button type="button" className="dash-shortcut" onClick={() => navigate('/petty-cash')}>Daily Expenses</button>
                ) : null}
                {canAccessEmployees ? (
                  <button type="button" className="dash-shortcut" onClick={() => navigate('/employees')}>Employees</button>
                ) : null}
                {isAdminUser ? (
                  <>
                    <button type="button" className="dash-shortcut" onClick={() => navigate('/weekly-reports')}>Weekly reports</button>
                    <button type="button" className="dash-shortcut" onClick={() => navigate('/travel-clearance')}>Travel clearance</button>
                    <button type="button" className="dash-shortcut" onClick={() => navigate('/leave-clearance')}>Leave clearance</button>
                    <button type="button" className="dash-shortcut" onClick={() => navigate('/field-visits')}>Field visits</button>
                    <button type="button" className="dash-shortcut" onClick={() => navigate('/environmental-inspections')}>Environmental inspections</button>
                    <button type="button" className="dash-shortcut" onClick={() => navigate('/mining-incidents')}>Mining incidents</button>
                    <button type="button" className="dash-shortcut" onClick={() => navigate('/recovery-cases')}>Recovery cases</button>
                    <button type="button" className="dash-shortcut" onClick={() => navigate('/reports', { state: { activeTab: 'field-visits' } })}>Field visit reports</button>
                    <button type="button" className="dash-shortcut" onClick={() => navigate('/reports', { state: { activeTab: 'environmental-inspections' } })}>Inspection reports</button>
                    <button type="button" className="dash-shortcut" onClick={() => navigate('/reports', { state: { activeTab: 'mining-incidents' } })}>Incident reports</button>
                    <button type="button" className="dash-shortcut" onClick={() => navigate('/reports', { state: { activeTab: 'recovery-cases' } })}>Recovery reports</button>
                  </>
                ) : null}
              </nav>
            ) : null}

            {showMiningIncidentChart && !viewsStaffAreaMiningIncidents && !isChairmanDashboard && !isOperationDashboard ? (
              <section className="chart-card mine-incident-chart-card">
                <div className="card-head">
                  <div>
                    <h3>{isMiningIncidentChartReviewer ? 'Mining companies with most incidents' : 'Companies with most incidents'}</h3>
                    <span>
                      {isMiningIncidentChartReviewer
                        ? 'Incident counts by mining company across all reported operational accidents'
                        : 'Incident counts by mining company in your operating area'}
                    </span>
                  </div>
                  {isMineEngineerDashboard ? (
                    <button type="button" className="btn-primary" onClick={() => navigate('/mining-incidents')}>
                      Report incident
                    </button>
                  ) : canAccessMiningIncidents ? (
                    <button type="button" className="btn-primary" onClick={() => navigate('/mining-incidents')}>
                      Open incidents
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => navigate('/reports', { state: { activeTab: 'mining-incidents' } })}
                    >
                      View reports
                    </button>
                  )}
                </div>
                <IncidentCompanyChart
                  rows={incidentCompanyChart}
                  emptyMessage={
                    isMiningIncidentChartReviewer
                      ? 'No incident data to chart yet. Counts will appear once mine engineers record operational accidents.'
                      : undefined
                  }
                />
              </section>
            ) : null}

            {showRecoveryCaseChart && !isRecoveryOfficerDashboard && !isOperationDashboard ? (
              <section className="chart-card mine-incident-chart-card">
                <div className="card-head">
                  <div>
                    <h3>Traders with highest outstanding recovery</h3>
                    <span>Total outstanding balance by mineral trader across open recovery cases</span>
                  </div>
                  {canAccessRecoveryCases ? (
                    <button type="button" className="btn-primary" onClick={() => navigate('/recovery-cases')}>
                      Open recovery cases
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => navigate('/reports', { state: { activeTab: 'recovery-cases' } })}
                    >
                      View reports
                    </button>
                  )}
                </div>
                <CompanyMetricBarChart
                  rows={recoveryCompanyChart}
                  valueLabel="rwf"
                  emptyMessage="No outstanding recovery balances to chart yet."
                />
              </section>
            ) : null}

            {!isStaffDashboard ? (
              <>
                {isChairmanDashboard ? (
                  <section className="chairman-approval-panel" aria-labelledby="chairman-approval-heading">
                    <div className="chairman-approval-head">
                      <div>
                        <h3 id="chairman-approval-heading">High-value expense approvals</h3>
                        <p>
                          Final sign-off required on requests of {chairmanApprovalThresholdLabel()} and above after Finance and {ES_LABEL} review.
                        </p>
                      </div>
                      <div className="chairman-approval-head-actions">
                        <span className="chairman-threshold-badge">{chairmanApprovalThresholdLabel()}+</span>
                        <button type="button" className="btn-primary" onClick={() => navigate('/expense-requests')}>
                          Open expense requests
                        </button>
                      </div>
                    </div>
                    {chairmanStats && chairmanStats.pipelineExsec > 0 ? (
                      <p className="chairman-pipeline-note">
                        {chairmanStats.pipelineExsec} high-value request{chairmanStats.pipelineExsec === 1 ? '' : 's'} currently with {ES_LABEL} — will reach you after executive secretary approval.
                      </p>
                    ) : null}
                    <div className="tbl-wrap">
                      <table className="chairman-approval-table">
                        <thead>
                          <tr>
                            <th>Reference</th>
                            <th>Submitted by</th>
                            <th>Category</th>
                            <th>{ES_LABEL} approver</th>
                            <th>Amount</th>
                            <th>Date</th>
                          </tr>
                        </thead>
                        <tbody>
                          {chairmanPendingRows.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="compact-empty-cell">
                                No expense requests awaiting your approval. High-value items appear here after {ES_LABEL} sign-off.
                              </td>
                            </tr>
                          ) : (
                            chairmanPendingRows.map((row) => (
                              <tr key={`chair-pending-${row.id}`}>
                                <td>
                                  <button
                                    type="button"
                                    className="chairman-ref-link"
                                    onClick={() => navigate('/expense-requests')}
                                  >
                                    {row.reference || `EXP-${row.id}`}
                                  </button>
                                </td>
                                <td>{row.staffName || '—'}</td>
                                <td>{String(row.category || 'General').replace(/_/g, ' ')}</td>
                                <td>{row.exsecApproverName || '—'}</td>
                                <td className="chairman-amount-cell">{formatRwf(Number(row.amount) || 0)}</td>
                                <td>{String(row.expenseDate || '').slice(0, 10) || '—'}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </section>
                ) : null}

                {isChairmanDashboard && chairmanStats ? (
                  <section className="chairman-system-row" aria-label="Operational overview">
                    <article className="chairman-system-card">
                      <span className="chairman-system-label">Field visits this month</span>
                      <strong>{chairmanStats.fieldVisitsMonth.toLocaleString()}</strong>
                      <span className="chairman-system-hint">Geology site activity</span>
                    </article>
                    <article className="chairman-system-card">
                      <span className="chairman-system-label">Environmental inspections</span>
                      <strong>{chairmanStats.inspectionsMonth.toLocaleString()}</strong>
                      <span className="chairman-system-hint">This month</span>
                    </article>
                    <article className="chairman-system-card">
                      <span className="chairman-system-label">Open mining incidents</span>
                      <strong>{chairmanStats.openIncidents.toLocaleString()}</strong>
                      <span className="chairman-system-hint">Under investigation</span>
                    </article>
                    <article className="chairman-system-card chairman-system-card--accent">
                      <span className="chairman-system-label">Recovery cases open</span>
                      <strong>{chairmanStats.openRecovery.toLocaleString()}</strong>
                      <span className="chairman-system-hint">
                        {chairmanStats.recoveryOutstanding > 0
                          ? `${formatCompactRwf(chairmanStats.recoveryOutstanding)} outstanding`
                          : 'Contribution follow-ups'}
                      </span>
                    </article>
                  </section>
                ) : null}

                {/* ── KPI CARDS ── */}
                <section className="kpi-grid" aria-busy={overviewLoading}>
                  {overviewLoading
                    ? [0, 1, 2, 3].map((i) => (
                        <article key={`kpi-skel-${i}`} className="kpi-card kpi-card--skeleton" aria-hidden>
                          <div className="kpi-card-inner">
                            <div className="kpi-skel-icon" />
                            <div className="kpi-skel-body">
                              <span className="kpi-skel-line kpi-skel-line--sm" />
                              <span className="kpi-skel-line kpi-skel-line--lg" />
                              <span className="kpi-skel-line kpi-skel-line--md" />
                            </div>
                          </div>
                        </article>
                      ))
                    : kpiCards.map((s) => {
                        const className = `kpi-card${(s.key === 'ex4' || s.key === 'pending-exp' || s.key === 'ch-pending') ? ' kpi-card--attention' : ''}${s.path ? ' kpi-card--action' : ''}`;
                        const content = (
                          <>
                            <div className="kpi-icon" style={{ color: s.color }}>
                              <Ic d={s.icon} size={18} />
                            </div>
                            <div className="kpi-body">
                              <span className="kpi-label">{s.label}</span>
                              <strong className="kpi-value">{s.value}</strong>
                              <p className="kpi-sub">{s.sub}</p>
                            </div>
                            {s.delta ? (
                              <div className={`kpi-delta ${s.up ? 'up' : 'down'}`}>
                                <Ic d={s.up ? 'M5 15l7-7 7 7' : 'M19 9l-7 7-7-7'} size={10} />
                                {s.delta}
                              </div>
                            ) : null}
                          </>
                        );

                        if (s.path) {
                          return (
                            <button
                              key={s.key}
                              type="button"
                              className={className}
                              onClick={() => navigate(s.path)}
                              aria-label={`${s.label}: ${s.value}. Open ${KPI_PATH_LABELS[s.path] || 'page'}.`}
                            >
                              {content}
                            </button>
                          );
                        }

                        return (
                          <article key={s.key} className={className}>
                            {content}
                          </article>
                        );
                      })}
                </section>

                {/* ── MIDDLE ROW ── */}
                <section className="mid-row">

          {/* mineral contributions chart (from API) */}
          <article className="chart-card sales-chart-card">
            <div className="card-head">
              <div>
                <h3>RMA contributions by month</h3>
                <span>
                  {isTraderDashboard
                    ? `Your purchases · Year ${chartYear}`
                    : mayManageAdminCatalog
                    ? `Year ${chartYear} · from recorded contributions`
                    : 'Totals appear when you can access transaction data'}
                </span>
              </div>
              <span className="card-head-meta">Rwf</span>
            </div>
            <div className="sales-chart-metrics">
              <div className="sales-metric-item">
                <p>Current month</p>
                <strong>{formatCompactRwf(salesThisMonth)}</strong>
              </div>
              <div className="sales-metric-item">
                <p>{yearTotalMetricLabel(chartYear)}</p>
                <strong>{formatCompactRwf(salesYearTotal)}</strong>
              </div>
              <div className="sales-metric-item">
                <p>Peak month</p>
                <strong className={chartPeak.value > 0 ? 'cm-highlight' : 'cm-muted'}>
                  {chartPeak.value > 0 ? `${chartPeak.month} · ${formatCompactRwf(chartPeak.value)}` : '—'}
                </strong>
              </div>
              <div className="sales-metric-item">
                <p>Monthly average</p>
                <strong>{formatCompactRwf(avgMonthlySales)}</strong>
              </div>
              <div className="sales-metric-item">
                <p>Contributions this year</p>
                <strong>{salesTxThisYear.toLocaleString()}</strong>
              </div>
            </div>
            <SalesMonthlyChart monthlyTotals={monthlySales} year={chartYear} />
            <div className="sales-top-months">
              <span className="sales-top-months-label">Top months</span>
              {topSalesMonths.length === 0 ? (
                <span className="sales-top-month-chip">
                  {isTraderDashboard ? 'No purchase data yet' : 'No contribution data yet'}
                </span>
              ) : (
                topSalesMonths.map((m) => (
                  <span key={m.month} className="sales-top-month-chip">
                    {m.month}: {formatCompactRwf(m.value)}
                  </span>
                ))
              )}
            </div>
          </article>

          {/* right analytics column */}
          <div className={`right-col${isTraderDashboard ? ' right-col--trader' : ''}`}>

            {isFinanceDashboard || isChairmanDashboard ? (
              <article className="compliance-card expenses-chart-card">
                <div className="card-head">
                  <div>
                    <h3>Expenses by month</h3>
                    <span>{`Year ${chartYear} · from recorded expenses`}</span>
                  </div>
                  <span className="card-head-meta">Rwf</span>
                </div>
                <div className="expenses-chart-metrics">
                  <div className="expenses-metric-item">
                    <p>Current month</p>
                    <strong>{formatCompactRwf(expensesThisMonth)}</strong>
                  </div>
                  <div className="expenses-metric-item">
                    <p>{yearTotalMetricLabel(chartYear)}</p>
                    <strong>{formatCompactRwf(expensesYearTotal)}</strong>
                  </div>
                  <div className="expenses-metric-item">
                    <p>Peak month</p>
                    <strong>{expensePeak.value > 0 ? `${expensePeak.month} · ${formatCompactRwf(expensePeak.value)}` : '—'}</strong>
                  </div>
                  <div className="expenses-metric-item">
                    <p>Monthly average</p>
                    <strong>{formatCompactRwf(avgMonthlyExpense)}</strong>
                  </div>
                </div>
                <ExpenseMonthlyChart monthlyTotals={monthlyExpenses} year={chartYear} />
                <div className="expenses-top-months">
                  <span className="expenses-top-months-label">Top months</span>
                  {topExpenseMonths.length === 0 ? (
                    <span className="expenses-top-month-chip">No expense data yet</span>
                  ) : (
                    topExpenseMonths.map((m) => (
                      <span key={m.month} className="expenses-top-month-chip">
                        {m.month}: {formatCompactRwf(m.value)}
                      </span>
                    ))
                  )}
                </div>
              </article>
            ) : (
              <article className="compliance-card mineral-type-card">
                <div className="card-head">
                  <div>
                    <h3>Contributions by mineral type</h3>
                    <span>{isTraderDashboard ? 'Your purchases this month' : 'This month'}</span>
                  </div>
                </div>
                <div className="mineral-type-content">
                  <div
                    className="mineral-type-donut"
                    style={{ background: mineralTypeBreakdown.gradient }}
                    aria-hidden="true"
                  >
                    <div className="mineral-type-donut-hole">
                      <strong>{formatCompactRwf(mineralTypeBreakdown.total)}</strong>
                    </div>
                  </div>
                  <ul className="mineral-type-legend">
                    {mineralTypeBreakdown.items.length === 0 ? (
                      <li className="mineral-type-empty">
                        {isTraderDashboard ? 'No purchases recorded for you this month.' : 'No monthly contribution data yet.'}
                      </li>
                    ) : (
                      mineralTypeBreakdown.items.map((item) => (
                        <li key={item.label}>
                          <span className="mineral-type-dot" style={{ backgroundColor: item.color }} />
                          <div>
                            <strong>{item.label}</strong>
                            <span>
                              {formatCompactRwf(item.value)} ({item.pct}%)
                            </span>
                          </div>
                        </li>
                      ))
                    )}
                  </ul>
                </div>
              </article>
            )}

            {isTraderDashboard ? (
              <article className="table-card compact-table-card trader-recent-contributions">
                <div className="card-head">
                  <div>
                    <h3>Recent contributions</h3>
                    <span>Your latest mineral purchases</span>
                  </div>
                </div>
                <div className="tbl-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Mining company</th>
                        <th>Mineral</th>
                        <th>Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recentContributionRows.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="compact-empty-cell">No purchase records yet.</td>
                        </tr>
                      ) : (
                        recentContributionRows.map((row) => (
                          <tr key={`recent-tx-${row.id}`}>
                            <td>{String(row.transactionDate || '').slice(0, 10) || '—'}</td>
                            <td>{row.sellerName || '—'}</td>
                            <td>{row.mineralName || row.mineralType || row.mineral || '—'}</td>
                            <td>{formatCompactRwf(Number(row.totalAmount) || 0)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </article>
            ) : null}
          </div>
                </section>

                {showSupplierSupplyChart ? (
                  <section className="supplier-chart-row">
                    <article className="chart-card sales-chart-card">
                      <div className="card-head">
                        <div>
                          <h3>Mining company deliveries</h3>
                          <span>
                            {`Year ${supplierChartYear} · from recorded deliveries`}
                            {!isAllSuppliersView && selectedDashboardSupplier?.companyName
                              ? ` · ${selectedDashboardSupplier.companyName}`
                              : ''}
                          </span>
                        </div>
                        <div className="supplier-deliveries-head-tools">
                          <select
                            className="supplier-deliveries-select"
                            value={dashboardSupplierId}
                            onChange={(e) => setDashboardSupplierId(e.target.value)}
                            aria-label="Filter by mining company"
                          >
                            <option value="all">All mining companies</option>
                            {miningCompanies.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.companyName || `Member #${m.id}`}
                              </option>
                            ))}
                          </select>
                          {canViewReports && !isAllSuppliersView && dashboardSupplierId ? (
                            <button
                              type="button"
                              className="supplier-deliveries-cert-btn"
                              onClick={() => navigate('/reports', {
                                state: {
                                  activeTab: 'supply',
                                  supplySellerId: dashboardSupplierId,
                                  dateFrom: selectedPeriodMeta.dateFrom,
                                  dateTo: selectedPeriodMeta.dateTo,
                                },
                              })}
                            >
                              UMUSANZU
                            </button>
                          ) : null}
                          <span className="card-head-meta">KG</span>
                        </div>
                      </div>
                      <div className="sales-chart-metrics">
                        <div className="sales-metric-item">
                          <p>{selectedPeriodMeta.label}</p>
                          <strong>{formatSupplierQty(supplierPeriodQty)} kg</strong>
                        </div>
                        <div className="sales-metric-item">
                          <p>{yearTotalMetricLabel(supplierChartYear)}</p>
                          <strong>{formatSupplierQty(supplierYearQty)} kg</strong>
                        </div>
                        <div className="sales-metric-item">
                          <p>Peak month</p>
                          <strong className={supplierPeak.value > 0 ? 'cm-highlight' : 'cm-muted'}>
                            {supplierPeak.value > 0
                              ? `${supplierPeak.month} · ${formatSupplierQty(supplierPeak.value)} kg`
                              : '—'}
                          </strong>
                        </div>
                        <div className="sales-metric-item">
                          <p>Monthly average</p>
                          <strong>{formatSupplierQty(avgMonthlySupplierQty)} kg</strong>
                        </div>
                        <div className="sales-metric-item">
                          <p>Deliveries this year</p>
                          <strong>{supplierDeliveriesYear.toLocaleString()}</strong>
                        </div>
                      </div>
                      <SupplierDeliveryLineChart
                        monthlyTotals={supplierMonthlyQty}
                        year={supplierChartYear}
                        highlightMonthIndex={supplierPeriodIndex}
                      />
                      <div className="sales-top-months">
                        <span className="sales-top-months-label">
                          {isAllSuppliersView ? 'Top months' : 'Filtered company'}
                        </span>
                        {!isAllSuppliersView ? (
                          <button
                            type="button"
                            className="sales-top-month-chip sales-top-month-chip--action"
                            onClick={() => setDashboardSupplierId('all')}
                          >
                            {selectedDashboardSupplier?.companyName || 'Selected'}: Clear filter
                          </button>
                        ) : topSupplierMonths.length === 0 ? (
                          <span className="sales-top-month-chip">No delivery data yet</span>
                        ) : (
                          topSupplierMonths.map((m) => (
                            <span key={m.month} className="sales-top-month-chip">
                              {m.month}: {formatSupplierQty(m.value)} kg
                            </span>
                          ))
                        )}
                      </div>
                      {isAllSuppliersView && topSuppliersDisplay.length > 0 ? (
                        <div className="sales-top-months supplier-top-companies">
                          <span className="sales-top-months-label">Top mining companies</span>
                          {topSuppliersDisplay.map((s) => (
                            <button
                              key={String(s.id)}
                              type="button"
                              className="sales-top-month-chip sales-top-month-chip--action"
                              onClick={() => setDashboardSupplierId(String(s.id))}
                            >
                              {s.name}: {formatSupplierQty(s.qty)} kg
                            </button>
                          ))}
                          {moreSuppliersCount > 0 ? (
                            <span className="sales-top-month-chip">
                              {moreSuppliersCount} more {moreSuppliersCount === 1 ? 'company' : 'companies'}
                            </span>
                          ) : null}
                        </div>
                      ) : null}
                    </article>
                  </section>
                ) : null}

                <section className={`bottom-row${isTraderDashboard ? ' bottom-row--trader' : ''}`}>
                  {!isTraderDashboard ? (
                    <article className="table-card compact-table-card">
                      <div className="card-head">
                        <div>
                          <h3>Recent contributions</h3>
                        </div>
                      </div>
                      <div className="tbl-wrap">
                        <table>
                          <thead>
                            <tr>
                              <th>Date</th>
                              <th>Member</th>
                              <th>Mineral</th>
                              <th>Amount</th>
                            </tr>
                          </thead>
                          <tbody>
                            {recentContributionRows.length === 0 ? (
                              <tr>
                                <td colSpan={4} className="compact-empty-cell">No contribution records yet.</td>
                              </tr>
                            ) : (
                              recentContributionRows.map((row) => (
                                <tr key={`recent-tx-${row.id}`}>
                                  <td>{String(row.transactionDate || '').slice(0, 10) || '—'}</td>
                                  <td>{row.sellerName || row.buyerName || '—'}</td>
                                  <td>{row.mineralName || row.mineralType || row.mineral || '—'}</td>
                                  <td>{formatCompactRwf(Number(row.totalAmount) || 0)}</td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </article>
                  ) : null}

                  {!isTraderDashboard ? (
                    <article className="table-card compact-table-card">
                      <div className="card-head">
                        <div>
                          <h3>{isChairmanDashboard ? 'Awaiting your approval' : 'Expenses awaiting review'}</h3>
                          {isChairmanDashboard ? (
                            <span>High-value requests ({chairmanApprovalThresholdLabel()}+) pending final sign-off</span>
                          ) : null}
                        </div>
                        {isChairmanDashboard ? (
                          <button type="button" className="btn-primary" onClick={() => navigate('/expense-requests')}>
                            Review all
                          </button>
                        ) : null}
                      </div>
                      <div className="tbl-wrap">
                        <table>
                          <thead>
                            <tr>
                              <th>Reference</th>
                              {isChairmanDashboard ? <th>Submitted by</th> : null}
                              <th>Category</th>
                              {isChairmanDashboard ? <th>{ES_LABEL}</th> : null}
                              <th>Amount</th>
                            </tr>
                          </thead>
                          <tbody>
                            {pendingExpenseRows.length === 0 ? (
                              <tr>
                                <td colSpan={isChairmanDashboard ? 5 : 3} className="compact-empty-cell">
                                  {isChairmanDashboard
                                    ? `No high-value expenses awaiting your approval.`
                                    : 'No expenses awaiting review.'}
                                </td>
                              </tr>
                            ) : (
                              pendingExpenseRows.map((row) => (
                                <tr key={`pending-exp-${row.id}`}>
                                  <td>{row.reference || `EXP-${row.id}`}</td>
                                  {isChairmanDashboard ? <td>{row.staffName || '—'}</td> : null}
                                  <td>{String(row.category || 'General').replace(/_/g, ' ')}</td>
                                  {isChairmanDashboard ? <td>{row.exsecApproverName || '—'}</td> : null}
                                  <td>{formatRwf(Number(row.amount) || 0)}</td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </article>
                  ) : null}

                  <article className="quick-actions-card">
                    <div className="card-head">
                      <div>
                        <h3>Quick actions</h3>
                      </div>
                    </div>
                    <div className="quick-actions-grid">
                      {canCreateMembers ? (
                        <button type="button" className="quick-action-btn" onClick={() => navigate('/members')}>
                          <span className="quick-action-icon"><Ic d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2 M9 11a4 4 0 100-8 4 4 0 000 8" size={14} /></span>
                          Add Member
                        </button>
                      ) : null}
                      {canViewOwnInvoices ? (
                        <button type="button" className="quick-action-btn" onClick={() => navigate('/my-invoices')}>
                          <span className="quick-action-icon"><Ic d="M9 12h6m-6 4h6M9 8h6m-9 8h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2z" size={14} /></span>
                          My Invoices
                        </button>
                      ) : null}
                      {canRecordContributions ? (
                        <button type="button" className="quick-action-btn" onClick={() => navigate('/mineral-transactions')}>
                          <span className="quick-action-icon"><Ic d="M5 12h14M12 5l7 7-7 7 M12 19l-7-7 7-7" size={14} /></span>
                          Record Contribution
                        </button>
                      ) : canViewMineralTransactions ? (
                        <button type="button" className="quick-action-btn" onClick={() => navigate('/mineral-transactions')}>
                          <span className="quick-action-icon"><Ic d="M5 12h14M12 5l7 7-7 7 M12 19l-7-7 7-7" size={14} /></span>
                          View Contributions
                        </button>
                      ) : null}
                      {canAccessExpenses ? (
                        <button type="button" className="quick-action-btn" onClick={() => navigate('/expense-requests')}>
                          <span className="quick-action-icon"><Ic d="M3 10h18 M7 15h1m4 0h1 M3 6h18a1 1 0 011 1v10a1 1 0 01-1 1H3a1 1 0 01-1-1V7a1 1 0 011-1z" size={14} /></span>
                          {isChairmanDashboard ? 'Review Approvals' : 'Submit Expense'}
                        </button>
                      ) : null}
                      {isChairmanDashboard && canViewReports ? (
                        <button type="button" className="quick-action-btn" onClick={() => navigate('/reports')}>
                          <span className="quick-action-icon"><Ic d="M4 19h16M7 16V8m5 8V5m5 11v-6" size={14} /></span>
                          System Reports
                        </button>
                      ) : null}
                    </div>
                  </article>
                </section>
              </>
            ) : null}

            {isGeologistDashboard && canAccessFieldVisits ? (
              <>
                <section className="env-coord-kpi-row staff-function-kpi-row" aria-label="Field visit summary">
                  <article className="env-coord-kpi-card env-coord-kpi-card--accent">
                    <span className="env-coord-kpi-label">Visits this month</span>
                    <strong className="env-coord-kpi-value">{geologistStats.thisMonth.toLocaleString()}</strong>
                    <span className="env-coord-kpi-hint">Recorded by you</span>
                  </article>
                  <article className="env-coord-kpi-card">
                    <span className="env-coord-kpi-label">Mining sites visited</span>
                    <strong className="env-coord-kpi-value">{geologistStats.sites.toLocaleString()}</strong>
                    <span className="env-coord-kpi-hint">Distinct companies</span>
                  </article>
                  <article className="env-coord-kpi-card">
                    <span className="env-coord-kpi-label">PDF reports</span>
                    <strong className="env-coord-kpi-value">{geologistStats.withPdf.toLocaleString()}</strong>
                    <span className="env-coord-kpi-hint">Visits with attached report</span>
                  </article>
                  <article className="env-coord-kpi-card">
                    <span className="env-coord-kpi-label">Total field visits</span>
                    <strong className="env-coord-kpi-value">{geologistStats.total.toLocaleString()}</strong>
                    <span className="env-coord-kpi-hint">All time</span>
                  </article>
                </section>

                <section className="env-coord-charts-row">
                  <article className="chart-card env-coord-chart-card">
                    <div className="card-head">
                      <div>
                        <h3>Mining sites visited most</h3>
                        <span>Companies ranked by your geology field visits</span>
                      </div>
                      <button type="button" className="btn-primary" onClick={() => navigate('/field-visits')}>
                        Record visit
                      </button>
                    </div>
                    <EnvironmentalSiteChart
                      rows={geologistSiteChart}
                      emptyMessage="Site rankings appear once you record field visits."
                    />
                  </article>
                  <article className="chart-card env-coord-chart-card">
                    <div className="card-head">
                      <div>
                        <h3>Field visits by month</h3>
                        <span>Your monthly visit volume for {chartYear}</span>
                      </div>
                    </div>
                    <InspectionMonthlyChart monthlyTotals={geologistMonthlyTotals} year={chartYear} />
                  </article>
                </section>

                <section className="table-card staff-requests-card">
                  <div className="card-head">
                    <div>
                      <h3>My field visits</h3>
                      <span>Recent geology site visits — open Field visits for the full register</span>
                    </div>
                    <button type="button" className="btn-primary" onClick={() => navigate('/field-visits')}>
                      Open field visits
                    </button>
                  </div>
                  <div className="tbl-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Mining site</th>
                          <th>Coordinates</th>
                          <th>Report</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ownFieldVisits.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="staff-requests-empty">
                              No field visits recorded yet.
                            </td>
                          </tr>
                        ) : (
                          ownFieldVisits.map((row) => (
                            <tr key={`staff-visit-${row.id}`}>
                              <td>{row.visitDate || '—'}</td>
                              <td>{row.memberName || '—'}</td>
                              <td>{formatGps(row.gpsLat, row.gpsLng)}</td>
                              <td>{row.hasPdf ? row.pdfFileName || 'PDF attached' : '—'}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              </>
            ) : null}

            {isGeologistDashboard && canViewAreaMiningIncidents ? (
              <>
                <section className="env-coord-kpi-row staff-function-kpi-row" aria-label="Mining incident summary">
                  <article className="env-coord-kpi-card env-coord-kpi-card--accent">
                    <span className="env-coord-kpi-label">Incidents this month</span>
                    <strong className="env-coord-kpi-value">{staffAreaIncidentStats.thisMonth.toLocaleString()}</strong>
                    <span className="env-coord-kpi-hint">In your operating area</span>
                  </article>
                  <article className="env-coord-kpi-card">
                    <span className="env-coord-kpi-label">Mining sites affected</span>
                    <strong className="env-coord-kpi-value">{staffAreaIncidentStats.sites.toLocaleString()}</strong>
                    <span className="env-coord-kpi-hint">Companies with reported incidents</span>
                  </article>
                  <article className="env-coord-kpi-card">
                    <span className="env-coord-kpi-label">Open investigations</span>
                    <strong className="env-coord-kpi-value">{staffAreaIncidentStats.open.toLocaleString()}</strong>
                    <span className="env-coord-kpi-hint">Awaiting closure</span>
                  </article>
                  <article className="env-coord-kpi-card mine-engineer-kpi-card">
                    <span className="env-coord-kpi-label">Casualties recorded</span>
                    <strong className="env-coord-kpi-value">
                      {staffAreaIncidentStats.injured.toLocaleString()} injured · {staffAreaIncidentStats.fatalities.toLocaleString()} deceased
                    </strong>
                    <span className="env-coord-kpi-hint">Across all area incidents</span>
                  </article>
                </section>

                <section className="env-coord-charts-row">
                  <article className="chart-card env-coord-chart-card">
                    <div className="card-head">
                      <div>
                        <h3>Companies with most incidents</h3>
                        <span>Mining companies ranked by operational accidents in your operating area</span>
                      </div>
                      <button
                        type="button"
                        className="btn-primary"
                        onClick={() => navigate('/reports', { state: { activeTab: 'area-mining-incidents' } })}
                      >
                        Open incident reports
                      </button>
                    </div>
                    <IncidentCompanyChart
                      rows={staffAreaIncidentCompanyChart}
                      emptyMessage="No company rankings yet — counts appear once mine engineers record incidents in your district."
                    />
                  </article>
                  <article className="chart-card env-coord-chart-card">
                    <div className="card-head">
                      <div>
                        <h3>Incidents by month</h3>
                        <span>Monthly incident volume for {chartYear}</span>
                      </div>
                    </div>
                    <InspectionMonthlyChart monthlyTotals={staffAreaIncidentMonthlyTotals} year={chartYear} />
                  </article>
                </section>

                <section className="env-coord-charts-row">
                  <article className="chart-card env-coord-chart-card">
                    <div className="card-head">
                      <div>
                        <h3>Incidents by severity</h3>
                        <span>Breakdown of minor, moderate, major, and fatal incidents</span>
                      </div>
                    </div>
                    <CompanyMetricBarChart
                      rows={staffAreaIncidentSeverityChart}
                      emptyMessage="Severity breakdown appears once incidents are recorded."
                    />
                  </article>
                  <article className="table-card staff-requests-card env-coord-table-card">
                    <div className="card-head">
                      <div>
                        <h3>Recent area incidents</h3>
                        <span>Latest operational accidents across your assigned province and district</span>
                      </div>
                    </div>
                    <div className="tbl-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Date</th>
                            <th>Company</th>
                            <th>Severity</th>
                            <th>Location</th>
                          </tr>
                        </thead>
                        <tbody>
                          {recentAreaMiningIncidents.length === 0 ? (
                            <tr>
                              <td colSpan={4} className="staff-requests-empty">No incidents in your area yet.</td>
                            </tr>
                          ) : (
                            recentAreaMiningIncidents.map((row) => (
                              <tr key={`geo-area-incident-${row.id}`}>
                                <td>{row.incidentDate || '—'}</td>
                                <td>{row.memberName || '—'}</td>
                                <td>{severityLabel(row.severity)}</td>
                                <td>{formatMiningIncidentLocation(row)}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </article>
                </section>

                <section className="table-card staff-requests-card">
                  <div className="card-head">
                    <div>
                      <h3>All mining incidents in your area</h3>
                      <span>Full register of operational accidents — read-only view for geology field planning</span>
                    </div>
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => navigate('/reports', { state: { activeTab: 'area-mining-incidents' } })}
                    >
                      Export incident reports
                    </button>
                  </div>
                  <div className="tbl-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Mining company</th>
                          <th>Type</th>
                          <th>Severity</th>
                          <th>District</th>
                          <th>Location</th>
                          <th>Casualties</th>
                          <th>Status</th>
                          <th>Reported by</th>
                          <th>Ops suspended</th>
                        </tr>
                      </thead>
                      <tbody>
                        {allAreaMiningIncidents.length === 0 ? (
                          <tr>
                            <td colSpan={10} className="staff-requests-empty">
                              No mining incidents recorded in your operating area yet.
                            </td>
                          </tr>
                        ) : (
                          allAreaMiningIncidents.map((row) => (
                            <tr key={`geo-incident-${row.id}`}>
                              <td>{row.incidentDate || '—'}</td>
                              <td>{row.memberName || '—'}</td>
                              <td>{incidentTypeLabel(row.incidentType)}</td>
                              <td>{severityLabel(row.severity)}</td>
                              <td>{row.district || '—'}</td>
                              <td>{formatMiningIncidentLocation(row)}</td>
                              <td>
                                {row.personsInjured ?? 0} injured
                                {Number(row.fatalities) > 0 ? ` · ${row.fatalities} deceased` : ''}
                                {row.injuredPersonNames ? (
                                  <span className="staff-incident-names" title="Injured persons">
                                    {` (${formatPersonNamesList(row.injuredPersonNames)})`}
                                  </span>
                                ) : null}
                                {row.deceasedPersonNames ? (
                                  <span className="staff-incident-deceased" title="Deceased persons">
                                    {` (${formatPersonNamesList(row.deceasedPersonNames)})`}
                                  </span>
                                ) : null}
                              </td>
                              <td>{investigationStatusLabel(row.investigationStatus)}</td>
                              <td>{row.staffName || '—'}</td>
                              <td>{row.operationsSuspended ? 'Yes' : 'No'}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              </>
            ) : null}

            {isMineEngineerDashboard && canAccessMiningIncidents ? (
              <>
                <section className="env-coord-kpi-row staff-function-kpi-row" aria-label="Mining safety summary">
                  <article className="env-coord-kpi-card env-coord-kpi-card--accent mine-engineer-kpi-card">
                    <span className="env-coord-kpi-label">Incidents this month</span>
                    <strong className="env-coord-kpi-value">{staffAreaIncidentStats.thisMonth.toLocaleString()}</strong>
                    <span className="env-coord-kpi-hint">In your operating area</span>
                  </article>
                  <article className="env-coord-kpi-card">
                    <span className="env-coord-kpi-label">Mining sites affected</span>
                    <strong className="env-coord-kpi-value">{staffAreaIncidentStats.sites.toLocaleString()}</strong>
                    <span className="env-coord-kpi-hint">Companies with reported incidents</span>
                  </article>
                  <article className="env-coord-kpi-card">
                    <span className="env-coord-kpi-label">Open investigations</span>
                    <strong className="env-coord-kpi-value">{staffAreaIncidentStats.open.toLocaleString()}</strong>
                    <span className="env-coord-kpi-hint">Awaiting closure</span>
                  </article>
                  <article className="env-coord-kpi-card">
                    <span className="env-coord-kpi-label">Casualties recorded</span>
                    <strong className="env-coord-kpi-value">
                      {staffAreaIncidentStats.injured.toLocaleString()} injured · {staffAreaIncidentStats.fatalities.toLocaleString()} deceased
                    </strong>
                    <span className="env-coord-kpi-hint">Across all area incidents</span>
                  </article>
                </section>

                <section className="env-coord-charts-row">
                  <article className="chart-card env-coord-chart-card">
                    <div className="card-head">
                      <div>
                        <h3>Companies with most incidents</h3>
                        <span>Mining companies ranked by reported accidents in your operating area</span>
                      </div>
                      <button type="button" className="btn-primary" onClick={() => navigate('/mining-incidents')}>
                        Report incident
                      </button>
                    </div>
                    <IncidentCompanyChart
                      rows={incidentCompanyChart}
                      emptyMessage="No company rankings yet — the chart fills in once incidents are recorded in your district."
                    />
                  </article>
                  <article className="chart-card env-coord-chart-card">
                    <div className="card-head">
                      <div>
                        <h3>Incidents by month</h3>
                        <span>Monthly incident volume for {chartYear}</span>
                      </div>
                    </div>
                    <InspectionMonthlyChart monthlyTotals={staffAreaIncidentMonthlyTotals} year={chartYear} />
                  </article>
                </section>

                <section className="env-coord-charts-row">
                  <article className="chart-card env-coord-chart-card">
                    <div className="card-head">
                      <div>
                        <h3>Incidents by severity</h3>
                        <span>Breakdown of minor, moderate, major, and fatal incidents</span>
                      </div>
                    </div>
                    <CompanyMetricBarChart
                      rows={staffAreaIncidentSeverityChart}
                      emptyMessage="Severity breakdown appears once incidents are recorded."
                    />
                  </article>
                  <article className="table-card staff-requests-card env-coord-table-card">
                    <div className="card-head">
                      <div>
                        <h3>Recent area incidents</h3>
                        <span>Latest operational accidents across your assigned province and district</span>
                      </div>
                    </div>
                    <div className="tbl-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Date</th>
                            <th>Company</th>
                            <th>Severity</th>
                            <th>Location</th>
                          </tr>
                        </thead>
                        <tbody>
                          {recentAreaMiningIncidents.length === 0 ? (
                            <tr>
                              <td colSpan={4} className="staff-requests-empty">No incidents in your area yet.</td>
                            </tr>
                          ) : (
                            recentAreaMiningIncidents.map((row) => (
                              <tr key={`area-incident-${row.id}`}>
                                <td>{row.incidentDate || '—'}</td>
                                <td>{row.memberName || '—'}</td>
                                <td>{severityLabel(row.severity)}</td>
                                <td>{formatMiningIncidentLocation(row)}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </article>
                </section>

                <section className="table-card staff-requests-card">
                  <div className="card-head">
                    <div>
                      <h3>My incident reports</h3>
                      <span>Incidents you have submitted — open Mining incidents to manage the full register</span>
                    </div>
                    <button type="button" className="btn-primary" onClick={() => navigate('/mining-incidents')}>
                      Open incidents
                    </button>
                  </div>
                  <div className="tbl-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Mining company</th>
                          <th>Type</th>
                          <th>Severity</th>
                          <th>District</th>
                          <th>Location</th>
                          <th>Casualties</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ownMiningIncidents.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="staff-requests-empty">
                              No mining incidents recorded yet.
                            </td>
                          </tr>
                        ) : (
                          ownMiningIncidents.map((row) => (
                            <tr key={`staff-incident-${row.id}`}>
                              <td>{row.incidentDate || '—'}</td>
                              <td>{row.memberName || '—'}</td>
                              <td>{incidentTypeLabel(row.incidentType)}</td>
                              <td>{severityLabel(row.severity)}</td>
                              <td>{row.district || '—'}</td>
                              <td>{formatMiningIncidentLocation(row)}</td>
                              <td>
                                {row.personsInjured ?? 0} injured
                                {Number(row.fatalities) > 0 ? ` · ${row.fatalities} deceased` : ''}
                                {row.deceasedPersonNames ? (
                                  <span className="staff-incident-deceased">
                                    {` (${formatPersonNamesList(row.deceasedPersonNames)})`}
                                  </span>
                                ) : null}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              </>
            ) : null}

            {isEnvironmentalistDashboard && canAccessEnvironmentalInspections ? (
              <>
                <section className="env-coord-kpi-row staff-function-kpi-row" aria-label="Environmental inspection summary">
                  <article className="env-coord-kpi-card env-coord-kpi-card--accent">
                    <span className="env-coord-kpi-label">Inspections this month</span>
                    <strong className="env-coord-kpi-value">{environmentalistStats.thisMonth.toLocaleString()}</strong>
                    <span className="env-coord-kpi-hint">Recorded by you</span>
                  </article>
                  <article className="env-coord-kpi-card">
                    <span className="env-coord-kpi-label">Mining sites covered</span>
                    <strong className="env-coord-kpi-value">{environmentalistStats.sites.toLocaleString()}</strong>
                    <span className="env-coord-kpi-hint">Distinct companies inspected</span>
                  </article>
                  <article className="env-coord-kpi-card">
                    <span className="env-coord-kpi-label">Total inspections</span>
                    <strong className="env-coord-kpi-value">{environmentalistStats.total.toLocaleString()}</strong>
                    <span className="env-coord-kpi-hint">All time</span>
                  </article>
                  <article className="env-coord-kpi-card">
                    <span className="env-coord-kpi-label">Pending expenses</span>
                    <strong className="env-coord-kpi-value">{staffExpenseStats?.pending?.toLocaleString() ?? '0'}</strong>
                    <span className="env-coord-kpi-hint">Your requests in review</span>
                  </article>
                </section>

                <section className="env-coord-charts-row">
                  <article className="chart-card env-coord-chart-card">
                    <div className="card-head">
                      <div>
                        <h3>Mining sites inspected most</h3>
                        <span>Companies ranked by your environmental inspections</span>
                      </div>
                      <button type="button" className="btn-primary" onClick={() => navigate('/environmental-inspections')}>
                        Record inspection
                      </button>
                    </div>
                    <EnvironmentalSiteChart
                      rows={environmentalistSiteChart}
                      emptyMessage="Site rankings appear once you record environmental inspections."
                    />
                  </article>
                  <article className="chart-card env-coord-chart-card">
                    <div className="card-head">
                      <div>
                        <h3>Inspections by month</h3>
                        <span>Your monthly inspection volume for {chartYear}</span>
                      </div>
                    </div>
                    <InspectionMonthlyChart monthlyTotals={environmentalistMonthlyTotals} year={chartYear} />
                  </article>
                </section>

                <section className="table-card staff-requests-card">
                  <div className="card-head">
                    <div>
                      <h3>My environmental inspections</h3>
                      <span>Recent site inspections — open Environmental inspections for the full register</span>
                    </div>
                    <button type="button" className="btn-primary" onClick={() => navigate('/environmental-inspections')}>
                      Open inspections
                    </button>
                  </div>
                  <div className="tbl-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Mining site</th>
                          <th>Location</th>
                          <th>Notes</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ownEnvironmentalInspections.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="staff-requests-empty">
                              No environmental inspections recorded yet.
                            </td>
                          </tr>
                        ) : (
                          ownEnvironmentalInspections.map((row) => (
                            <tr key={`staff-env-${row.id}`}>
                              <td>{row.visitDate || '—'}</td>
                              <td>{row.memberName || '—'}</td>
                              <td>{formatLocationPath([row.district, row.sector, row.cell, row.village]) || '—'}</td>
                              <td>{row.notes || '—'}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              </>
            ) : null}

            {isRecoveryOfficerDashboard && canAccessRecoveryCases ? (
              <section className="chart-card mine-incident-chart-card mine-incident-chart-card--staff">
                <div className="card-head">
                  <div>
                    <h3>Traders with highest outstanding recovery</h3>
                    <span>Outstanding balances by mineral trader from logged recovery cases</span>
                  </div>
                  <button type="button" className="btn-primary" onClick={() => navigate('/recovery-cases')}>
                    Log recovery case
                  </button>
                </div>
                <CompanyMetricBarChart
                  rows={recoveryCompanyChart}
                  valueLabel="rwf"
                  emptyMessage="No outstanding recovery balances yet. Log recovery cases to track trader arrears."
                />
              </section>
            ) : null}

            {isRecoveryOfficerDashboard && canAccessRecoveryCases ? (
              <section className="table-card staff-requests-card">
                <div className="card-head">
                  <div>
                    <h3>My recovery cases</h3>
                    <span>Recent contribution recovery follow-ups — open Recovery cases for the full register</span>
                  </div>
                  <button type="button" className="btn-primary" onClick={() => navigate('/recovery-cases')}>
                    Open recovery cases
                  </button>
                </div>
                <div className="tbl-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Reference</th>
                        <th>Date</th>
                        <th>Mineral trader</th>
                        <th>Type</th>
                        <th>Outstanding</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ownRecoveryCases.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="staff-requests-empty">
                            No recovery cases recorded yet.
                          </td>
                        </tr>
                      ) : (
                        ownRecoveryCases.map((row) => (
                          <tr key={`staff-recovery-${row.id}`}>
                            <td>{row.referenceNumber || '—'}</td>
                            <td>{row.recoveryDate || '—'}</td>
                            <td>{row.memberName || '—'}</td>
                            <td>{recoveryTypeLabel(row.recoveryType)}</td>
                            <td>{formatCompactRwf(Number(row.outstandingBalance) || 0)}</td>
                            <td>{recoveryStatusLabel(row.status)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            ) : null}

            {isRecoveryOfficerDashboard && canViewMineralTransactions ? (
              <section className="chart-card sales-chart-card recovery-officer-contrib-card">
                <div className="card-head">
                  <div>
                    <h3>RMA contributions by month</h3>
                    <span>{`Year ${chartYear} · all recorded contributions`}</span>
                  </div>
                  <span className="card-head-meta">Rwf</span>
                </div>
                <div className="sales-chart-metrics">
                  <div className="sales-metric-item">
                    <p>Current month</p>
                    <strong>{formatCompactRwf(salesThisMonth)}</strong>
                  </div>
                  <div className="sales-metric-item">
                    <p>{yearTotalMetricLabel(chartYear)}</p>
                    <strong>{formatCompactRwf(salesYearTotal)}</strong>
                  </div>
                  <div className="sales-metric-item">
                    <p>Peak month</p>
                    <strong className={chartPeak.value > 0 ? 'cm-highlight' : 'cm-muted'}>
                      {chartPeak.value > 0 ? `${chartPeak.month} · ${formatCompactRwf(chartPeak.value)}` : '—'}
                    </strong>
                  </div>
                  <div className="sales-metric-item">
                    <p>Monthly average</p>
                    <strong>{formatCompactRwf(avgMonthlySales)}</strong>
                  </div>
                  <div className="sales-metric-item">
                    <p>Contributions this year</p>
                    <strong>{salesTxThisYear.toLocaleString()}</strong>
                  </div>
                </div>
                <SalesMonthlyChart monthlyTotals={monthlySales} year={chartYear} />
                <div className="sales-top-months">
                  <span className="sales-top-months-label">Top months</span>
                  {topSalesMonths.length === 0 ? (
                    <span className="sales-top-month-chip">No contribution data yet</span>
                  ) : (
                    topSalesMonths.map((m) => (
                      <span key={m.month} className="sales-top-month-chip">
                        {m.month}: {formatCompactRwf(m.value)}
                      </span>
                    ))
                  )}
                </div>
              </section>
            ) : null}

            {isRecoveryOfficerDashboard && canViewMineralTransactions ? (
              <section className="table-card staff-requests-card">
                <div className="card-head">
                  <div>
                    <h3>Recent contributions</h3>
                    <span>Latest RMA contributions from mining companies nationwide</span>
                  </div>
                  <button type="button" className="btn-primary" onClick={() => navigate('/mineral-transactions')}>
                    {canRecordContributions ? 'Record contribution' : 'Open contributions'}
                  </button>
                </div>
                <div className="tbl-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Mining company</th>
                        <th>Mineral</th>
                        <th>Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recoveryRecentContributions.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="staff-requests-empty">
                            No contribution records yet.
                          </td>
                        </tr>
                      ) : (
                        recoveryRecentContributions.map((row) => (
                          <tr key={`staff-recovery-tx-${row.id}`}>
                            <td>{String(row.transactionDate || '').slice(0, 10) || '—'}</td>
                            <td>{row.sellerName || '—'}</td>
                            <td>{row.mineralName || row.mineralType || row.mineral || '—'}</td>
                            <td>{formatCompactRwf(Number(row.totalAmount) || 0)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            ) : null}

            {isEnvironmentalCoordinatorDashboard && canAccessEnvironmentalInspections ? (
              <>
                <section className="env-coord-kpi-row" aria-label="Environmental oversight summary">
                  <article className="env-coord-kpi-card env-coord-kpi-card--accent">
                    <span className="env-coord-kpi-label">Inspections this month</span>
                    <strong className="env-coord-kpi-value">{envCoordinatorStats.thisMonth.toLocaleString()}</strong>
                    <span className="env-coord-kpi-hint">Recorded in your operating area</span>
                  </article>
                  <article className="env-coord-kpi-card">
                    <span className="env-coord-kpi-label">Mining sites covered</span>
                    <strong className="env-coord-kpi-value">{envCoordinatorStats.sites.toLocaleString()}</strong>
                    <span className="env-coord-kpi-hint">Distinct companies inspected</span>
                  </article>
                  <article className="env-coord-kpi-card">
                    <span className="env-coord-kpi-label">Environmentalists</span>
                    <strong className="env-coord-kpi-value">{envCoordinatorStats.officers.toLocaleString()}</strong>
                    <span className="env-coord-kpi-hint">Active field officers</span>
                  </article>
                  <article className="env-coord-kpi-card">
                    <span className="env-coord-kpi-label">Total inspections</span>
                    <strong className="env-coord-kpi-value">{envCoordinatorStats.total.toLocaleString()}</strong>
                    <span className="env-coord-kpi-hint">All time in your area</span>
                  </article>
                </section>

                <section className="env-coord-charts-row">
                  <article className="chart-card env-coord-chart-card">
                    <div className="card-head">
                      <div>
                        <h3>Mining sites with most inspections</h3>
                        <span>Companies ranked by environmental inspection visits in your operating area</span>
                      </div>
                      <button type="button" className="btn-primary" onClick={() => navigate('/environmental-inspections')}>
                        View register
                      </button>
                    </div>
                    <EnvironmentalSiteChart
                      rows={envInspectionCompanyChart}
                      emptyMessage="No inspection data yet. Rankings appear once environmentalists record site visits in your area."
                    />
                  </article>
                  <article className="chart-card env-coord-chart-card">
                    <div className="card-head">
                      <div>
                        <h3>Inspections by month</h3>
                        <span>Monthly inspection volume for {chartYear}</span>
                      </div>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => navigate('/reports', { state: { activeTab: 'environmental-inspections' } })}
                      >
                        Export reports
                      </button>
                    </div>
                    <InspectionMonthlyChart monthlyTotals={envInspectionMonthlyTotals} year={chartYear} />
                  </article>
                </section>

                <section className="env-coord-tables-row">
                  <article className="table-card staff-requests-card env-coord-table-card">
                    <div className="card-head">
                      <div>
                        <h3>Environmentalist activity</h3>
                        <span>Field officers ranked by inspections logged in your area</span>
                      </div>
                    </div>
                    <div className="tbl-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Environmentalist</th>
                            <th>Inspections</th>
                            <th>Last visit</th>
                          </tr>
                        </thead>
                        <tbody>
                          {envOfficerActivity.length === 0 ? (
                            <tr>
                              <td colSpan={3} className="staff-requests-empty">
                                No environmentalist activity recorded yet.
                              </td>
                            </tr>
                          ) : (
                            envOfficerActivity.map((row) => (
                              <tr key={`env-officer-${row.name}`}>
                                <td>{row.name}</td>
                                <td>{row.count}</td>
                                <td>{row.lastDate || '—'}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </article>

                  <article className="table-card staff-requests-card env-coord-table-card">
                    <div className="card-head">
                      <div>
                        <h3>Recent area inspections</h3>
                        <span>Latest environmental site visits across your operating area</span>
                      </div>
                      <button type="button" className="btn-primary" onClick={() => navigate('/environmental-inspections')}>
                        Open inspections
                      </button>
                    </div>
                    <div className="tbl-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Date</th>
                            <th>Mining site</th>
                            <th>Environmentalist</th>
                            <th>Location</th>
                          </tr>
                        </thead>
                        <tbody>
                          {recentAreaInspections.length === 0 ? (
                            <tr>
                              <td colSpan={4} className="staff-requests-empty">
                                No environmental inspections recorded in your area yet.
                              </td>
                            </tr>
                          ) : (
                            recentAreaInspections.map((row) => (
                              <tr key={`env-area-${row.id}`}>
                                <td>{row.visitDate || '—'}</td>
                                <td>{row.memberName || '—'}</td>
                                <td>{row.staffName || '—'}</td>
                                <td>{formatLocationPath([row.sector, row.cell, row.village]) || '—'}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </article>
                </section>
              </>
            ) : null}

            {viewsOwnExpensesOnly && canAccessExpenses ? (
              <section className="table-card staff-requests-card">
                <div className="card-head">
                  <div>
                    <h3>My expense requests</h3>
                    <span>Only your submitted requests and reviewer feedback</span>
                  </div>
                  <button type="button" className="btn-primary" onClick={() => navigate('/expense-requests')}>
                    Open expense requests
                  </button>
                </div>
                <div className="tbl-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Category</th>
                        <th>Amount</th>
                        <th>Status</th>
                        <th>Feedback</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ownExpenseRequests.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="staff-requests-empty">
                            No expense requests submitted yet.
                          </td>
                        </tr>
                      ) : (
                        ownExpenseRequests.map((row) => (
                          <tr key={`staff-expense-${row.id}`}>
                            <td>{row.expenseDate || String(row.createdAt || '').slice(0, 10) || '—'}</td>
                            <td>{String(row.category || '—').replace(/_/g, ' ')}</td>
                            <td>{formatCompactRwf(Number(row.amount) || 0)}</td>
                            <td>
                              <span className={`staff-requests-status staff-requests-status--${String(row.status || '').toLowerCase()}`}>
                                {formatExpenseStatus(row.status)}
                              </span>
                            </td>
                            <td className="staff-requests-feedback">{formatExpenseFeedback(row)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            ) : null}

          </div>
        )}
      </div>

      {showLogoutModal && (
        <div className="logout-modal-overlay" role="presentation" onClick={() => setShowLogoutModal(false)}>
          <div className="logout-modal" role="dialog" aria-modal="true" aria-labelledby="logout-title" onClick={(e) => e.stopPropagation()}>
            <div className="logout-modal-icon" aria-hidden="true">
              <Ic d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" size={18} />
            </div>
            <h3 id="logout-title">Confirm Sign Out</h3>
            <p>Are you sure you want to log out of your account?</p>
            <div className="logout-modal-actions">
              <button type="button" className="modal-cancel-btn" onClick={() => setShowLogoutModal(false)}>
                Cancel
              </button>
              <button type="button" className="modal-confirm-btn" onClick={handleLogout}>
                Logout
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
