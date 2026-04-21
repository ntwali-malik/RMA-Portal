import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { clearStoredToken, isPendingOtp } from '../auth/authStorage';
import { canManageMembers, getCurrentRole } from '../auth/authSession';
import { ApiError, getCurrentUser } from '../services/userService';
import { getAuthErrorMessage } from '../auth/authErrors';
import MembersPage from './MembersPage';
import MineralsPage from './MineralsPage';
import VouchersPage from './VouchersPage';
import './dashboard.css';

const ADMIN_ONLY_PATHS = new Set(['/members', '/minerals']);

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
    label: 'MAIN',
    items: [
      { label: 'Dashboard', path: '/dashboard', d: 'M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z M9 22V12h6v10' },
      { label: 'Members', path: '/members', d: 'M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2 M9 11a4 4 0 100-8 4 4 0 000 8 M23 21v-2a4 4 0 00-3-3.87 M16 3.13a4 4 0 010 7.75' },
      { label: 'Minerals', path: '/minerals', d: 'M12 2l8 4.5v9L12 22l-8-4.5v-9L12 2z M12 8v8 M8 10l8 4' },
      { label: 'Vouchers', path: '/vouchers', d: 'M9 12h6m-6 4h6M9 8h6m-9 8h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2z' },
      { label: 'Licenses',    d: 'M9 12l2 2 4-4 M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z' },
      { label: 'Inspections', d: 'M15 12a3 3 0 11-6 0 3 3 0 016 0z M2.458 12C3.732 7.943 7.523 5 12 5s8.268 2.943 9.542 7c-1.274 4.057-5.064 7-9.542 7s-8.268-2.943-9.542-7z' },
    ],
  },
  {
    label: 'FINANCE',
    items: [
      { label: 'Payments',    d: 'M3 10h18 M7 15h1m4 0h1 M3 6h18a1 1 0 011 1v10a1 1 0 01-1 1H3a1 1 0 01-1-1V7a1 1 0 011-1z' },
      { label: 'Reports',     d: 'M9 17v-2m3 2v-4m3 4v-6 M3 3h18v18H3z' },
    ],
  },
  {
    label: 'SYSTEM',
    items: [
      { label: 'Settings',    d: 'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z M15 12a3 3 0 11-6 0 3 3 0 016 0z' },
      { label: 'Help',        d: 'M18.364 5.636a9 9 0 010 12.728M15.536 8.464a5 5 0 010 7.072M12 12h.01M12 17h.01' },
    ],
  },
];

/* ── stat data ── */
const STATS = [
  {
    label: 'Active Members',
    value: '4,215',
    delta: '+12%',
    up: true,
    color: '#1f3f8d',
    bg: '#eef2fb',
    icon: 'M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2 M9 11a4 4 0 100-8 4 4 0 000 8',
    sub: '210 joined this month',
  },
  {
    label: 'Licenses Issued',
    value: '1,842',
    delta: '+7%',
    up: true,
    color: '#2f8a3d',
    bg: '#edf7ef',
    icon: 'M9 12l2 2 4-4 M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138',
    sub: '128 renewed this month',
  },
  {
    label: 'Pending Reviews',
    value: '136',
    delta: '-3%',
    up: false,
    color: '#c05621',
    bg: '#fef4ec',
    icon: 'M12 9v4 M12 17h.01 M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z',
    sub: '24 urgent this week',
  },
  {
    label: 'Total Revenue',
    value: '$2.8M',
    delta: '+18%',
    up: true,
    color: '#0369a1',
    bg: '#e8f4fd',
    icon: 'M12 2a10 10 0 100 20A10 10 0 0012 2z M12 6v6l4 2',
    sub: 'Target $3.2M for 2025',
  },
];

/* ── activity feed ── */
const ACTIVITIES = [
  { action: 'New member registered',      who: 'Kigali Minerals Ltd',   time: '2 min ago',  dot: '#2f8a3d' },
  { action: 'License renewal submitted',  who: 'Eastern Gold Co.',      time: '14 min ago', dot: '#1f3f8d' },
  { action: 'Compliance report approved', who: 'Northern Resources',    time: '1 hr ago',   dot: '#2f8a3d' },
  { action: 'Inspection scheduled',       who: 'Western Ore Ltd.',      time: '3 hr ago',   dot: '#c05621' },
  { action: 'Payment received',           who: 'Rwanda Gold Ltd.',      time: '5 hr ago',   dot: '#0369a1' },
  { action: 'New license application',    who: 'South Mines Co.',       time: '8 hr ago',   dot: '#1f3f8d' },
];

/* ── table data ── */
const TABLE = [
  { company: 'Kigali Minerals Ltd', type: 'Coltan',      status: 'ACTIVE',   expires: 'Jan 2027', revenue: '$82,258' },
  { company: 'Rwanda Gold Ltd.',    type: 'Gold Ore',    status: 'ACTIVE',   expires: 'Mar 2027', revenue: '$63,100' },
  { company: 'Eastern Minerals',   type: 'Cassiterite', status: 'EXPIRING', expires: 'Jul 2026', revenue: '$34,900' },
  { company: 'Northern Resources', type: 'Wolframite',  status: 'ACTIVE',   expires: 'Dec 2026', revenue: '$51,420' },
  { company: 'Southern Gold Co.',  type: 'Gold Ore',    status: 'REVIEW',   expires: 'Aug 2026', revenue: '$29,780' },
];

/* ── bar + line chart ── */
const BAR_DATA  = [42, 58, 47, 72, 60, 85, 78, 95, 74, 90, 98, 115];
const MONTHS    = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

function RevenueChart() {
  const W = 580, H = 160, padX = 10, padY = 16, barW = 28;
  const max = Math.max(...BAR_DATA);
  const gap = (W - 2 * padX - BAR_DATA.length * barW) / (BAR_DATA.length - 1);
  const bx  = BAR_DATA.map((_, i) => padX + i * (barW + gap));
  const bh  = BAR_DATA.map((v) => ((v / max) * (H - padY * 2)));
  const lineXs = bx.map((x) => x + barW / 2);
  const lineYs = bh.map((h) => H - padY - h);
  const linePath = lineXs.map((x, i) => `${i === 0 ? 'M' : 'L'}${x},${lineYs[i]}`).join(' ');

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="rev-chart-svg" role="img" aria-label="Revenue bar chart">
      <defs>
        <linearGradient id="barGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%"   stopColor="#1f3f8d" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#1f3f8d" stopOpacity="0.25" />
        </linearGradient>
        <linearGradient id="barActive" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%"   stopColor="#2f8a3d" />
          <stop offset="100%" stopColor="#1f3f8d" />
        </linearGradient>
      </defs>
      {/* grid lines */}
      {[0.25, 0.5, 0.75, 1].map((f) => {
        const y = H - padY - f * (H - padY * 2);
        return <line key={f} x1={0} y1={y} x2={W} y2={y} stroke="#e8edf5" strokeWidth="1" />;
      })}
      {/* bars */}
      {bx.map((x, i) => (
        <rect
          key={MONTHS[i]}
          x={x} y={H - padY - bh[i]}
          width={barW} height={bh[i]}
          rx={5}
          fill={i === BAR_DATA.length - 1 ? 'url(#barActive)' : 'url(#barGrad)'}
          opacity={i === BAR_DATA.length - 1 ? 1 : 0.7}
        />
      ))}
      {/* trend line */}
      <path d={linePath} fill="none" stroke="#2f8a3d" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      {lineXs.map((x, i) => (
        <circle key={MONTHS[i] + 'dot'} cx={x} cy={lineYs[i]} r="3" fill="#2f8a3d" />
      ))}
      {/* labels */}
      {bx.map((x, i) => (
        <text key={MONTHS[i] + 'lbl'} x={x + barW / 2} y={H - 2}
          textAnchor="middle" fontSize="8.5" fill="#94a3b8" fontFamily="Segoe UI, sans-serif">
          {MONTHS[i]}
        </text>
      ))}
    </svg>
  );
}

/* ── donut progress ── */
function Donut({ pct, color, size = 64 }) {
  const r = 26, cx = 32, cy = 32, circ = 2 * Math.PI * r;
  const dash = (pct / 100) * circ;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64">
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="#e8edf5" strokeWidth="7" />
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={color} strokeWidth="7"
        strokeDasharray={`${dash} ${circ}`} strokeDashoffset={circ * 0.25}
        strokeLinecap="round" />
      <text x={cx} y={cy + 4} textAnchor="middle" fontSize="11" fontWeight="700"
        fill={color} fontFamily="Segoe UI, sans-serif">{pct}%</text>
    </svg>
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
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const userRole = getCurrentRole();
  const canAccessMembers = canManageMembers();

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
  const isMembersRoute = location.pathname === '/members';
  const isMineralsRoute = location.pathname === '/minerals';
  const isVouchersRoute = location.pathname === '/vouchers';
  const isAdminCatalogRoute = isMembersRoute || isMineralsRoute;

  const mayManageAdminCatalog = canManageMembers();

  const navGroups = useMemo(() => {
    return NAV_GROUPS.map((group) => {
      if (group.label !== 'MAIN') {
        return group;
      }
      return {
        ...group,
        items: group.items.filter((item) => {
          if (!item.path) return true;
          if (ADMIN_ONLY_PATHS.has(item.path)) return mayManageAdminCatalog;
          if (item.path === '/vouchers') return mayManageAdminCatalog;
          return true;
        }),
      };
    });
  }, [mayManageAdminCatalog]);

  const pageHeading = useMemo(() => {
    if (isMembersRoute) {
      return {
        title: 'Members Management',
        subtitle: 'Create, update and manage all registered members.',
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
    return {
      title: 'Operations Dashboard',
      subtitle: 'Real-time overview of members, licenses & revenue',
    };
  }, [isMembersRoute, isMineralsRoute, isVouchersRoute]);

  useEffect(() => {
    if (isPendingOtp()) { navigate('/verify-otp', { replace: true }); return; }
    let cancelled = false;
    (async () => {
      try {
        const me = await getCurrentUser();
        if (!cancelled) setUser(me.user);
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
    if (isAdminCatalogRoute && !canAccessMembers) {
      navigate('/dashboard', { replace: true });
    }
  }, [isAdminCatalogRoute, canAccessMembers, navigate]);

  useEffect(() => {
    if (isVouchersRoute && !canAccessMembers) {
      navigate('/dashboard', { replace: true });
    }
  }, [isVouchersRoute, canAccessMembers, navigate]);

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
          <img src="/rma.png" alt="RMA logo" className="side-logo" />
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
          {navGroups.map((grp) => (
            <div key={grp.label} className="nav-group">
              <span className="nav-group-label">{grp.label}</span>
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
                  {item.label === 'Inspections' && <span className="nav-badge warn">5</span>}
                </button>
              ))}
            </div>
          ))}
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
        <header className="rma-topbar">
          <div className="topbar-left">
            <button type="button" className="hamburger" onClick={() => setSideOpen(true)} aria-label="Open menu">
              <Ic d="M4 6h16M4 12h16M4 18h16" size={20} />
            </button>
            <div>
              <h1>{pageHeading.title}</h1>
              <p>{pageHeading.subtitle}</p>
            </div>
          </div>
          <div className="topbar-right">
            <span className="live-pill">{userRole || 'GUEST'}</span>
            <label className="search-wrap">
              <Ic d="M21 21l-4.35-4.35M17 11A6 6 0 1111 5a6 6 0 016 6z" size={14} />
              <input type="search" placeholder="Search…" aria-label="Search dashboard" />
            </label>
            <button type="button" className="icon-btn notif" aria-label="Notifications">
              <Ic d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6 6 0 00-9.33-4.997M13 21a2 2 0 01-4 0" size={16} />
              <span className="notif-dot" />
            </button>
            <div className="topbar-avatar">{initials}</div>
          </div>
        </header>

        {error && <p className="rma-err" role="alert">{error}</p>}

        {isMembersRoute && canAccessMembers ? (
          <MembersPage embedded />
        ) : isMineralsRoute && canAccessMembers ? (
          <MineralsPage embedded />
        ) : isVouchersRoute && canAccessMembers ? (
          <VouchersPage embedded />
        ) : (
          <>
            {/* ── WELCOME BANNER ── */}
            <section className="welcome-banner">
              <div className="welcome-text">
                <h2>Good morning, {accountLabel.split(' ')[0]} 👋</h2>
                <p>Here's what's happening across the Rwanda Mining Association today.</p>
              </div>
              <div className="welcome-stats">
                <div><strong>5</strong><span>New applications</span></div>
                <div><strong>3</strong><span>Renewals due</span></div>
                <div><strong>2</strong><span>Inspections today</span></div>
              </div>
            </section>

            {canAccessMembers ? (
              <section className="table-card admin-catalog-card">
                <div className="card-head">
                  <div>
                    <h3>Catalog administration</h3>
                    <span>Members, minerals, and field vouchers</span>
                  </div>
                </div>
                <div className="admin-catalog-actions">
                  <button type="button" className="btn-outline" onClick={() => navigate('/members')}>
                    Members
                  </button>
                  <button type="button" className="btn-outline" onClick={() => navigate('/minerals')}>
                    Minerals
                  </button>
                  <button type="button" className="btn-outline" onClick={() => navigate('/vouchers')}>
                    Vouchers
                  </button>
                </div>
              </section>
            ) : null}

            {/* ── KPI CARDS ── */}
            <section className="kpi-grid">
              {STATS.map((s) => (
                <article key={s.label} className="kpi-card">
                  <div className="kpi-icon" style={{ background: s.bg, color: s.color }}>
                    <Ic d={s.icon} size={20} />
                  </div>
                  <div className="kpi-body">
                    <span className="kpi-label">{s.label}</span>
                    <strong className="kpi-value">{s.value}</strong>
                    <p className="kpi-sub">{s.sub}</p>
                  </div>
                  <div className={`kpi-delta ${s.up ? 'up' : 'down'}`}>
                    <Ic d={s.up ? 'M5 15l7-7 7 7' : 'M19 9l-7 7-7-7'} size={10} />
                    {s.delta}
                  </div>
                </article>
              ))}
            </section>

            {/* ── MIDDLE ROW ── */}
            <section className="mid-row">

          {/* revenue chart */}
          <article className="chart-card">
            <div className="card-head">
              <div>
                <h3>Revenue Performance</h3>
                <span>Jan – Dec 2025  ·  USD</span>
              </div>
              <div className="tab-group">
                <button type="button">Monthly</button>
                <button type="button" className="tab-active">Yearly</button>
              </div>
            </div>
            <div className="chart-metrics">
              <div className="cm-item">
                <p>Total</p><strong>$2.8M</strong>
              </div>
              <div className="cm-divider" />
              <div className="cm-item">
                <p>Growth</p><strong style={{ color: '#2f8a3d' }}>+18%</strong>
              </div>
              <div className="cm-divider" />
              <div className="cm-item">
                <p>Target</p><strong>$3.2M</strong>
              </div>
              <div className="cm-divider" />
              <div className="cm-item">
                <p>Collected</p>
                <strong style={{ color: '#1f3f8d' }}>87%</strong>
              </div>
            </div>
            <RevenueChart />
            <div className="chart-legend">
              <span className="leg-bar" />Actual revenue
              <span className="leg-line" />Growth trend
            </div>
          </article>

          {/* compliance donut + activity */}
          <div className="right-col">

            {/* compliance */}
            <article className="compliance-card">
              <div className="card-head">
                <h3>Compliance Rate</h3>
              </div>
              <div className="compliance-grid">
                {[
                  { label: 'Licenses', pct: 92, color: '#1f3f8d' },
                  { label: 'Reports',  pct: 78, color: '#2f8a3d' },
                  { label: 'Payments', pct: 85, color: '#0369a1' },
                ].map((c) => (
                  <div key={c.label} className="comp-item">
                    <Donut pct={c.pct} color={c.color} />
                    <span>{c.label}</span>
                  </div>
                ))}
              </div>
            </article>

            {/* activity feed */}
            <article className="activity-card">
              <div className="card-head">
                <h3>Recent Activity</h3>
                <span className="live-pill">● LIVE</span>
              </div>
              <ul className="act-list">
                {ACTIVITIES.map((a) => (
                  <li key={a.action + a.who}>
                    <span className="act-dot" style={{ background: a.dot }} />
                    <div>
                      <strong>{a.action}</strong>
                      <span>{a.who} · {a.time}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </article>
          </div>
            </section>

            {/* ── MEMBERS TABLE ── */}
            <section className="table-card">
          <div className="card-head">
            <div>
              <h3>Licensed Members</h3>
              <span>Showing 5 of 1,284 records</span>
            </div>
            <div className="table-actions">
              <button type="button" className="btn-outline">
                <Ic d="M3 4h13M3 8h9m-9 4h9m5-4v12m0 0l-4-4m4 4l4-4" size={13} />
                Filter
              </button>
              <button type="button" className="btn-primary">
                <Ic d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" size={13} />
                Export
              </button>
            </div>
          </div>

          <div className="tbl-wrap">
            <table>
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Mineral</th>
                  <th>Status</th>
                  <th>Expiry</th>
                  <th>Revenue</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {TABLE.map((row) => (
                  <tr key={row.company}>
                    <td>
                      <div className="company-cell">
                        <div className="co-avatar">{row.company[0]}</div>
                        <span>{row.company}</span>
                      </div>
                    </td>
                    <td>{row.type}</td>
                    <td>
                      <span className={`badge b-${row.status.toLowerCase()}`}>{row.status}</span>
                    </td>
                    <td className="td-muted">{row.expires}</td>
                    <td className="td-revenue">{row.revenue}</td>
                    <td>
                      <button type="button" className="tbl-btn">View</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="tbl-footer">
            <span>1 – 5 of 1,284</span>
            <div className="pagination">
              <button type="button"><Ic d="M15 18l-6-6 6-6" size={13} /></button>
              <button type="button" className="pg-active">1</button>
              <button type="button">2</button>
              <button type="button">3</button>
              <button type="button"><Ic d="M9 18l6-6-6-6" size={13} /></button>
            </div>
          </div>
            </section>
          </>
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
