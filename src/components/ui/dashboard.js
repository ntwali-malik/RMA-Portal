/**
 * Dashboard building blocks (cards, stat tiles, charts, compact tables) on top of the Tailwind kit.
 * Charts use one hue: every chart here shows a single series, so colour never has to identify anything.
 */
import { useEffect, useRef, useState } from 'react';
import { btn, cx, Icon, SkeletonRows } from './tw';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/* ---------- Layout ---------- */

export function Card({ title, description, count, action, children, className = '', flush = false }) {
  return (
    <section className={cx('flex min-w-0 flex-col overflow-hidden rounded-rma-lg border border-border bg-surface shadow-rma', className)}>
      <header className="flex flex-wrap items-start justify-between gap-3 px-5 pb-4 pt-5">
        <div className="min-w-0 flex-1 basis-52">
          <h3 className="m-0 flex flex-wrap items-center gap-2 text-base font-bold text-ink-heading">
            {title}
            {count != null ? (
              <span className="rounded-full bg-canvas px-2 py-0.5 text-xs font-semibold tabular-nums text-ink-muted">{count}</span>
            ) : null}
          </h3>
          {description ? <p className="m-0 mt-0.5 text-sm text-ink-muted">{description}</p> : null}
        </div>
        {action ? <div className="flex flex-wrap items-center gap-2">{action}</div> : null}
      </header>
      <div className={cx('min-w-0 flex-1', flush ? 'border-t border-border' : 'px-5 pb-5')}>{children}</div>
    </section>
  );
}

/** Small secondary button for card headers. */
export function CardLink({ children, onClick }) {
  return (
    <button type="button" className={btn('secondary', 'sm')} onClick={onClick}>
      {children}
      <Icon name="chevron" className="h-3.5 w-3.5" />
    </button>
  );
}

const tileTones = {
  primary: 'bg-primary-soft text-primary',
  warning: 'bg-warning-bg text-warning',
  danger: 'bg-danger-bg text-danger',
};

export function StatTile({ icon, label, value, hint, tone = 'primary', onClick, ariaLabel }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      {...(onClick ? { type: 'button', onClick, 'aria-label': ariaLabel } : {})}
      className={cx(
        'group flex min-w-0 items-start gap-3.5 rounded-rma-lg border bg-surface p-4 text-left font-sans shadow-rma sm:p-5',
        tone === 'warning' ? 'border-warning-border' : 'border-border',
        onClick && 'cursor-pointer transition hover:border-primary hover:shadow-rma-md focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/20'
      )}
    >
      <span className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-xl', tileTones[tone])}>
        <Icon name={icon} className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-ink-muted">{label}</span>
        <span className="mt-1 block break-words text-lg font-bold leading-snug min-[1240px]:text-base min-[1440px]:text-lg text-ink-heading">{value}</span>
        {hint ? <span className="mt-1 block text-xs text-ink-muted">{hint}</span> : null}
      </span>
      {onClick ? <Icon name="chevron" className="mt-0.5 h-4 w-4 shrink-0 text-ink-faint transition group-hover:text-primary" /> : null}
    </Tag>
  );
}

const gridCols = {
  2: 'sm:grid-cols-2',
  3: 'sm:grid-cols-2 min-[1000px]:grid-cols-3',
  4: 'sm:grid-cols-2 min-[1240px]:grid-cols-4',
};

/** Row of StatTiles. items: StatTile props plus `key`. */
export function StatRow({ items, loading = false, label }) {
  const count = loading ? 4 : items.length;
  const cols = count <= 2 ? 2 : count % 3 === 0 ? 3 : 4;
  return (
    <section className={cx('grid gap-4', gridCols[cols])} aria-label={label} aria-busy={loading}>
      {loading
        ? [0, 1, 2, 3].map((i) => (
          <div key={i} className="flex animate-pulse items-start gap-3.5 rounded-rma-lg border border-border bg-surface p-5" aria-hidden="true">
            <span className="h-10 w-10 rounded-xl bg-canvas" />
            <span className="flex-1 space-y-2.5">
              <span className="block h-3 w-2/3 rounded bg-canvas" />
              <span className="block h-5 w-1/2 rounded bg-canvas" />
              <span className="block h-2.5 w-3/4 rounded bg-canvas" />
            </span>
          </div>
        ))
        : items.map(({ key, ...tile }) => <StatTile key={key} {...tile} />)}
    </section>
  );
}

/** Navigation pills; long lists collapse behind a "Show all" button. */
export function LinkPills({ items, limit = 6 }) {
  const [showAll, setShowAll] = useState(false);
  if (!items.length) return null;
  const collapsible = items.length > limit + 1;
  const visible = collapsible && !showAll ? items.slice(0, limit) : items;
  const pill =
    'inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border px-3.5 font-sans text-sm font-medium transition ' +
    'focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/20';
  return (
    <nav className="flex flex-wrap gap-2" aria-label="Quick navigation">
      {visible.map((item) => (
        <button
          key={item.label}
          type="button"
          onClick={item.onClick}
          className={cx(pill, 'border-border bg-surface text-ink-heading hover:border-primary hover:bg-primary-soft hover:text-primary-hover')}
        >
          <Icon name={item.icon} className="h-4 w-4 text-primary" />
          {item.label}
        </button>
      ))}
      {collapsible ? (
        <button
          type="button"
          aria-expanded={showAll}
          onClick={() => setShowAll((v) => !v)}
          className={cx(pill, 'border-transparent bg-transparent text-primary hover:bg-primary-soft')}
        >
          {showAll ? 'Show fewer' : `Show all (${items.length})`}
        </button>
      ) : null}
    </nav>
  );
}

/** Label / value figures shown above a chart. */
export function MetricStrip({ items }) {
  return (
    <dl className="m-0 mb-4 grid grid-cols-2 sm:grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-x-4 gap-y-3 rounded-rma bg-canvas px-4 py-3">
      {items.map((item) => (
        <div key={item.label} className="min-w-0">
          <dt className="text-xs text-ink-muted">{item.label}</dt>
          <dd className="m-0 mt-0.5 break-words text-sm font-bold text-ink-heading">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** "Top months" style footer. items: { label, value, onClick? } */
export function ChipRow({ label, items, extra }) {
  const chip = 'inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 font-sans text-xs text-ink-muted';
  return (
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <span className="text-xs font-semibold text-ink-muted">{label}</span>
      {items.map((item) => {
        const content = (
          <>
            <span className="truncate font-semibold text-ink-heading">{item.label}</span>
            <span className="whitespace-nowrap">{item.value}</span>
          </>
        );
        return item.onClick ? (
          <button
            key={item.key ?? item.label}
            type="button"
            onClick={item.onClick}
            className={cx(chip, 'cursor-pointer transition hover:border-primary hover:bg-primary-soft focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/20')}
          >
            {content}
          </button>
        ) : (
          <span key={item.key ?? item.label} className={chip}>{content}</span>
        );
      })}
      {extra ? <span className="text-xs text-ink-muted">{extra}</span> : null}
    </div>
  );
}

/* ---------- Charts ---------- */

function ChartEmpty({ children }) {
  return (
    <div className="flex min-h-[180px] flex-col items-center justify-center rounded-rma border border-dashed border-border px-6 py-8 text-center">
      <Icon name="chart" className="h-6 w-6 text-ink-faint" />
      <p className="m-0 mt-2 max-w-sm text-sm text-ink-muted">{children}</p>
    </div>
  );
}

function ChartSkeleton() {
  return <div className="h-[240px] animate-pulse rounded-rma bg-canvas" aria-label="Loading chart" />;
}

/** Ranked horizontal bars. rows: { name, count }[] */
export function RankedBars({ rows, format = (n) => n.toLocaleString(), label, emptyMessage, loading = false }) {
  if (loading) return <ChartSkeleton />;
  if (!rows.length) return <ChartEmpty>{emptyMessage}</ChartEmpty>;
  const max = Math.max(...rows.map((r) => r.count), 1);
  return (
    <ol className="m-0 list-none space-y-3.5 p-0" aria-label={label}>
      {rows.map((row) => (
        <li key={row.name}>
          <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate text-ink" title={row.name}>{row.name}</span>
            <span className="shrink-0 font-semibold tabular-nums text-ink-heading">{row.display ?? format(row.count)}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-sm bg-canvas">
            <div className="h-full rounded-r bg-primary" style={{ width: `${(row.count / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ol>
  );
}

function axisScale(maxValue, integer) {
  const raw = Math.max(maxValue, integer ? 1 : 0.01) / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  let step = [1, 2, 2.5, 5, 10].map((n) => n * mag).find((n) => n >= raw * 0.9999);
  if (integer) step = Math.max(1, Math.ceil(step));
  const count = Math.max(1, Math.ceil(maxValue / step - 1e-9));
  return { max: step * count, ticks: Array.from({ length: count + 1 }, (_, i) => i * step) };
}

const compactNumber = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(560);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => {
      const next = Math.round(entry.contentRect.width);
      if (next > 0) setWidth(next);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

/**
 * Twelve-month chart with a tooltip on hover and keyboard focus.
 * Months that have not happened yet are left blank rather than drawn as zero.
 * @param {{ type?: 'line'|'bar', totals: number[], year: number, format?: (n: number) => string,
 *   integer?: boolean, highlight?: number, label: string, height?: number, emptyMessage?: string, loading?: boolean }} props
 */
export function MonthlyChart(props) {
  if (props.loading) return <ChartSkeleton />;
  if (!props.totals.some((v) => v > 0)) {
    return <ChartEmpty>{props.emptyMessage || `Nothing recorded for ${props.year} yet.`}</ChartEmpty>;
  }
  return <MonthlyPlot {...props} />;
}

function MonthlyPlot({ type = 'line', totals, year, format = (n) => n.toLocaleString(), integer = false, highlight, label, height = 240 }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);

  const top = 14;
  const bottom = 28;
  const right = 12;
  const { max, ticks } = axisScale(Math.max(...totals), integer);
  const left = Math.max(...ticks.map((t) => compactNumber.format(t).length)) * 6.6 + 14;
  const slot = (width - left - right) / 12;
  const plotHeight = height - top - bottom;
  const baseline = top + plotHeight;

  const now = new Date();
  const lastWithData = totals.reduce((last, v, i) => (v > 0 ? i : last), 0);
  const lastMonth = year === now.getFullYear() ? Math.max(now.getMonth(), lastWithData) : 11;
  const points = totals.slice(0, lastMonth + 1).map((value, i) => ({
    i,
    value,
    x: left + slot * (i + 0.5),
    y: baseline - (value / max) * plotHeight,
  }));
  const active = hover != null ? points[hover] : null;

  const linePath = points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L${points[points.length - 1].x.toFixed(1)} ${baseline} L${points[0].x.toFixed(1)} ${baseline} Z`;
  const barWidth = Math.max(6, Math.min(28, slot * 0.62));

  const barPath = (p) => {
    const h = baseline - p.y;
    const r = Math.min(4, h, barWidth / 2);
    const x = p.x - barWidth / 2;
    return `M${x} ${baseline} V${p.y + r} Q${x} ${p.y} ${x + r} ${p.y} H${x + barWidth - r} Q${x + barWidth} ${p.y} ${x + barWidth} ${p.y + r} V${baseline} Z`;
  };

  return (
    <div ref={ref} className="relative w-full" onMouseLeave={() => setHover(null)}>
      <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} role="group" aria-label={label} className="block text-primary">
        {ticks.map((t) => {
          const y = baseline - (t / max) * plotHeight;
          return (
            <g key={t} className="text-border">
              <line x1={left} x2={width - right} y1={y} y2={y} stroke="currentColor" strokeWidth="1" />
              <text x={left - 8} y={y + 4} textAnchor="end" fontSize="11" className="fill-ink-muted">{compactNumber.format(t)}</text>
            </g>
          );
        })}

        {type === 'line' ? (
          <>
            {active ? (
              <line x1={active.x} x2={active.x} y1={top} y2={baseline} strokeWidth="1" stroke="currentColor" className="text-border-strong" />
            ) : null}
            <path d={areaPath} fill="currentColor" fillOpacity="0.1" />
            <path d={linePath} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            {points.filter((p) => p.i === hover || p.i === highlight).map((p) => (
              <circle key={p.i} cx={p.x} cy={p.y} r={p.i === hover ? 5.5 : 4} fill="currentColor" strokeWidth="2" className="stroke-surface" />
            ))}
          </>
        ) : (
          points.filter((p) => p.value > 0).map((p) => (
            <path key={p.i} d={barPath(p)} fill="currentColor" fillOpacity={hover != null && hover !== p.i ? 0.55 : 1} />
          ))
        )}

        {MONTHS.map((m, i) => (
          <text
            key={m}
            x={left + slot * (i + 0.5)}
            y={height - 8}
            textAnchor="middle"
            fontSize="11"
            fontWeight={i === highlight || i === hover ? 700 : 400}
            className={i === highlight || i === hover ? 'fill-ink-heading' : 'fill-ink-muted'}
          >
            {slot < 28 ? m[0] : m}
          </text>
        ))}

        {points.map((p) => (
          <rect
            key={p.i}
            x={left + slot * p.i}
            y={top}
            width={Math.max(slot, 1)}
            height={plotHeight + bottom}
            fill="transparent"
            tabIndex={0}
            role="img"
            aria-label={`${MONTHS[p.i]} ${year}: ${format(p.value)}`}
            className="focus:outline-none"
            onMouseEnter={() => setHover(p.i)}
            onClick={() => setHover(p.i)}
            onFocus={() => setHover(p.i)}
            onBlur={() => setHover(null)}
          />
        ))}
      </svg>

      {active ? (
        <div
          className="pointer-events-none absolute z-10 whitespace-nowrap rounded-lg border border-border bg-surface px-3 py-2 shadow-rma-md"
          style={{
            left: active.x,
            top: active.y < 72 ? active.y + 14 : active.y - 12,
            transform: `translate(${active.i < 2 ? '-10%' : active.i > 9 ? '-90%' : '-50%'}, ${active.y < 72 ? '0' : '-100%'})`,
          }}
        >
          <span className="block text-sm font-bold text-ink-heading">{format(active.value)}</span>
          <span className="block text-xs text-ink-muted">{MONTHS[active.i]} {year}</span>
        </div>
      ) : null}
    </div>
  );
}

/* ---------- Table ---------- */

/**
 * Compact table that becomes stacked cards when there is no room for columns (no sideways scrolling).
 * columns: { label, cell(row), width?, align?: 'right' }[]. The first column titles each card.
 * wide: the table has many columns, so it needs a wider screen before showing them.
 */
export function DataTable({ columns, rows, emptyText, loading = false, wide = false, maxHeight = false }) {
  if (loading) return <SkeletonRows rows={3} />;
  if (!rows.length) return <p className="m-0 px-5 py-10 text-center text-sm text-ink-muted">{emptyText}</p>;
  const [lead, ...rest] = columns;
  return (
    <div className={maxHeight ? 'max-h-[560px] overflow-y-auto' : undefined}>
      <table className={cx('w-full table-fixed border-collapse text-sm', wide ? 'hidden min-[1240px]:table' : 'hidden md:table')}>
        <colgroup>
          {columns.map((c) => <col key={c.label} style={c.width ? { width: c.width } : undefined} />)}
        </colgroup>
        <thead>
          <tr>
            {columns.map((c) => (
              <th
                key={c.label}
                scope="col"
                className={cx(
                  'sticky top-0 bg-canvas px-3 py-2.5 text-xs font-semibold text-ink-muted first:pl-5 last:pr-5',
                  c.align === 'right' ? 'text-right' : 'text-left'
                )}
              >
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id ?? row.name} className="border-0 border-t border-solid border-border transition hover:bg-canvas">
              {columns.map((c) => (
                <td
                  key={c.label}
                  className={cx(
                    'break-words px-3 py-3 align-top text-ink first:pl-5 last:pr-5',
                    c.align === 'right' && 'text-right tabular-nums'
                  )}
                >
                  {c.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      <ul className={cx('m-0 list-none divide-y divide-border p-0', wide ? 'min-[1240px]:hidden' : 'md:hidden')}>
        {rows.map((row) => (
          <li key={row.id ?? row.name} className="px-5 py-4">
            <div className="text-sm text-ink">{lead.cell(row)}</div>
            <dl className="m-0 mt-2.5 grid gap-x-6 gap-y-2 sm:grid-cols-2">
              {rest.map((c) => (
                <div key={c.label} className="flex min-w-0 items-start justify-between gap-4 text-sm sm:block">
                  <dt className="shrink-0 text-xs text-ink-muted">{c.label}</dt>
                  <dd className="m-0 min-w-0 break-words text-right text-ink sm:text-left">{c.cell(row)}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Two-line table cell: main text with an optional muted line below. */
export function Cell({ main, sub }) {
  return (
    <>
      <span className="block font-semibold text-ink-heading">{main}</span>
      {sub ? <span className="mt-0.5 block text-xs text-ink-muted">{sub}</span> : null}
    </>
  );
}
