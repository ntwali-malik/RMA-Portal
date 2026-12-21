import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  canAccessEnvironmentalInspectionsFor,
  canAccessFieldVisitsFor,
  canAccessLeaveClearanceFor,
  canAccessMiningIncidentsFor,
  canAccessRecoveryCasesFor,
  canAccessTravelClearanceFor,
  canAccessWeeklyReportsFor,
  canManageExpensesFor,
  canManageInvoicesFor,
  canReviewLeaveClearancesFor,
  canReviewStaffReportsFor,
  canReviewTravelClearancesFor,
  canViewMembersFor,
  isAdminRole,
  normalizeRole,
} from '../auth/authSession';
import { listMembers } from '../services/memberService';
import { getMyCompany } from '../services/miningCompanyService';
import { listExpenses } from '../services/expenseService';
import { listTravelClearances } from '../services/travelClearanceService';
import { listLeaveClearances } from '../services/leaveClearanceService';
import { listStaffWeeklyReports } from '../services/staffWeeklyReportService';
import { listFieldVisits } from '../services/fieldVisitService';
import { listEnvironmentalInspections } from '../services/environmentalInspectionService';
import { listMiningIncidents } from '../services/miningIncidentService';
import { listRecoveryCases } from '../services/recoveryCaseService';
import { listPendingTraderPayments } from '../services/invoiceService';
import { buildAppNotifications, countAppNotifications } from '../utils/appNotifications';
import { findMineralTraderMemberByEmail } from '../utils/traderMember';

const REFRESH_MS = 60_000;

function safeList(promise) {
  return promise.then((d) => (Array.isArray(d) ? d : [])).catch(() => []);
}

/**
 * Loads role-scoped alert feeds for the topbar bell.
 * Admin: system-wide. Others: only assigned queues + own items.
 *
 * @param {{ role?: string|null, userId?: number|null, user?: object|null, enabled?: boolean }} options
 */
export function useAppNotifications({ role, userId, user = null, enabled = true } = {}) {
  const [data, setData] = useState(/** @type {Record<string, unknown[]>} */ ({}));
  const [loading, setLoading] = useState(false);
  const [lastFetchedAt, setLastFetchedAt] = useState(/** @type {Date|null} */ (null));
  const activeRef = useRef(true);

  const normalizedRole = normalizeRole(role);
  const isAdmin = isAdminRole(normalizedRole);

  const caps = useMemo(() => {
    // Role-assigned review queues only (Admin gets everything via isAdmin in the builder).
    const canReviewExpensesFinance = normalizedRole === 'FINANCE';
    const canReviewExpensesExsec = normalizedRole === 'EXSEC';
    const canReviewExpensesChairman = normalizedRole === 'CHAIRMAN';
    const canReviewTravel = canReviewTravelClearancesFor(normalizedRole) && !isAdmin;
    const canAccessTravel = canAccessTravelClearanceFor(normalizedRole);
    const canReviewLeave = canReviewLeaveClearancesFor(normalizedRole) && !isAdmin;
    const canAccessLeave = canAccessLeaveClearanceFor(normalizedRole);
    const canReviewWeekly = canReviewStaffReportsFor(normalizedRole) && !isAdmin;
    const canAccessWeekly = canAccessWeeklyReportsFor(normalizedRole);
    const canAccessExpenses = canManageExpensesFor(normalizedRole);
    const canAccessFieldVisits = isAdmin || canAccessFieldVisitsFor(normalizedRole, user);
    const canAccessEnvironmentalInspections = isAdmin || canAccessEnvironmentalInspectionsFor(normalizedRole, user);
    const canAccessMiningIncidents = isAdmin || canAccessMiningIncidentsFor(normalizedRole, user);
    const canAccessRecoveryCases = isAdmin || canAccessRecoveryCasesFor(normalizedRole, user);
    const canVerifyPayments = normalizedRole === 'FINANCE';
    const openMembersForLicenses = canViewMembersFor(normalizedRole);
    // Members sign in as Mineral Traders; their member record is matched by email.
    const isMemberUser = normalizedRole === 'MTRADER';
    const isMiningCompanyUser = normalizedRole === 'MCOMPANY';

    return {
      isAdmin,
      isMemberUser,
      isMiningCompanyUser,
      openMembersForLicenses,
      canAccessExpenses,
      canReviewExpensesFinance,
      canReviewExpensesExsec,
      canReviewExpensesChairman,
      canReviewTravel,
      canAccessTravel,
      canReviewLeave,
      canAccessLeave,
      canReviewWeekly,
      canAccessWeekly,
      canAccessFieldVisits,
      canAccessEnvironmentalInspections,
      canAccessMiningIncidents,
      canAccessRecoveryCases,
      canVerifyPayments,
    };
  }, [normalizedRole, isAdmin, user]);

  const refresh = useCallback(async () => {
    if (!enabled || !normalizedRole) return;
    setLoading(true);
    const next = {};
    const tasks = [];

    const track = (key, promise) => {
      tasks.push(safeList(promise).then((rows) => { next[key] = rows; }));
    };

    // Admin loads org-wide feeds; others only feeds they need for assigned/own alerts.
    if (isAdmin) {
      track('members', listMembers());
      track('expenses', listExpenses());
      track('travelClearances', listTravelClearances());
      track('leaveClearances', listLeaveClearances());
      track('weeklyReports', listStaffWeeklyReports());
      track('fieldVisits', listFieldVisits());
      track('environmentalInspections', listEnvironmentalInspections());
      track('miningIncidents', listMiningIncidents());
      track('recoveryCases', listRecoveryCases());
      track('pendingPayments', listPendingTraderPayments());
    } else {
      if (caps.canAccessExpenses) track('expenses', listExpenses());
      if (caps.canAccessTravel || caps.canReviewTravel) track('travelClearances', listTravelClearances());
      if (caps.canAccessLeave || caps.canReviewLeave) track('leaveClearances', listLeaveClearances());
      if (caps.canAccessWeekly || caps.canReviewWeekly) track('weeklyReports', listStaffWeeklyReports());
      if (caps.canAccessFieldVisits) track('fieldVisits', listFieldVisits());
      if (caps.canAccessEnvironmentalInspections) track('environmentalInspections', listEnvironmentalInspections());
      if (caps.canAccessMiningIncidents) track('miningIncidents', listMiningIncidents());
      if (caps.canAccessRecoveryCases) track('recoveryCases', listRecoveryCases());
      if (caps.canVerifyPayments) track('pendingPayments', listPendingTraderPayments());
      if (caps.isMemberUser) track('members', listMembers());
      if (caps.isMiningCompanyUser) track('ownCompany', getMyCompany().then((m) => (m ? [m] : [])));
    }

    await Promise.all(tasks);
    if (!activeRef.current) return;
    setData(next);
    setLastFetchedAt(new Date());
    setLoading(false);
  }, [enabled, normalizedRole, isAdmin, caps]);

  useEffect(() => {
    activeRef.current = true;
    refresh();
    const timer = window.setInterval(() => { refresh(); }, REFRESH_MS);
    const onFocus = () => { refresh(); };
    window.addEventListener('focus', onFocus);
    return () => {
      activeRef.current = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [refresh]);

  const userEmail = user?.email;
  const ownMember = useMemo(() => {
    if (caps.isMiningCompanyUser) return data.ownCompany?.[0] || null;
    return caps.isMemberUser ? findMineralTraderMemberByEmail(data.members, userEmail) : null;
  }, [caps.isMemberUser, caps.isMiningCompanyUser, data.members, data.ownCompany, userEmail]);

  const notifications = useMemo(
    () => buildAppNotifications({
      role: normalizedRole,
      userId,
      ownMember,
      members: data.members,
      expenses: data.expenses,
      travelClearances: data.travelClearances,
      leaveClearances: data.leaveClearances,
      weeklyReports: data.weeklyReports,
      fieldVisits: data.fieldVisits,
      environmentalInspections: data.environmentalInspections,
      miningIncidents: data.miningIncidents,
      recoveryCases: data.recoveryCases,
      pendingPayments: data.pendingPayments,
      ...caps,
    }),
    [data, caps, normalizedRole, userId, ownMember],
  );

  const totalCount = useMemo(() => countAppNotifications(notifications), [notifications]);

  return {
    notifications,
    totalCount,
    loading,
    lastFetchedAt,
    refresh,
  };
}
