import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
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
  canManageTraderMonthlyContributionFeesFor,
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
  isMemberEditorStaffUser,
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
import { getOwnLicenseAlerts } from '../utils/memberLicenseExpiry';
import { getAuthErrorMessage } from '../auth/authErrors';
import { formatCompactRwf, formatRwf } from '../utils/currencyFormat';
import { memberHasRole } from '../utils/memberRoles';
import { sumMonthlySupplierSupply } from '../utils/supplyChainReport';
import MembersPage from './MembersPage';
import MiningCompanyPortalPage from './MiningCompanyPortalPage';
import MineralsPage from './MineralsPage';
import VouchersPage from './VouchersPage';
import ExpensesPage from './ExpensesPage';
import PettyCashPage from './PettyCashPage';
import EmployeesPage from './EmployeesPage';
import MineralTransactionsPage from './MineralTransactionsPage';
import UsersPage from './UsersPage';
import InvoicePage from './InvoicePage';
import TraderMonthlyContributionFeesPage from './TraderMonthlyContributionFeesPage';
import TraderInvoicesPage from './TraderInvoicesPage';
import ReportsPage from './ReportsPage';
import FieldVisitsPage from './FieldVisitsPage';
import EnvironmentalInspectionsPage from './EnvironmentalInspectionsPage';
import MiningIncidentsPage from './MiningIncidentsPage';
import RecoveryCasesPage from './RecoveryCasesPage';
import WeeklyReportsPage from './WeeklyReportsPage';
import TravelClearancePage from './TravelClearancePage';
import LeaveClearancePage from './LeaveClearancePage';
import NotificationsBell from '../components/NotificationsBell';
import Sidebar from '../components/Sidebar';
import { Alert, Badge, btn, ConfirmDialog, cx, Icon, inputBase } from '../components/ui/tw';
import { Card, CardLink, Cell, ChipRow, DataTable, LinkPills, MetricStrip, MonthlyChart, RankedBars, StatRow } from '../components/ui/dashboard';
import './dashboard.css';
import { formatGps } from '../utils/deviceGps';
import { formatLocationPath } from '../services/locationService';
import { incidentTypeLabel, severityLabel, formatMiningIncidentLocation, formatPersonNamesList, investigationStatusLabel } from '../utils/miningIncidentFormat';
import { recoveryStatusLabel, recoveryTypeLabel } from '../utils/recoveryCaseFormat';
import { chairmanApprovalThresholdLabel, requiresChairmanApproval } from '../utils/expenseApproval';

const USER_ADMIN_PATHS = new Set(['/users']);
const OPERATIONS_CATALOG_PATHS = new Set(['/members', '/minerals']);
/** Self-service screens for Mining Company users (role MCOMPANY) — shown to nobody else, Admin included. */
const MINING_COMPANY_PATHS = new Set(['/my-production', '/my-contributions', '/my-supply']);
const INVOICE_PATHS = new Set(['/invoices']);
const TRADER_MONTHLY_CONTRIBUTION_FEE_PATHS = new Set(['/trader-monthly-contribution-fees']);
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

/* ── nav items ── */
const NAV_GROUPS = [
  {
    label: 'Operations',
    items: [
      { label: 'Dashboard', path: '/dashboard', icon: 'home' },
      { label: 'Members', path: '/members', icon: 'users' },
      { label: 'Minerals', path: '/minerals', icon: 'gem' },
      { label: 'RMA Contribution', path: '/mineral-transactions', icon: 'receipt' },
    ],
  },
  {
    label: 'My company',
    items: [
      { label: 'Mining production', path: '/my-production', icon: 'tool' },
      { label: 'My Imisanzu', path: '/my-contributions', icon: 'receipt' },
      { label: 'Supply tracking', path: '/my-supply', icon: 'truck' },
    ],
  },
  {
    label: 'Finance',
    items: [
      { label: 'Expense Requests', path: '/expense-requests', icon: 'wallet' },
      { label: 'Daily Expenses', path: '/petty-cash', icon: 'cart' },
      { label: 'Employees', path: '/employees', icon: 'briefcase' },
      { label: 'Monthly Invoices', path: '/invoices', icon: 'file' },
      { label: 'Traders Monthly Contribution Fee', path: '/trader-monthly-contribution-fees', icon: 'bank' },
      { label: 'My Invoices', path: '/my-invoices', icon: 'file' },
      { label: 'Reports', path: '/reports', icon: 'chart' },
    ],
  },
  {
    label: 'Staff',
    items: [
      { label: 'Weekly reports', path: '/weekly-reports', icon: 'list' },
      { label: 'Travel clearance', path: '/travel-clearance', icon: 'plane' },
      { label: 'Leave clearance', path: '/leave-clearance', icon: 'calendar' },
    ],
  },
  {
    label: 'Field work',
    items: [
      { label: 'Field visits', path: '/field-visits', icon: 'pin' },
      { label: 'Environmental inspections', path: '/environmental-inspections', icon: 'leaf' },
      { label: 'Mining incidents', path: '/mining-incidents', icon: 'shield' },
      { label: 'Recovery cases', path: '/recovery-cases', icon: 'refresh' },
    ],
  },
  {
    label: 'System',
    items: [
      { label: 'Users', path: '/users', icon: 'key' },
    ],
  },
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const KPI_PATH_LABELS = {
  '/members': 'members',
  '/minerals': 'minerals catalog',
  '/expense-requests': 'expense requests',
};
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

function formatKg(n) {
  return `${formatSupplierQty(n)} kg`;
}

function yearTotalMetricLabel(year) {
  return `Total in ${year}`;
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

/** FIELD_OPERATIONS → Field operations */
function expenseCategoryLabel(category) {
  const text = String(category || 'General').replace(/_/g, ' ').toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function expenseStatusTone(status) {
  const key = String(status || '').toUpperCase();
  if (key === 'APPROVED') return 'success';
  if (key === 'REJECTED') return 'danger';
  return key.startsWith('PENDING_') ? 'warning' : 'neutral';
}

const SEVERITY_TONES = { MINOR: 'neutral', MODERATE: 'warning', MAJOR: 'danger', FATAL: 'danger' };

function SeverityBadge({ severity }) {
  return <Badge tone={SEVERITY_TONES[String(severity || '').toUpperCase()] || 'neutral'} dot>{severityLabel(severity)}</Badge>;
}

/* ── main component ── */
export default function RmaDashboard() {
  const navigate = useNavigate();
  const location = useLocation();
  const [user,       setUser]       = useState(null);
  const [error,      setError]      = useState('');
  const [loading,    setLoading]    = useState(true);
  const [sideOpen,   setSideOpen]   = useState(false);
  const [selectedPeriod, setSelectedPeriod] = useState(() => PERIOD_OPTIONS[0]?.value || '');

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
  const isMiningCompanyUser = userRole === 'MCOMPANY';
  /** Mine Engineers and Recovery Officers: Members page only (add + edit, no delete). */
  const isMemberEditorStaff = isMemberEditorStaffUser(user);
  const canAccessMembersPage = canAccessMembers || isMemberEditorStaff;
  const canAccessUsers = canManageUsersFor(userRole);
  const canViewMineralTransactions = canViewMineralTransactionsFor(userRole, user);
  const canManageMineralTransactions = canManageMineralTransactionsFor(userRole, user);
  const canRecordContributions = canRecordMineralContributionsFor(userRole, user);
  const canAccessExpenses = canManageExpensesFor(userRole);
  const canAccessPettyCash = canManagePettyCashFor(userRole);
  const canAccessEmployees = canManageEmployeesFor(userRole);
  const isAdminUser = isAdminRole(userRole);
  const canAccessInvoices = canManageInvoicesFor(userRole);
  const canAccessTraderMonthlyContributionFees = canManageTraderMonthlyContributionFeesFor(userRole);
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
  const closeSidebar = useCallback(() => setSideOpen(false), []);
  function openLogoutModal() {
    setSideOpen(false);
    setShowLogoutModal(true);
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
  const isMiningCompanyRoute = MINING_COMPANY_PATHS.has(location.pathname);
  const isInvoicesRoute = location.pathname === '/invoices';
  const isTraderMonthlyContributionFeesRoute = location.pathname === '/trader-monthly-contribution-fees';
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
          if (MINING_COMPANY_PATHS.has(item.path)) return isMiningCompanyUser;
          if (isAdminUser && !TRADER_INVOICE_PATHS.has(item.path)) return true;
          if (USER_ADMIN_PATHS.has(item.path)) return canAccessUsers;
          if (item.path === '/members') return canAccessMembersPage;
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
          if (TRADER_MONTHLY_CONTRIBUTION_FEE_PATHS.has(item.path)) return canAccessTraderMonthlyContributionFees;
          if (TRADER_INVOICE_PATHS.has(item.path)) return canViewOwnInvoices;
          if (item.path === '/vouchers') return canAccessVouchersPage;
          return true;
        }),
      };
    }).filter((group) => group.items.length > 0);
  }, [isAdminUser, isMiningCompanyUser, canAccessUsers, canAccessMembers, canAccessMembersPage, canViewMineralTransactions, canAccessExpenses, canAccessPettyCash, canAccessEmployees, canViewReports, canAccessInvoices, canAccessTraderMonthlyContributionFees, canViewOwnInvoices, canAccessVouchersPage, canAccessFieldVisits, canAccessEnvironmentalInspections, canAccessMiningIncidents, canAccessRecoveryCases, canAccessWeeklyReports, canViewAllWeeklyReports, canAccessTravelClearance, canReviewTravelClearances, canAccessLeaveClearance, canReviewLeaveClearances]);

  const pageHeading = useMemo(() => {
    if (isMiningCompanyUser) {
      if (location.pathname === '/my-production') {
        return { title: 'Mining production', subtitle: 'Record the minerals your mine produces.' };
      }
      if (location.pathname === '/my-contributions') {
        return { title: 'My Imisanzu', subtitle: 'RMA contributions recorded when you supplied minerals to traders.' };
      }
      if (location.pathname === '/my-supply') {
        return { title: 'Supply tracking', subtitle: 'Where your minerals have been supplied, by mineral trader.' };
      }
      return { title: 'My company', subtitle: 'Your production, Imisanzu and supply at a glance.' };
    }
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
    if (isTraderMonthlyContributionFeesRoute) {
      return {
        title: 'Traders Monthly Contribution Fee',
        subtitle: 'Record the fixed 100,000 RWF monthly contribution for every active mineral trader.',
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
                    : '',
    };
  }, [isMiningCompanyUser, location.pathname, isUsersRoute, isMembersRoute, isMineralsRoute, isMineralTransactionsRoute, isVouchersRoute, isExpensesRoute, isPettyCashRoute, isEmployeesRoute, isInvoicesRoute, isTraderMonthlyContributionFeesRoute, isMyInvoicesRoute, isReportsRoute, isFieldVisitsRoute, isEnvironmentalInspectionsRoute, isMiningIncidentsRoute, isRecoveryCasesRoute, isWeeklyReportsRoute, isTravelClearanceRoute, isLeaveClearanceRoute, isChairmanDashboard, isStaffFunctionDashboard, isMineEngineerDashboard, isGeologistDashboard, isEnvironmentalistDashboard, isEnvironmentalCoordinatorDashboard, isRecoveryOfficerDashboard, isStaffDashboard, isOperationDashboard, canRecordContributions, isEnvironmentalCoordinatorStaff, canViewAllWeeklyReports, canReviewTravelClearances, canReviewLeaveClearances]);

  const isDashboardHome = useMemo(
    () =>
      !isUsersRoute &&
      !isMembersRoute &&
      !isMiningCompanyRoute &&
      !isMineralsRoute &&
      !isVouchersRoute &&
      !isMineralTransactionsRoute &&
      !isExpensesRoute &&
      !isPettyCashRoute &&
      !isEmployeesRoute &&
      !isInvoicesRoute &&
      !isTraderMonthlyContributionFeesRoute &&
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
      isMiningCompanyRoute,
      isMineralsRoute,
      isVouchersRoute,
      isMineralTransactionsRoute,
      isExpensesRoute,
      isPettyCashRoute,
      isEmployeesRoute,
      isInvoicesRoute,
      isTraderMonthlyContributionFeesRoute,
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
    const allowed = isMembersRoute ? canAccessMembersPage : canAccessMembers;
    if (isAdminCatalogRoute && !allowed) {
      navigate('/dashboard', { replace: true });
    }
  }, [loading, isAdminUser, isAdminCatalogRoute, isMembersRoute, canAccessMembers, canAccessMembersPage, navigate]);

  useEffect(() => {
    if (loading) return;
    if (isMiningCompanyRoute && !isMiningCompanyUser) {
      navigate('/dashboard', { replace: true });
    }
  }, [loading, isMiningCompanyRoute, isMiningCompanyUser, navigate]);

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
    if (isTraderMonthlyContributionFeesRoute && !canAccessTraderMonthlyContributionFees) {
      navigate('/dashboard', { replace: true });
    }
  }, [loading, isAdminUser, isTraderMonthlyContributionFeesRoute, canAccessTraderMonthlyContributionFees, navigate]);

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

  const ownLicenseAlerts = useMemo(() => getOwnLicenseAlerts(traderMember), [traderMember]);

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
        icon: 'users',
        path: '/members',
      });
    }
    if (mayManageAdminCatalog && Array.isArray(minerals)) {
      out.push({
        key: 'minerals',
        label: 'Mineral types',
        value: minerals.length.toLocaleString(),
        sub: 'In catalog',
        icon: 'gem',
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
          tone: 'warning',
          label: 'Expenses awaiting review',
          value: pendingExp.toLocaleString(),
          sub: `${pendFin} finance · ${pendEx} ${ES_LABEL}${pendChair ? ` · ${pendChair} Chairman` : ''}`,
          icon: 'clock',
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
        icon: 'receipt',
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
          icon: 'cart',
        },
        {
          key: 'tr2',
          label: 'My contributions (total)',
          value: formatCompactRwf(salesTotal),
          sub: `${traderTx.length.toLocaleString()} purchase record(s)`,
          icon: 'receipt',
        },
        {
          key: 'tr3',
          tone: outstanding > 0 ? 'warning' : 'primary',
          label: 'Outstanding invoices',
          value: formatCompactRwf(outstanding),
          sub: unpaidCount > 0 ? `${unpaidCount} invoice(s) awaiting payment` : 'All invoices settled',
          icon: 'alert',
        },
        {
          key: 'tr4',
          label: 'Invoices issued',
          value: traderInvoices.length.toLocaleString(),
          sub: traderMember?.companyName || 'Your company',
          icon: 'file',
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
          tone: pendingChair.length > 0 ? 'warning' : 'primary',
          label: 'Awaiting your approval',
          value: pendingChair.length.toLocaleString(),
          sub: pendingChair.length > 0
            ? `${formatCompactRwf(pendingChairTotal)} · ${chairmanApprovalThresholdLabel()}+`
            : `No requests at ${chairmanApprovalThresholdLabel()}+ pending`,
          icon: 'check',
          path: '/expense-requests',
        },
        {
          key: 'ch-members',
          label: 'Registered members',
          value: members.length.toLocaleString(),
          sub: `${activeMembers.toLocaleString()} active`,
          icon: 'users',
        },
        {
          key: 'ch-contrib-month',
          label: 'Contributions this month',
          value: formatCompactRwf(salesThisMonth),
          sub: `RMA collections in ${MONTHS[currentMonthIndex]}`,
          icon: 'calendar',
        },
        {
          key: 'ch-contrib-total',
          label: 'Total contributions',
          value: formatCompactRwf(salesTotal),
          sub: `${transactionsList.length.toLocaleString()} recorded`,
          icon: 'receipt',
        },
        {
          key: 'ch-exp-month',
          label: `Expenses in ${MONTHS[currentMonthIndex]}`,
          value: formatCompactRwf(expensesThisMonth),
          sub: 'Organization spend this month',
          icon: 'wallet',
        },
        {
          key: 'ch-approved-hv',
          label: 'High-value approved',
          value: approvedHighValue.toLocaleString(),
          sub: `Requests at ${chairmanApprovalThresholdLabel()}+ cleared`,
          icon: 'tick',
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
          icon: 'wallet',
        },
        {
          key: 'ex2',
          label: 'Contributions this month',
          value: formatCompactRwf(salesThisMonth),
          sub: `Total RMA contributions in ${MONTHS[currentMonthIndex]}`,
          icon: 'calendar',
        },
        {
          key: 'ex3',
          label: 'Contributions done in total',
          value: formatCompactRwf(salesTotal),
          sub: `${transactionsList.length.toLocaleString()} recorded contribution(s)`,
          icon: 'receipt',
        },
        {
          key: 'ex4',
          tone: pendFin + pendEx + pendChair > 0 ? 'warning' : 'primary',
          label: 'Expenses pending review',
          value: (pendFin + pendEx + pendChair).toLocaleString(),
          sub: `${pendFin} finance · ${pendEx} ${ES_LABEL}${pendChair ? ` · ${pendChair} Chairman` : ''}`,
          icon: 'clock',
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
        icon: 'grid',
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
      };
    }

    return {
      total,
      items: items.map((item) => ({
        ...item,
        pct: Math.round((item.value / total) * 1000) / 10,
      })),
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

  /* ── dashboard home: what each role sees ── */
  const go = (path, activeTab) => () => navigate(path, activeTab ? { state: { activeTab } } : undefined);
  /** Drops the entries this user can't open. */
  const allowedLinks = (entries) => entries
    .filter(([allowed]) => allowed)
    .map(([, label, icon, path, activeTab]) => ({ label, icon, onClick: go(path, activeTab) }));

  const homeDescription = isGeologistDashboard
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
    : 'Summary of members, RMA contributions, vouchers, and expenses.';

  const homeActions = allowedLinks(
    isGeologistDashboard
      ? [[canAccessFieldVisits, 'Record visit', 'plus', '/field-visits']]
      : isEnvironmentalistDashboard
      ? [[canAccessEnvironmentalInspections, 'Record inspection', 'plus', '/environmental-inspections']]
      : isMineEngineerDashboard
      ? [[canAccessMiningIncidents, 'Report incident', 'plus', '/mining-incidents']]
      : isRecoveryOfficerDashboard
      ? [
        [canAccessRecoveryCases, 'Log recovery case', 'plus', '/recovery-cases'],
        [canRecordContributions, 'Record contribution', 'plus', '/mineral-transactions'],
      ]
      : isChairmanDashboard
      ? [[true, 'Review approvals', 'check', '/expense-requests']]
      : isStaffDashboard || isTraderDashboard
      ? []
      : [
        [canCreateMembers, 'Add member', 'userPlus', '/members'],
        [canRecordContributions, 'Record contribution', 'plus', '/mineral-transactions'],
        [canAccessExpenses, 'Submit expense', 'wallet', '/expense-requests'],
      ]
  );

  const homeLinks = allowedLinks(
    isGeologistDashboard
      ? [
        [canAccessWeeklyReports, 'Weekly reports', 'list', '/weekly-reports'],
        [true, 'Field visits', 'pin', '/field-visits'],
        [canViewAreaMiningIncidents, 'Area incidents', 'shield', '/reports', 'area-mining-incidents'],
        [canAccessExpenses, 'Expense requests', 'wallet', '/expense-requests'],
        [canViewReports, 'Reports', 'chart', '/reports'],
      ]
      : isEnvironmentalCoordinatorDashboard
      ? [
        [canAccessWeeklyReports, 'Weekly reports', 'list', '/weekly-reports'],
        [true, 'Environmental inspections', 'leaf', '/environmental-inspections'],
        [canViewReports, 'Inspection reports', 'chart', '/reports', 'environmental-inspections'],
        [canAccessExpenses, 'Expense requests', 'wallet', '/expense-requests'],
      ]
      : isEnvironmentalistDashboard
      ? [
        [canAccessWeeklyReports, 'Weekly reports', 'list', '/weekly-reports'],
        [true, 'Environmental inspections', 'leaf', '/environmental-inspections'],
        [canAccessExpenses, 'Expense requests', 'wallet', '/expense-requests'],
        [canViewReports, 'Reports', 'chart', '/reports'],
      ]
      : isMineEngineerDashboard
      ? [
        [canAccessWeeklyReports, 'Weekly reports', 'list', '/weekly-reports'],
        [true, 'Mining incidents', 'shield', '/mining-incidents'],
        [canAccessExpenses, 'Expense requests', 'wallet', '/expense-requests'],
        [canViewReports, 'Reports', 'chart', '/reports'],
      ]
      : isRecoveryOfficerDashboard
      ? [
        [canAccessWeeklyReports, 'Weekly reports', 'list', '/weekly-reports'],
        [true, 'Recovery cases', 'refresh', '/recovery-cases'],
        [true, 'RMA Contribution', 'receipt', '/mineral-transactions'],
        [canAccessExpenses, 'Expense requests', 'wallet', '/expense-requests'],
        [canViewReports, 'Reports', 'chart', '/reports'],
      ]
      : isStaffDashboard
      ? (canAccessWeeklyReports ? [
        [true, 'Weekly reports', 'list', '/weekly-reports'],
        [canAccessTravelClearance, 'Travel clearance', 'plane', '/travel-clearance'],
        [canAccessLeaveClearance, 'Leave clearance', 'calendar', '/leave-clearance'],
        [canAccessExpenses, 'Expense requests', 'wallet', '/expense-requests'],
      ] : [])
      : isTraderDashboard
      ? [
        [true, 'My Invoices', 'file', '/my-invoices'],
        [true, 'RMA Contribution', 'receipt', '/mineral-transactions'],
        [true, 'Reports', 'chart', '/reports'],
      ]
      : isChairmanDashboard
      ? [
        [canViewAllWeeklyReports, 'Staff weekly reports', 'list', '/weekly-reports'],
        [canReviewTravelClearances, 'Travel clearance', 'plane', '/travel-clearance'],
        [canReviewLeaveClearances, 'Leave clearance', 'calendar', '/leave-clearance'],
        [true, 'Expense reports', 'wallet', '/reports', 'expenses'],
        [true, 'UMUSANZU', 'truck', '/reports', 'supply'],
        [true, 'Contributions', 'receipt', '/mineral-transactions'],
        [true, 'All reports', 'chart', '/reports'],
      ]
      : (canAccessMembers || canAccessExpenses) ? [
        [canAccessUsers, 'Users', 'key', '/users'],
        [canAccessMembers, 'Members', 'users', '/members'],
        [canAccessMembers, 'Minerals', 'gem', '/minerals'],
        [canAccessMembers || canViewMineralTransactions, 'RMA Contribution', 'receipt', '/mineral-transactions'],
        [canAccessExpenses, 'Expense requests', 'wallet', '/expense-requests'],
        [canViewReports, 'Reports', 'chart', '/reports'],
        [canAccessPettyCash, 'Daily expenses', 'cart', '/petty-cash'],
        [canAccessEmployees, 'Employees', 'briefcase', '/employees'],
        [isAdminUser, 'Weekly reports', 'list', '/weekly-reports'],
        [isAdminUser, 'Travel clearance', 'plane', '/travel-clearance'],
        [isAdminUser, 'Leave clearance', 'calendar', '/leave-clearance'],
        [isAdminUser, 'Field visits', 'pin', '/field-visits'],
        [isAdminUser, 'Environmental inspections', 'leaf', '/environmental-inspections'],
        [isAdminUser, 'Mining incidents', 'shield', '/mining-incidents'],
        [isAdminUser, 'Recovery cases', 'refresh', '/recovery-cases'],
        [isAdminUser, 'Field visit reports', 'chart', '/reports', 'field-visits'],
        [isAdminUser, 'Inspection reports', 'chart', '/reports', 'environmental-inspections'],
        [isAdminUser, 'Incident reports', 'chart', '/reports', 'mining-incidents'],
        [isAdminUser, 'Recovery reports', 'chart', '/reports', 'recovery-cases'],
      ] : []
  );

  const monthMetric = (peak, format) => (peak.value > 0 ? `${peak.month} · ${format(peak.value)}` : '—');
  const twoColumns = 'grid gap-5 min-[1240px]:grid-cols-2';

  const contributionsCard = (description, chartHeight) => (
    <Card title="RMA contributions by month" description={description}>
      <MetricStrip
        items={[
          { label: 'Current month', value: formatCompactRwf(salesThisMonth) },
          { label: yearTotalMetricLabel(chartYear), value: formatCompactRwf(salesYearTotal) },
          { label: 'Peak month', value: monthMetric(chartPeak, formatCompactRwf) },
          { label: 'Monthly average', value: formatCompactRwf(avgMonthlySales) },
          { label: 'Contributions this year', value: salesTxThisYear.toLocaleString() },
        ]}
      />
      <MonthlyChart
        totals={monthlySales}
        year={chartYear}
        format={formatCompactRwf}
        highlight={currentMonthIndex}
        loading={overviewLoading}
        height={chartHeight}
        label={`RMA contributions in Rwf by month for ${chartYear}`}
        emptyMessage={isTraderDashboard ? 'No purchase data yet.' : 'No contribution data yet.'}
      />
      {topSalesMonths.length > 0 ? (
        <ChipRow label="Top months" items={topSalesMonths.map((m) => ({ label: m.month, value: formatCompactRwf(m.value) }))} />
      ) : null}
    </Card>
  );

  const contributionColumns = (companyLabel, companyOf) => [
    { label: companyLabel, cell: (row) => <Cell main={companyOf(row) || '—'} sub={String(row.transactionDate || '').slice(0, 10)} /> },
    { label: 'Mineral', width: '28%', cell: (row) => row.mineralName || row.mineralType || row.mineral || '—' },
    { label: 'Amount', width: '32%', align: 'right', cell: (row) => <strong className="text-ink-heading">{formatCompactRwf(Number(row.totalAmount) || 0)}</strong> },
  ];

  const pendingExpensesCard = (className) => (
    <Card
      className={className}
      title="Expenses awaiting review"
      action={canAccessExpenses ? <CardLink onClick={go('/expense-requests')}>View all</CardLink> : null}
      flush
    >
      <DataTable
        loading={overviewLoading}
        rows={pendingExpenseRows}
        emptyText="No expenses awaiting review."
        columns={[
          { label: 'Reference', cell: (row) => <Cell main={row.reference || `EXP-${row.id}`} sub={expenseCategoryLabel(row.category)} /> },
          { label: 'Amount', width: '42%', align: 'right', cell: (row) => <strong className="text-ink-heading">{formatRwf(Number(row.amount) || 0)}</strong> },
        ]}
      />
    </Card>
  );

  const casualtiesCell = (row) => (
    <Cell
      main={`${row.personsInjured ?? 0} injured${Number(row.fatalities) > 0 ? ` · ${row.fatalities} deceased` : ''}`}
      sub={[
        row.injuredPersonNames ? `Injured: ${formatPersonNamesList(row.injuredPersonNames)}` : '',
        row.deceasedPersonNames ? `Deceased: ${formatPersonNamesList(row.deceasedPersonNames)}` : '',
      ].filter(Boolean).join(' · ')}
    />
  );
  const incidentColumns = [
    { label: 'Mining company', width: '24%', cell: (row) => <Cell main={row.memberName || '—'} sub={row.incidentDate || '—'} /> },
    { label: 'Incident', width: '20%', cell: (row) => <Cell main={incidentTypeLabel(row.incidentType)} /> },
    { label: 'Severity', width: '11%', cell: (row) => <SeverityBadge severity={row.severity} /> },
    { label: 'Location', cell: (row) => formatMiningIncidentLocation(row) },
    { label: 'Casualties', width: '18%', cell: casualtiesCell },
  ];

  const incidentStatTiles = [
    { key: 'month', icon: 'calendar', label: 'Incidents this month', value: staffAreaIncidentStats.thisMonth.toLocaleString(), hint: 'In your operating area' },
    { key: 'sites', icon: 'pin', label: 'Mining sites affected', value: staffAreaIncidentStats.sites.toLocaleString(), hint: 'Companies with reported incidents' },
    { key: 'open', icon: 'search', label: 'Open investigations', value: staffAreaIncidentStats.open.toLocaleString(), hint: 'Awaiting closure', tone: staffAreaIncidentStats.open > 0 ? 'warning' : 'primary' },
    { key: 'casualties', icon: 'shield', label: 'Casualties recorded', value: `${staffAreaIncidentStats.injured.toLocaleString()} injured · ${staffAreaIncidentStats.fatalities.toLocaleString()} deceased`, hint: 'Across all area incidents' },
  ];

  /** Charts and latest incidents, shared by the geologist and mine engineer dashboards. */
  const areaIncidentCharts = (companyEmptyMessage, action) => (
    <>
      <div className={twoColumns}>
        <Card title="Companies with most incidents" description="Reported accidents in your operating area" action={action}>
          <RankedBars
            rows={staffAreaIncidentCompanyChart}
            loading={overviewLoading}
            label="Mining companies ranked by reported incidents"
            emptyMessage={companyEmptyMessage}
          />
        </Card>
        <Card title="Incidents by month" description={`Monthly incident volume for ${chartYear}`}>
          <MonthlyChart type="bar" integer totals={staffAreaIncidentMonthlyTotals} year={chartYear} highlight={currentMonthIndex} loading={overviewLoading} label={`Incidents by month for ${chartYear}`} />
        </Card>
      </div>
      <div className={twoColumns}>
        <Card title="Incidents by severity" description="Breakdown of minor, moderate, major, and fatal incidents">
          <RankedBars
            rows={staffAreaIncidentSeverityChart}
            loading={overviewLoading}
            label="Incidents by severity"
            emptyMessage="Severity breakdown appears once incidents are recorded."
          />
        </Card>
        <Card title="Recent area incidents" description="Latest accidents across your assigned province and district" flush>
          <DataTable
            loading={overviewLoading}
            rows={recentAreaMiningIncidents.slice(0, 5)}
            emptyText="No incidents in your area yet."
            columns={[
              { label: 'Company', cell: (row) => <Cell main={row.memberName || '—'} sub={row.incidentDate || '—'} /> },
              { label: 'Severity', width: '26%', cell: (row) => <SeverityBadge severity={row.severity} /> },
              { label: 'Location', width: '36%', cell: (row) => formatMiningIncidentLocation(row) },
            ]}
          />
        </Card>
      </div>
    </>
  );

  if (loading) return <div className="rma-splash"><span className="splash-ring" />Loading…</div>;

  return (
    <div className="rma-root">

      <Sidebar
        groups={navGroups}
        pathname={location.pathname}
        open={sideOpen}
        onClose={closeSidebar}
        name={accountLabel}
        email={user?.email}
        initials={initials}
        role={formatRoleLabel(userRole)}
        onSignOut={openLogoutModal}
      />

      {/* ════════════════════════════════════
          MAIN CONTENT
      ════════════════════════════════════ */}
      <div className="rma-main">

        {/* ── TOP BAR ── */}
        <header className={`rma-topbar${isDashboardHome ? ' rma-topbar--home' : ''}`}>
          <div className="topbar-left">
            <button type="button" className="hamburger" onClick={() => setSideOpen(true)} aria-label="Open menu">
              <Icon name="menu" className="h-5 w-5" />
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
            <span className="role-badge">{formatRoleLabel(userRole) || 'Guest'}</span>
            <NotificationsBell
              role={userRole}
              userId={currentUserId}
              user={user}
              enabled={!loading && Boolean(userRole)}
            />
            <div className="topbar-user">
              <span className="topbar-user-name">{accountLabel}</span>
              <div
                className="topbar-avatar"
                title={[accountLabel, formatRoleLabel(userRole)].filter(Boolean).join(' · ')}
                aria-label={[accountLabel, formatRoleLabel(userRole)].filter(Boolean).join(', ')}
              >
                {initials}
              </div>
            </div>
          </div>
        </header>

        {error && <p className="rma-err" role="alert">{error}</p>}

        {isDashboardHome && ownLicenseAlerts.length > 0 ? (
          <div className="tw px-3 pt-3 font-sans sm:px-5 sm:pt-5">
            <div className="mx-auto flex max-w-[1320px] flex-col gap-3">
              {ownLicenseAlerts.map((alert) => (
                <Alert key={alert.kind} tone={alert.status === 'EXPIRED' ? 'danger' : 'warning'}>
                  <strong className="block">
                    {alert.status === 'EXPIRED' ? `${alert.label} expired` : `${alert.label} expiring soon`}
                  </strong>
                  {alert.message} Please renew it and share the new licence with RMA so your member record stays up to date.
                </Alert>
              ))}
            </div>
          </div>
        ) : null}

        {isUsersRoute && (canAccessUsers || isAdminUser) ? (
          <UsersPage embedded />
        ) : isMembersRoute && (canAccessMembersPage || isAdminUser) ? (
          <MembersPage
            embedded
            userRole={userRole}
            canCreateMembers={canCreateMembers || isMemberEditorStaff}
            canMutateMember={(member) => canMutateMemberFor(userRole, member) || isMemberEditorStaff}
            canDeleteMember={(member) => canMutateMemberFor(userRole, member)}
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
        ) : isTraderMonthlyContributionFeesRoute && (canAccessTraderMonthlyContributionFees || isAdminUser) ? (
          <TraderMonthlyContributionFeesPage embedded />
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
        ) : isMiningCompanyUser && (isMiningCompanyRoute || isDashboardHome) ? (
          <MiningCompanyPortalPage
            key={location.pathname}
            embedded
            user={user}
            view={
              location.pathname === '/my-production'
                ? 'production'
                : location.pathname === '/my-contributions'
                  ? 'contributions'
                  : location.pathname === '/my-supply'
                    ? 'supply'
                    : 'overview'
            }
          />
        ) : isMiningCompanyRoute ? null : (
          <div className="tw w-full p-3 font-sans text-ink sm:p-5">
            <div className="mx-auto flex max-w-[1320px] flex-col gap-5">
              <header className="flex flex-col gap-4">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div className="min-w-0 max-w-2xl flex-1 basis-80">
                    <p className="m-0 text-sm font-medium text-ink-muted">
                      {new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                    </p>
                    <h2 className="m-0 mt-1 text-2xl font-bold text-ink-heading">
                      {greetingForHour()}, {accountLabel.split(' ')[0] || accountLabel}
                    </h2>
                    <p className="m-0 mt-1 text-sm leading-relaxed text-ink-muted">{homeDescription}</p>
                  </div>
                  {homeActions.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {homeActions.map((action, i) => (
                        <button key={action.label} type="button" className={btn(i === 0 ? 'primary' : 'secondary')} onClick={action.onClick}>
                          <Icon name={action.icon} />
                          {action.label}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
                <LinkPills items={homeLinks} />
              </header>

              {!isStaffDashboard ? (
                <>
                  <StatRow
                    label="Key figures"
                    loading={overviewLoading}
                    items={kpiCards.map((s) => ({
                      key: s.key,
                      icon: s.icon,
                      label: s.label,
                      value: s.value,
                      hint: s.sub,
                      tone: s.tone,
                      onClick: s.path ? () => navigate(s.path) : undefined,
                      ariaLabel: s.path ? `${s.label}: ${s.value}. ${s.sub}. Open ${KPI_PATH_LABELS[s.path] || 'page'}.` : undefined,
                    }))}
                  />

                  {isChairmanDashboard ? (
                    <Card
                      title="High-value expense approvals"
                      count={overviewLoading ? null : chairmanStats?.pendingChairCount}
                      description={`Final sign-off required on requests of ${chairmanApprovalThresholdLabel()} and above after Finance and ${ES_LABEL} review.`}
                      action={<CardLink onClick={go('/expense-requests')}>Open expense requests</CardLink>}
                      flush
                    >
                      {chairmanStats && chairmanStats.pipelineExsec > 0 ? (
                        <p className="m-0 flex items-start gap-2 border-b border-border bg-primary-soft px-5 py-3 text-sm text-primary-hover">
                          <Icon name="clock" className="mt-0.5 h-4 w-4 shrink-0" />
                          <span>
                            {chairmanStats.pipelineExsec} high-value request{chairmanStats.pipelineExsec === 1 ? '' : 's'} currently with {ES_LABEL} — will reach you after executive secretary approval.
                          </span>
                        </p>
                      ) : null}
                      <DataTable
                        wide
                        loading={overviewLoading}
                        rows={chairmanPendingRows}
                        emptyText={`No expense requests awaiting your approval. High-value items appear here after ${ES_LABEL} sign-off.`}
                        columns={[
                          {
                            label: 'Reference',
                            width: '20%',
                            cell: (row) => (
                              <button
                                type="button"
                                className="cursor-pointer break-all border-0 bg-transparent p-0 text-left font-sans text-sm font-semibold text-primary hover:underline"
                                onClick={go('/expense-requests')}
                              >
                                {row.reference || `EXP-${row.id}`}
                              </button>
                            ),
                          },
                          { label: 'Submitted by', cell: (row) => <Cell main={row.staffName || '—'} sub={String(row.expenseDate || '').slice(0, 10)} /> },
                          { label: 'Category', width: '20%', cell: (row) => expenseCategoryLabel(row.category) },
                          { label: `${ES_LABEL} approver`, width: '19%', cell: (row) => row.exsecApproverName || '—' },
                          { label: 'Amount', width: '17%', align: 'right', cell: (row) => <strong className="text-ink-heading">{formatRwf(Number(row.amount) || 0)}</strong> },
                        ]}
                      />
                    </Card>
                  ) : null}

                  {isChairmanDashboard && chairmanStats && !overviewLoading ? (
                    <StatRow
                      label="Operational overview"
                      items={[
                        { key: 'visits', icon: 'pin', label: 'Field visits this month', value: chairmanStats.fieldVisitsMonth.toLocaleString(), hint: 'Geology site activity' },
                        { key: 'inspections', icon: 'leaf', label: 'Environmental inspections', value: chairmanStats.inspectionsMonth.toLocaleString(), hint: 'This month' },
                        { key: 'incidents', icon: 'shield', label: 'Open mining incidents', value: chairmanStats.openIncidents.toLocaleString(), hint: 'Under investigation' },
                        {
                          key: 'recovery',
                          icon: 'refresh',
                          label: 'Recovery cases open',
                          value: chairmanStats.openRecovery.toLocaleString(),
                          hint: chairmanStats.recoveryOutstanding > 0
                            ? `${formatCompactRwf(chairmanStats.recoveryOutstanding)} outstanding`
                            : 'Contribution follow-ups',
                        },
                      ]}
                    />
                  ) : null}

                  <div className="grid gap-5 min-[1240px]:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
                    {contributionsCard(
                      isTraderDashboard
                        ? `Your purchases · Year ${chartYear}`
                        : canViewMineralTransactions
                        ? `Year ${chartYear} · from recorded contributions`
                        : 'Totals appear when you can access transaction data',
                      isTraderDashboard ? 380 : isFinanceDashboard || isChairmanDashboard ? undefined : 320
                    )}

                    <div className="flex min-w-0 flex-col gap-5">
                      {isFinanceDashboard || isChairmanDashboard ? (
                        <Card className="flex-1" title="Expenses by month" description={`Year ${chartYear} · from recorded expenses`}>
                          <MetricStrip
                            items={[
                              { label: 'Current month', value: formatCompactRwf(expensesThisMonth) },
                              { label: yearTotalMetricLabel(chartYear), value: formatCompactRwf(expensesYearTotal) },
                              { label: 'Peak month', value: monthMetric(expensePeak, formatCompactRwf) },
                              { label: 'Monthly average', value: formatCompactRwf(avgMonthlyExpense) },
                            ]}
                          />
                          <MonthlyChart
                            type="bar"
                            totals={monthlyExpenses}
                            year={chartYear}
                            format={formatCompactRwf}
                            highlight={currentMonthIndex}
                            loading={overviewLoading}
                            label={`Expenses in Rwf by month for ${chartYear}`}
                            emptyMessage="No expense data yet."
                          />
                          {topExpenseMonths.length > 0 ? (
                            <ChipRow label="Top months" items={topExpenseMonths.map((m) => ({ label: m.month, value: formatCompactRwf(m.value) }))} />
                          ) : null}
                        </Card>
                      ) : (
                        <Card
                          title="Contributions by mineral type"
                          description={isTraderDashboard ? 'Your purchases this month' : 'This month'}
                        >
                          {mineralTypeBreakdown.items.length > 0 && !overviewLoading ? (
                            <p className="m-0 mb-4 text-2xl font-bold text-ink-heading">{formatCompactRwf(mineralTypeBreakdown.total)}</p>
                          ) : null}
                          <RankedBars
                            rows={mineralTypeBreakdown.items.map((item) => ({
                              name: item.label,
                              count: item.value,
                              display: `${formatCompactRwf(item.value)} · ${item.pct}%`,
                            }))}
                            loading={overviewLoading}
                            label="Contributions this month by mineral type"
                            emptyMessage={isTraderDashboard ? 'No purchases recorded for you this month.' : 'No monthly contribution data yet.'}
                          />
                        </Card>
                      )}

                      {isTraderDashboard ? (
                        <Card className="flex-1" title="Recent contributions" description="Your latest mineral purchases" flush>
                          <DataTable
                            loading={overviewLoading}
                            rows={recentContributionRows}
                            emptyText="No purchase records yet."
                            columns={[
                              {
                                label: 'Mining company',
                                cell: (row) => (
                                  <Cell
                                    main={row.sellerName || '—'}
                                    sub={`${row.mineralName || row.mineralType || row.mineral || '—'} · ${String(row.transactionDate || '').slice(0, 10) || '—'}`}
                                  />
                                ),
                              },
                              { label: 'Amount', width: '42%', align: 'right', cell: (row) => <strong className="text-ink-heading">{formatCompactRwf(Number(row.totalAmount) || 0)}</strong> },
                            ]}
                          />
                        </Card>
                      ) : null}
                      {/* Finance has this list lower down; the chairman has the approvals card above. */}
                      {!isTraderDashboard && !isFinanceDashboard && !isChairmanDashboard ? pendingExpensesCard('flex-1') : null}
                    </div>
                  </div>

                  {showSupplierSupplyChart ? (
                    <Card
                      title="Mining company deliveries"
                      description={`Year ${supplierChartYear} · from recorded deliveries${!isAllSuppliersView && selectedDashboardSupplier?.companyName ? ` · ${selectedDashboardSupplier.companyName}` : ''}`}
                      action={(
                        <>
                          <select
                            className={cx(inputBase, 'h-9 !w-auto max-w-[220px] cursor-pointer px-3')}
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
                          <select
                            className={cx(inputBase, 'h-9 !w-auto cursor-pointer px-3')}
                            value={selectedPeriod}
                            onChange={(e) => setSelectedPeriod(e.target.value)}
                            aria-label="Select period"
                          >
                            {PERIOD_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>{opt.label}</option>
                            ))}
                          </select>
                          {canViewReports && !isAllSuppliersView && dashboardSupplierId ? (
                            <button
                              type="button"
                              className={btn('soft', 'sm', '!h-9')}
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
                        </>
                      )}
                    >
                      <MetricStrip
                        items={[
                          { label: selectedPeriodMeta.label, value: formatKg(supplierPeriodQty) },
                          { label: yearTotalMetricLabel(supplierChartYear), value: formatKg(supplierYearQty) },
                          { label: 'Peak month', value: monthMetric(supplierPeak, formatKg) },
                          { label: 'Monthly average', value: formatKg(avgMonthlySupplierQty) },
                          { label: 'Deliveries this year', value: supplierDeliveriesYear.toLocaleString() },
                        ]}
                      />
                      <MonthlyChart
                        totals={supplierMonthlyQty}
                        year={supplierChartYear}
                        format={formatKg}
                        highlight={supplierPeriodIndex}
                        loading={overviewLoading}
                        label={`Mining company deliveries in kg by month for ${supplierChartYear}`}
                        emptyMessage="No delivery data yet."
                      />
                      {!isAllSuppliersView ? (
                        <ChipRow
                          label="Filtered company"
                          items={[{
                            label: selectedDashboardSupplier?.companyName || 'Selected',
                            value: 'Clear filter',
                            onClick: () => setDashboardSupplierId('all'),
                          }]}
                        />
                      ) : topSupplierMonths.length > 0 ? (
                        <ChipRow label="Top months" items={topSupplierMonths.map((m) => ({ label: m.month, value: formatKg(m.value) }))} />
                      ) : null}
                      {isAllSuppliersView && topSuppliersDisplay.length > 0 ? (
                        <ChipRow
                          label={`Top mining companies in ${selectedPeriodMeta.label}`}
                          items={topSuppliersDisplay.map((s) => ({
                            key: String(s.id),
                            label: s.name,
                            value: formatKg(s.qty),
                            onClick: () => setDashboardSupplierId(String(s.id)),
                          }))}
                          extra={moreSuppliersCount > 0
                            ? `${moreSuppliersCount} more ${moreSuppliersCount === 1 ? 'company' : 'companies'}`
                            : null}
                        />
                      ) : null}
                    </Card>
                  ) : null}

                  {!isTraderDashboard ? (
                    <div className={isFinanceDashboard ? twoColumns : 'grid gap-5'}>
                      <Card
                        title="Recent contributions"
                        action={canViewMineralTransactions ? <CardLink onClick={go('/mineral-transactions')}>View all</CardLink> : null}
                        flush
                      >
                        <DataTable
                          loading={overviewLoading}
                          rows={recentContributionRows}
                          emptyText="No contribution records yet."
                          columns={contributionColumns('Member', (row) => row.sellerName || row.buyerName)}
                        />
                      </Card>
                      {isFinanceDashboard ? pendingExpensesCard() : null}
                    </div>
                  ) : null}
                </>
              ) : null}

              {(showMiningIncidentChart && !viewsStaffAreaMiningIncidents && !isChairmanDashboard && !isOperationDashboard)
                || (showRecoveryCaseChart && !isRecoveryOfficerDashboard && !isOperationDashboard) ? (
                <div className={isChairmanDashboard ? 'grid gap-5' : 'grid gap-5 min-[1240px]:grid-cols-[repeat(auto-fit,minmax(420px,1fr))]'}>
                  {showMiningIncidentChart && !viewsStaffAreaMiningIncidents && !isChairmanDashboard ? (
                    <Card
                      title="Mining companies with most incidents"
                      description="Incident counts across all reported operational accidents"
                      action={canAccessMiningIncidents
                        ? <CardLink onClick={go('/mining-incidents')}>Open incidents</CardLink>
                        : <CardLink onClick={go('/reports', 'mining-incidents')}>View reports</CardLink>}
                    >
                      <RankedBars
                        rows={incidentCompanyChart}
                        loading={overviewLoading}
                        label="Mining companies ranked by reported incidents"
                        emptyMessage="No incident data to chart yet. Counts will appear once mine engineers record operational accidents."
                      />
                    </Card>
                  ) : null}
                  {showRecoveryCaseChart && !isRecoveryOfficerDashboard ? (
                    <Card
                      title="Traders with highest outstanding recovery"
                      description="Outstanding balance by mineral trader from recovery cases"
                      action={canAccessRecoveryCases
                        ? <CardLink onClick={go('/recovery-cases')}>Open recovery cases</CardLink>
                        : <CardLink onClick={go('/reports', 'recovery-cases')}>View reports</CardLink>}
                    >
                      <RankedBars
                        rows={recoveryCompanyChart}
                        format={formatCompactRwf}
                        loading={overviewLoading}
                        label="Mineral traders ranked by outstanding balance"
                        emptyMessage="No outstanding recovery balances to chart yet."
                      />
                    </Card>
                  ) : null}
                </div>
              ) : null}

              {isGeologistDashboard && canAccessFieldVisits ? (
                <>
                  <StatRow
                    label="Field visit summary"
                    loading={overviewLoading}
                    items={[
                      { key: 'month', icon: 'calendar', label: 'Visits this month', value: geologistStats.thisMonth.toLocaleString(), hint: 'Recorded by you' },
                      { key: 'sites', icon: 'pin', label: 'Mining sites visited', value: geologistStats.sites.toLocaleString(), hint: 'Distinct companies' },
                      { key: 'pdf', icon: 'file', label: 'PDF reports', value: geologistStats.withPdf.toLocaleString(), hint: 'Visits with attached report' },
                      { key: 'total', icon: 'list', label: 'Total field visits', value: geologistStats.total.toLocaleString(), hint: 'All time' },
                    ]}
                  />
                  <div className={twoColumns}>
                    <Card title="Mining sites visited most" description="Companies ranked by your geology field visits">
                      <RankedBars rows={geologistSiteChart} loading={overviewLoading} label="Mining sites ranked by field visits" emptyMessage="Site rankings appear once you record field visits." />
                    </Card>
                    <Card title="Field visits by month" description={`Your monthly visit volume for ${chartYear}`}>
                      <MonthlyChart type="bar" integer totals={geologistMonthlyTotals} year={chartYear} highlight={currentMonthIndex} loading={overviewLoading} label={`Field visits by month for ${chartYear}`} />
                    </Card>
                  </div>
                  <Card title="My field visits" description="Recent geology site visits" action={<CardLink onClick={go('/field-visits')}>Open field visits</CardLink>} flush>
                    <DataTable
                      loading={overviewLoading}
                      rows={ownFieldVisits}
                      emptyText="No field visits recorded yet."
                      columns={[
                        { label: 'Mining site', cell: (row) => <Cell main={row.memberName || '—'} sub={row.visitDate || '—'} /> },
                        { label: 'Coordinates', width: '32%', cell: (row) => formatGps(row.gpsLat, row.gpsLng) },
                        { label: 'Report', width: '32%', cell: (row) => (row.hasPdf ? row.pdfFileName || 'PDF attached' : '—') },
                      ]}
                    />
                  </Card>
                </>
              ) : null}

              {isGeologistDashboard && canViewAreaMiningIncidents ? (
                <>
                  <StatRow label="Mining incident summary" loading={overviewLoading} items={incidentStatTiles} />
                  {areaIncidentCharts(
                    'No company rankings yet — counts appear once mine engineers record incidents in your district.',
                    <CardLink onClick={go('/reports', 'area-mining-incidents')}>Open incident reports</CardLink>
                  )}
                  <Card
                    title="All mining incidents in your area"
                    count={overviewLoading ? null : staffAreaIncidentStats.total.toLocaleString()}
                    description="Full register of operational accidents — read-only view for geology field planning"
                    action={<CardLink onClick={go('/reports', 'area-mining-incidents')}>Export incident reports</CardLink>}
                    flush
                  >
                    <DataTable
                      wide
                      maxHeight
                      loading={overviewLoading}
                      rows={allAreaMiningIncidents}
                      emptyText="No mining incidents recorded in your operating area yet."
                      columns={[
                        { label: 'Mining company', width: '19%', cell: (row) => <Cell main={row.memberName || '—'} sub={row.incidentDate || '—'} /> },
                        { label: 'Incident', width: '17%', cell: (row) => <Cell main={incidentTypeLabel(row.incidentType)} sub={`Reported by ${row.staffName || '—'}`} /> },
                        { label: 'Severity', width: '11%', cell: (row) => <SeverityBadge severity={row.severity} /> },
                        { label: 'Location', cell: (row) => formatMiningIncidentLocation(row) },
                        { label: 'Casualties', width: '16%', cell: casualtiesCell },
                        {
                          label: 'Investigation',
                          width: '18%',
                          cell: (row) => <Cell main={investigationStatusLabel(row.investigationStatus)} sub={`Operations suspended: ${row.operationsSuspended ? 'Yes' : 'No'}`} />,
                        },
                      ]}
                    />
                  </Card>
                </>
              ) : null}

              {isMineEngineerDashboard && canAccessMiningIncidents ? (
                <>
                  <StatRow label="Mining safety summary" loading={overviewLoading} items={incidentStatTiles} />
                  {areaIncidentCharts('No company rankings yet — the chart fills in once incidents are recorded in your district.')}
                  <Card
                    title="My incident reports"
                    count={overviewLoading ? null : staffAreaIncidentStats.myReports.toLocaleString()}
                    description="Latest incidents you have submitted"
                    action={<CardLink onClick={go('/mining-incidents')}>Open incidents</CardLink>}
                    flush
                  >
                    <DataTable wide loading={overviewLoading} rows={ownMiningIncidents} emptyText="No mining incidents recorded yet." columns={incidentColumns} />
                  </Card>
                </>
              ) : null}

              {isEnvironmentalistDashboard && canAccessEnvironmentalInspections ? (
                <>
                  <StatRow
                    label="Environmental inspection summary"
                    loading={overviewLoading}
                    items={[
                      { key: 'month', icon: 'calendar', label: 'Inspections this month', value: environmentalistStats.thisMonth.toLocaleString(), hint: 'Recorded by you' },
                      { key: 'sites', icon: 'pin', label: 'Mining sites covered', value: environmentalistStats.sites.toLocaleString(), hint: 'Distinct companies inspected' },
                      { key: 'total', icon: 'leaf', label: 'Total inspections', value: environmentalistStats.total.toLocaleString(), hint: 'All time' },
                      { key: 'pending', icon: 'clock', label: 'Pending expenses', value: staffExpenseStats?.pending?.toLocaleString() ?? '0', hint: 'Your requests in review' },
                    ]}
                  />
                  <div className={twoColumns}>
                    <Card title="Mining sites inspected most" description="Companies ranked by your environmental inspections">
                      <RankedBars rows={environmentalistSiteChart} loading={overviewLoading} label="Mining sites ranked by inspections" emptyMessage="Site rankings appear once you record environmental inspections." />
                    </Card>
                    <Card title="Inspections by month" description={`Your monthly inspection volume for ${chartYear}`}>
                      <MonthlyChart type="bar" integer totals={environmentalistMonthlyTotals} year={chartYear} highlight={currentMonthIndex} loading={overviewLoading} label={`Inspections by month for ${chartYear}`} />
                    </Card>
                  </div>
                  <Card title="My environmental inspections" description="Recent site inspections" action={<CardLink onClick={go('/environmental-inspections')}>Open inspections</CardLink>} flush>
                    <DataTable
                      loading={overviewLoading}
                      rows={ownEnvironmentalInspections}
                      emptyText="No environmental inspections recorded yet."
                      columns={[
                        { label: 'Mining site', cell: (row) => <Cell main={row.memberName || '—'} sub={row.visitDate || '—'} /> },
                        { label: 'Location', width: '34%', cell: (row) => formatLocationPath([row.district, row.sector, row.cell, row.village]) || '—' },
                        { label: 'Notes', width: '36%', cell: (row) => (row.notes ? <span className="line-clamp-3">{row.notes}</span> : '—') },
                      ]}
                    />
                  </Card>
                </>
              ) : null}

              {isRecoveryOfficerDashboard ? (
                <StatRow
                  label="Recovery summary"
                  loading={overviewLoading}
                  items={[
                    ...(canViewMineralTransactions ? [
                      { key: 'month', icon: 'receipt', label: 'Contributions this month', value: formatCompactRwf(salesThisMonth), hint: `RMA contributions in ${MONTHS[currentMonthIndex]}` },
                    ] : []),
                    ...(staffExpenseStats ? [
                      { key: 'pending', icon: 'clock', label: 'Expenses in review', value: staffExpenseStats.pending.toLocaleString(), hint: 'Your requests awaiting a decision' },
                    ] : []),
                  ]}
                />
              ) : null}

              {isRecoveryOfficerDashboard && canAccessRecoveryCases ? (
                <div className={twoColumns}>
                  <Card title="Traders with highest outstanding recovery" description="Outstanding balances by mineral trader from logged recovery cases">
                    <RankedBars
                      rows={recoveryCompanyChart}
                      format={formatCompactRwf}
                      loading={overviewLoading}
                      label="Mineral traders ranked by outstanding balance"
                      emptyMessage="No outstanding recovery balances yet. Log recovery cases to track trader arrears."
                    />
                  </Card>
                  <Card title="My recovery cases" description="Your recent follow-ups" action={<CardLink onClick={go('/recovery-cases')}>Open recovery cases</CardLink>} flush>
                    <DataTable
                      loading={overviewLoading}
                      rows={ownRecoveryCases}
                      emptyText="No recovery cases recorded yet."
                      columns={[
                        {
                          label: 'Mineral trader',
                          cell: (row) => <Cell main={row.memberName || '—'} sub={`${row.referenceNumber || '—'} · ${row.recoveryDate || '—'} · ${recoveryTypeLabel(row.recoveryType)}`} />,
                        },
                        { label: 'Status', width: '30%', cell: (row) => recoveryStatusLabel(row.status) },
                        { label: 'Outstanding', width: '28%', align: 'right', cell: (row) => <strong className="text-ink-heading">{formatCompactRwf(Number(row.outstandingBalance) || 0)}</strong> },
                      ]}
                    />
                  </Card>
                </div>
              ) : null}

              {isRecoveryOfficerDashboard && canViewMineralTransactions ? (
                <>
                  {contributionsCard(`Year ${chartYear} · all recorded contributions`)}
                  <Card
                    title="Recent contributions"
                    description="Latest RMA contributions from mining companies nationwide"
                    action={<CardLink onClick={go('/mineral-transactions')}>Open contributions</CardLink>}
                    flush
                  >
                    <DataTable
                      loading={overviewLoading}
                      rows={recoveryRecentContributions}
                      emptyText="No contribution records yet."
                      columns={contributionColumns('Mining company', (row) => row.sellerName)}
                    />
                  </Card>
                </>
              ) : null}

              {showEnvironmentalInspectionChart ? (
                <>
                  <StatRow
                    label="Environmental oversight summary"
                    loading={overviewLoading}
                    items={[
                      { key: 'month', icon: 'calendar', label: 'Inspections this month', value: envCoordinatorStats.thisMonth.toLocaleString(), hint: 'Recorded in your operating area' },
                      { key: 'sites', icon: 'pin', label: 'Mining sites covered', value: envCoordinatorStats.sites.toLocaleString(), hint: 'Distinct companies inspected' },
                      { key: 'officers', icon: 'users', label: 'Environmentalists', value: envCoordinatorStats.officers.toLocaleString(), hint: 'Active field officers' },
                      { key: 'total', icon: 'leaf', label: 'Total inspections', value: envCoordinatorStats.total.toLocaleString(), hint: 'All time in your area' },
                    ]}
                  />
                  <div className={twoColumns}>
                    <Card title="Mining sites with most inspections" description="Inspection visits in your operating area" action={<CardLink onClick={go('/environmental-inspections')}>View register</CardLink>}>
                      <RankedBars
                        rows={envInspectionCompanyChart}
                        loading={overviewLoading}
                        label="Mining sites ranked by environmental inspections"
                        emptyMessage="No inspection data yet. Rankings appear once environmentalists record site visits in your area."
                      />
                    </Card>
                    <Card title="Inspections by month" description={`Monthly inspection volume for ${chartYear}`} action={<CardLink onClick={go('/reports', 'environmental-inspections')}>Export reports</CardLink>}>
                      <MonthlyChart type="bar" integer totals={envInspectionMonthlyTotals} year={chartYear} highlight={currentMonthIndex} loading={overviewLoading} label={`Inspections by month for ${chartYear}`} />
                    </Card>
                  </div>
                  <div className={twoColumns}>
                    <Card title="Environmentalist activity" description="Field officers ranked by inspections logged in your area" flush>
                      <DataTable
                        loading={overviewLoading}
                        rows={envOfficerActivity}
                        emptyText="No environmentalist activity recorded yet."
                        columns={[
                          { label: 'Environmentalist', cell: (row) => <Cell main={row.name} /> },
                          { label: 'Inspections', width: '26%', align: 'right', cell: (row) => row.count },
                          { label: 'Last visit', width: '30%', cell: (row) => row.lastDate || '—' },
                        ]}
                      />
                    </Card>
                    <Card title="Recent area inspections" description="Latest environmental site visits" action={<CardLink onClick={go('/environmental-inspections')}>Open inspections</CardLink>} flush>
                      <DataTable
                        loading={overviewLoading}
                        rows={recentAreaInspections}
                        emptyText="No environmental inspections recorded in your area yet."
                        columns={[
                          { label: 'Mining site', cell: (row) => <Cell main={row.memberName || '—'} sub={row.visitDate || '—'} /> },
                          { label: 'Environmentalist', width: '30%', cell: (row) => row.staffName || '—' },
                          { label: 'Location', width: '34%', cell: (row) => formatLocationPath([row.sector, row.cell, row.village]) || '—' },
                        ]}
                      />
                    </Card>
                  </div>
                </>
              ) : null}

              {isStaffDashboard && !isStaffFunctionDashboard && staffExpenseStats ? (
                <StatRow
                  label="Expense request summary"
                  loading={overviewLoading}
                  items={[
                    { key: 'total', icon: 'wallet', label: 'Expense requests', value: staffExpenseStats.total.toLocaleString(), hint: 'Submitted by you' },
                    { key: 'pending', icon: 'clock', label: 'In review', value: staffExpenseStats.pending.toLocaleString(), hint: 'Awaiting a decision' },
                    { key: 'approved', icon: 'check', label: 'Approved', value: staffExpenseStats.approved.toLocaleString(), hint: 'All time' },
                  ]}
                />
              ) : null}

              {viewsOwnExpensesOnly && canAccessExpenses ? (
                <Card
                  title="My expense requests"
                  count={overviewLoading ? null : staffExpenseStats?.total?.toLocaleString()}
                  description="Your latest requests and reviewer feedback"
                  action={<CardLink onClick={go('/expense-requests')}>Open expense requests</CardLink>}
                  flush
                >
                  <DataTable
                    loading={overviewLoading}
                    rows={ownExpenseRequests}
                    emptyText="No expense requests submitted yet."
                    columns={[
                      { label: 'Category', width: '24%', cell: (row) => <Cell main={expenseCategoryLabel(row.category)} sub={row.expenseDate || String(row.createdAt || '').slice(0, 10) || '—'} /> },
                      { label: 'Amount', width: '20%', align: 'right', cell: (row) => <strong className="text-ink-heading">{formatCompactRwf(Number(row.amount) || 0)}</strong> },
                      {
                        label: 'Status',
                        width: '26%',
                        cell: (row) => <Badge tone={expenseStatusTone(row.status)} className="!whitespace-normal">{formatExpenseStatus(row.status)}</Badge>,
                      },
                      { label: 'Feedback', cell: (row) => <span className="text-ink-muted">{formatExpenseFeedback(row)}</span> },
                    ]}
                  />
                </Card>
              ) : null}
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={showLogoutModal}
        icon="logout"
        title="Sign out?"
        message="You will need to log in again to use the portal."
        confirmLabel="Sign out"
        onConfirm={handleLogout}
        onCancel={() => setShowLogoutModal(false)}
      />
    </div>
  );
}
