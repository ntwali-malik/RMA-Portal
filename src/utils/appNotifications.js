import {
  getMemberLicenseEntries,
  getOwnLicenseAlerts,
} from './memberLicenseExpiry';

/**
 * @typedef {{
 *   id: string,
 *   category: 'license'|'approval'|'returned'|'payment',
 *   severity: 'critical'|'warning'|'info',
 *   title: string,
 *   detail: string,
 *   path: string,
 *   state?: object,
 *   count: number,
 * }} AppNotification
 */

function push(items, item) {
  if (!item || !item.count) return;
  items.push(item);
}

function isOwner(row, userId, ownerField = 'staffId') {
  if (userId == null || !Number.isFinite(Number(userId))) return false;
  const ownerId = row?.[ownerField] ?? row?.staffId ?? row?.geologistId ?? row?.requestedById;
  return ownerId != null && Number(ownerId) === Number(userId);
}

function licenseNav(filter, openMembersPage) {
  if (openMembersPage) {
    return { path: `/members?license=${encodeURIComponent(filter)}` };
  }
  return {
    path: '/reports',
    state: { activeTab: 'members', memberLicenseFilter: filter },
  };
}

function countRejectedOwned(rows, userId, ownerField, statusField = 'status', rejectedValue = 'REJECTED') {
  if (!Array.isArray(rows) || userId == null) return 0;
  return rows.filter(
    (r) => r?.[statusField] === rejectedValue && isOwner(r, userId, ownerField),
  ).length;
}

function countRejectedAll(rows, statusField = 'status', rejectedValue = 'REJECTED') {
  if (!Array.isArray(rows)) return 0;
  return rows.filter((r) => r?.[statusField] === rejectedValue).length;
}

/**
 * Build role-scoped actionable alerts.
 *
 * Admin sees system-wide alerts.
 * Everyone else only sees items assigned to their role queue or owned by them.
 *
 * @param {{
 *   role?: string|null,
 *   userId?: number|null,
 *   isAdmin?: boolean,
 *   members?: unknown[],
 *   ownMember?: object|null,
 *   expenses?: unknown[],
 *   travelClearances?: unknown[],
 *   leaveClearances?: unknown[],
 *   weeklyReports?: unknown[],
 *   fieldVisits?: unknown[],
 *   environmentalInspections?: unknown[],
 *   miningIncidents?: unknown[],
 *   recoveryCases?: unknown[],
 *   pendingPayments?: unknown[],
 *   openMembersForLicenses?: boolean,
 *   canReviewExpensesFinance?: boolean,
 *   canReviewExpensesExsec?: boolean,
 *   canReviewExpensesChairman?: boolean,
 *   canAccessExpenses?: boolean,
 *   canReviewTravel?: boolean,
 *   canAccessTravel?: boolean,
 *   canReviewLeave?: boolean,
 *   canAccessLeave?: boolean,
 *   canReviewWeekly?: boolean,
 *   canAccessWeekly?: boolean,
 *   canAccessFieldVisits?: boolean,
 *   canAccessEnvironmentalInspections?: boolean,
 *   canAccessMiningIncidents?: boolean,
 *   canAccessRecoveryCases?: boolean,
 *   canVerifyPayments?: boolean,
 * }} ctx
 * @returns {AppNotification[]}
 */
export function buildAppNotifications(ctx) {
  const userId = ctx.userId;
  const isAdmin = Boolean(ctx.isAdmin);
  /** @type {AppNotification[]} */
  const items = [];

  // Org-wide license tracking: Admin only (not personal assignments).
  if (isAdmin && Array.isArray(ctx.members)) {
    let expired = 0;
    let soon = 0;
    let missing = 0;
    const openMembersPage = Boolean(ctx.openMembersForLicenses);
    ctx.members.forEach((m) => {
      getMemberLicenseEntries(m).forEach((entry) => {
        if (entry.status === 'EXPIRED') expired += 1;
        else if (entry.status === 'EXPIRING_SOON') soon += 1;
        else if (entry.status === 'MISSING') missing += 1;
      });
    });
    push(items, {
      id: 'license-expired',
      category: 'license',
      severity: 'critical',
      title: 'Expired member licenses',
      detail: expired === 1 ? '1 license has expired' : `${expired} licenses have expired`,
      ...licenseNav('EXPIRED', openMembersPage),
      count: expired,
    });
    push(items, {
      id: 'license-soon',
      category: 'license',
      severity: 'warning',
      title: 'Licenses expiring soon',
      detail: soon === 1
        ? '1 license expires within 60 days'
        : `${soon} licenses expire within 60 days`,
      ...licenseNav('EXPIRING_SOON', openMembersPage),
      count: soon,
    });
    push(items, {
      id: 'license-missing',
      category: 'license',
      severity: 'warning',
      title: 'Licenses missing expiry',
      detail: missing === 1
        ? '1 license has no expiry date on file'
        : `${missing} licenses have no expiry date on file`,
      ...licenseNav('ATTENTION', openMembersPage),
      count: missing,
    });
  }

  // The signed-in member's own licences (Mineral Trader portal users).
  getOwnLicenseAlerts(ctx.ownMember).forEach((alert) => {
    const expired = alert.status === 'EXPIRED';
    push(items, {
      id: `own-license-${alert.kind}`,
      category: 'license',
      severity: expired ? 'critical' : 'warning',
      title: expired ? `Your ${alert.label.toLowerCase()} has expired` : `Your ${alert.label.toLowerCase()} expires soon`,
      detail: `${alert.message} Please renew it and share the new licence with RMA.`,
      path: '/dashboard',
      count: 1,
    });
  });

  if (ctx.canAccessExpenses && Array.isArray(ctx.expenses)) {
    const expenses = ctx.expenses;

    // Approval queues: Admin sees every stage; others only their assigned stage.
    if (isAdmin || ctx.canReviewExpensesFinance) {
      const count = expenses.filter((e) => e?.status === 'PENDING_FINANCE').length;
      push(items, {
        id: 'expense-finance',
        category: 'approval',
        severity: 'warning',
        title: 'Expenses awaiting Finance',
        detail: count === 1 ? '1 request needs review' : `${count} requests need review`,
        path: '/expense-requests?status=PENDING_FINANCE',
        count,
      });
    }
    if (isAdmin || ctx.canReviewExpensesExsec) {
      const count = expenses.filter((e) => {
        if (e?.status !== 'PENDING_EXSEC') return false;
        // Non-admin reviewers should not review their own submission.
        if (!isAdmin && isOwner(e, userId)) return false;
        return true;
      }).length;
      push(items, {
        id: 'expense-exsec',
        category: 'approval',
        severity: 'warning',
        title: 'Expenses awaiting E.S.',
        detail: count === 1 ? '1 request needs review' : `${count} requests need review`,
        path: '/expense-requests?status=PENDING_EXSEC',
        count,
      });
    }
    if (isAdmin || ctx.canReviewExpensesChairman) {
      const count = expenses.filter((e) => e?.status === 'PENDING_CHAIRMAN').length;
      push(items, {
        id: 'expense-chairman',
        category: 'approval',
        severity: 'warning',
        title: 'Expenses awaiting Chairman',
        detail: count === 1 ? '1 request needs final approval' : `${count} requests need final approval`,
        path: '/expense-requests?status=PENDING_CHAIRMAN',
        count,
      });
    }

    // Declined expenses: Admin sees all; others only their own.
    if (isAdmin) {
      const rejected = countRejectedAll(expenses);
      push(items, {
        id: 'expense-rejected',
        category: 'returned',
        severity: 'critical',
        title: 'Declined expense requests',
        detail: rejected === 1
          ? '1 expense request was declined'
          : `${rejected} expense requests were declined`,
        path: '/expense-requests?status=REJECTED',
        count: rejected,
      });
    } else if (userId != null) {
      const rejected = countRejectedOwned(expenses, userId);
      push(items, {
        id: 'expense-rejected',
        category: 'returned',
        severity: 'critical',
        title: 'Your expense was declined',
        detail: rejected === 1
          ? '1 of your expense requests was declined'
          : `${rejected} of your expense requests were declined`,
        path: '/expense-requests?status=REJECTED',
        count: rejected,
      });
    }
  }

  if (Array.isArray(ctx.travelClearances)) {
    const rows = ctx.travelClearances;
    // Pending review: Admin (all) or assigned travel reviewer (E.S.).
    if (isAdmin || ctx.canReviewTravel) {
      const count = rows.filter((r) => r?.status === 'PENDING').length;
      push(items, {
        id: 'travel-pending',
        category: 'approval',
        severity: 'warning',
        title: 'Travel clearances pending',
        detail: count === 1 ? '1 request awaits review' : `${count} requests await review`,
        path: '/travel-clearance?status=PENDING',
        count,
      });
    }
    if (isAdmin) {
      const returned = countRejectedAll(rows);
      push(items, {
        id: 'travel-returned',
        category: 'returned',
        severity: 'critical',
        title: 'Travel clearances returned',
        detail: returned === 1
          ? '1 travel request was returned'
          : `${returned} travel requests were returned`,
        path: '/travel-clearance?status=REJECTED',
        count: returned,
      });
    } else if (ctx.canAccessTravel && userId != null) {
      const returned = countRejectedOwned(rows, userId);
      push(items, {
        id: 'travel-returned',
        category: 'returned',
        severity: 'critical',
        title: 'Travel clearance returned',
        detail: returned === 1
          ? '1 of your travel requests was returned'
          : `${returned} of your travel requests were returned`,
        path: '/travel-clearance?status=REJECTED',
        count: returned,
      });
    }
  }

  if (Array.isArray(ctx.leaveClearances)) {
    const rows = ctx.leaveClearances;
    if (isAdmin || ctx.canReviewLeave) {
      const count = rows.filter((r) => r?.status === 'PENDING').length;
      push(items, {
        id: 'leave-pending',
        category: 'approval',
        severity: 'warning',
        title: 'Leave clearances pending',
        detail: count === 1 ? '1 request awaits review' : `${count} requests await review`,
        path: '/leave-clearance?status=PENDING',
        count,
      });
    }
    if (isAdmin) {
      const returned = countRejectedAll(rows);
      push(items, {
        id: 'leave-returned',
        category: 'returned',
        severity: 'critical',
        title: 'Leave clearances returned',
        detail: returned === 1
          ? '1 leave request was returned'
          : `${returned} leave requests were returned`,
        path: '/leave-clearance?status=REJECTED',
        count: returned,
      });
    } else if (ctx.canAccessLeave && userId != null) {
      const returned = countRejectedOwned(rows, userId);
      push(items, {
        id: 'leave-returned',
        category: 'returned',
        severity: 'critical',
        title: 'Leave clearance returned',
        detail: returned === 1
          ? '1 of your leave requests was returned'
          : `${returned} of your leave requests were returned`,
        path: '/leave-clearance?status=REJECTED',
        count: returned,
      });
    }
  }

  if (Array.isArray(ctx.weeklyReports)) {
    const rows = ctx.weeklyReports;
    // Pending review assigned to Ops Manager (and Admin overview).
    if (isAdmin || ctx.canReviewWeekly) {
      const count = rows.filter((r) => r?.submissionStatus === 'PENDING').length;
      push(items, {
        id: 'weekly-pending',
        category: 'approval',
        severity: 'warning',
        title: 'Weekly reports pending review',
        detail: count === 1 ? '1 report awaits review' : `${count} reports await review`,
        path: '/weekly-reports?status=PENDING',
        count,
      });
    }
    if (isAdmin) {
      const returned = countRejectedAll(rows, 'submissionStatus');
      push(items, {
        id: 'weekly-returned',
        category: 'returned',
        severity: 'critical',
        title: 'Weekly reports returned',
        detail: returned === 1
          ? '1 weekly report needs revision'
          : `${returned} weekly reports need revision`,
        path: '/weekly-reports?status=REJECTED',
        count: returned,
      });
    } else if (ctx.canAccessWeekly && userId != null) {
      const returned = countRejectedOwned(rows, userId, 'staffId', 'submissionStatus');
      push(items, {
        id: 'weekly-returned',
        category: 'returned',
        severity: 'critical',
        title: 'Weekly report returned',
        detail: returned === 1
          ? '1 of your weekly reports needs revision'
          : `${returned} of your weekly reports need revision`,
        path: '/weekly-reports?status=REJECTED',
        count: returned,
      });
    }
  }

  const returnedStaffModules = [
    {
      enabled: ctx.canAccessFieldVisits,
      rows: ctx.fieldVisits,
      id: 'field-returned',
      titleOwn: 'Field visit returned',
      titleAll: 'Field visits returned',
      path: '/field-visits',
      ownerField: 'geologistId',
      label: 'field visit',
    },
    {
      enabled: ctx.canAccessEnvironmentalInspections,
      rows: ctx.environmentalInspections,
      id: 'env-returned',
      titleOwn: 'Environmental inspection returned',
      titleAll: 'Environmental inspections returned',
      path: '/environmental-inspections',
      ownerField: 'staffId',
      label: 'inspection',
    },
    {
      enabled: ctx.canAccessMiningIncidents,
      rows: ctx.miningIncidents,
      id: 'mining-returned',
      titleOwn: 'Mining incident returned',
      titleAll: 'Mining incidents returned',
      path: '/mining-incidents',
      ownerField: 'staffId',
      label: 'incident report',
    },
    {
      enabled: ctx.canAccessRecoveryCases,
      rows: ctx.recoveryCases,
      id: 'recovery-returned',
      titleOwn: 'Recovery case returned',
      titleAll: 'Recovery cases returned',
      path: '/recovery-cases',
      ownerField: 'staffId',
      label: 'recovery case',
    },
  ];

  returnedStaffModules.forEach((mod) => {
    if (!mod.enabled || !Array.isArray(mod.rows)) return;
    if (isAdmin) {
      const count = countRejectedAll(mod.rows, 'submissionStatus');
      push(items, {
        id: mod.id,
        category: 'returned',
        severity: 'critical',
        title: mod.titleAll,
        detail: count === 1
          ? `1 ${mod.label} was returned for revision`
          : `${count} ${mod.label}s were returned for revision`,
        path: mod.path,
        count,
      });
      return;
    }
    if (userId == null) return;
    const count = countRejectedOwned(mod.rows, userId, mod.ownerField, 'submissionStatus');
    push(items, {
      id: mod.id,
      category: 'returned',
      severity: 'critical',
      title: mod.titleOwn,
      detail: count === 1
        ? `1 of your ${mod.label}s was returned for revision`
        : `${count} of your ${mod.label}s were returned for revision`,
      path: mod.path,
      count,
    });
  });

  // Payment verification is assigned to Finance (Admin also sees all).
  if ((isAdmin || ctx.canVerifyPayments) && Array.isArray(ctx.pendingPayments)) {
    const count = ctx.pendingPayments.length;
    push(items, {
      id: 'payments-pending',
      category: 'payment',
      severity: 'warning',
      title: 'Trader payments to verify',
      detail: count === 1
        ? '1 payment declaration awaits verification'
        : `${count} payment declarations await verification`,
      path: '/invoices',
      count,
    });
  }

  const severityRank = { critical: 0, warning: 1, info: 2 };
  return items.sort((a, b) => {
    const s = (severityRank[a.severity] ?? 9) - (severityRank[b.severity] ?? 9);
    if (s !== 0) return s;
    return b.count - a.count;
  });
}

export function countAppNotifications(notifications) {
  if (!Array.isArray(notifications)) return 0;
  return notifications.reduce((sum, n) => sum + (Number(n.count) || 0), 0);
}

export function notificationCategoryLabel(category) {
  switch (category) {
    case 'license':
      return 'Licenses';
    case 'approval':
      return 'Approvals';
    case 'returned':
      return 'Returned';
    case 'payment':
      return 'Payments';
    default:
      return 'Alerts';
  }
}
