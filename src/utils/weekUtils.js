export function getMondayIso(date = new Date()) {
  const d = new Date(date);
  d.setHours(12, 0, 0, 0);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d.toISOString().slice(0, 10);
}

export function getSundayIso(mondayIso) {
  const d = new Date(`${mondayIso}T12:00:00`);
  d.setDate(d.getDate() + 6);
  return d.toISOString().slice(0, 10);
}

export function formatWeekRange(weekStart, weekEnd) {
  if (!weekStart || !weekEnd) return '—';
  const start = new Date(`${weekStart}T12:00:00`);
  const end = new Date(`${weekEnd}T12:00:00`);
  const short = { day: 'numeric', month: 'short' };
  const withYear = { ...short, year: 'numeric' };
  const startOpts = start.getFullYear() !== end.getFullYear() ? withYear : short;
  const startStr = start.toLocaleDateString('en-GB', startOpts);
  const endStr = end.toLocaleDateString('en-GB', withYear);
  return `${startStr} – ${endStr}`;
}

export function buildRecentWeekOptions(count = 16) {
  const options = [];
  let monday = getMondayIso();
  for (let i = 0; i < count; i += 1) {
    const weekEnd = getSundayIso(monday);
    options.push({
      weekStart: monday,
      weekEnd,
      label: formatWeekRange(monday, weekEnd),
    });
    const d = new Date(`${monday}T12:00:00`);
    d.setDate(d.getDate() - 7);
    monday = d.toISOString().slice(0, 10);
  }
  return options;
}

export function isCurrentWeek(weekStart) {
  return weekStart === getMondayIso();
}
