// Calendar periods. The week, month, quarter or year a day belongs to ("Group dates by" on a chart or
// a breakdown), and the ones that move with the calendar ("Rows to use" can keep "this month" or
// "the last 30 days").
//
// Days are YYYY-MM-DD text everywhere in the widget, a Date & time in its own zone (grist/dates.js).
// So nothing here may touch local time: every step is whole days counted in UTC. Only `todayHere`
// asks the reader's clock which day it is.

import { tr, uiLanguage } from '../i18n.js';

export const PERIOD_UNITS = ['week', 'month', 'quarter', 'year'];

const DAY = 864e5;
const pad = (n, size = 2) => String(n).padStart(size, '0');
// setUTCFullYear, because Date.UTC reads the year 26 of a mistyped date as 1926.
const msAt = (y, m, d) => new Date(0).setUTCFullYear(y, m, d);
const msOf = (day) => msAt(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));
const dayAt = (ms) => { const d = new Date(ms); return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
/** Days from a Monday: 0 to 6. */
const sinceMonday = (ms) => (new Date(ms).getUTCDay() + 6) % 7;

/** The day a cell holds, or null for anything that is not one: an empty cell, "TBC", 2026-02-31. */
export function dayOf(value) {
  const day = /^\d{4}-\d\d-\d\d(?=$|[T ])/.exec(String(value ?? ''))?.[0];
  return day && dayAt(msOf(day)) === day ? day : null;
}
export const addDays = (day, n) => dayAt(msOf(day) + n * DAY);

// ---- the period of a day --------------------------------------------------------------------------

/**
 * The period as text that also sorts by time: 2026, 2026-Q4, 2026-12 or 2026-W52. A week runs from
 * Monday to Sunday and belongs to the year most of its days are in, as on a European calendar
 * (ISO 8601): 1 January 2027 is still in week 53 of 2026.
 */
export function periodKey(day, unit) {
  const year = day.slice(0, 4);
  if (unit === 'year') return year;
  if (unit === 'quarter') return `${year}-Q${Math.ceil(Number(day.slice(5, 7)) / 3)}`;
  if (unit === 'month') return day.slice(0, 7);
  const at = msOf(day), thursday = at + (3 - sinceMonday(at)) * DAY, of = new Date(thursday).getUTCFullYear();
  return `${pad(of, 4)}-W${pad(1 + Math.floor((thursday - msAt(of, 0, 1)) / (7 * DAY)))}`;
}

const PERIOD = /^(\d{4})(?:-([WQ])?(\d{1,2}))?$/;
/** The first and the last day of a period. */
export function periodDays(key) {
  const [, year, kind, n] = PERIOD.exec(key) || [];
  if (!year) return null;
  const y = Number(year), i = Number(n);
  if (!n) return [`${year}-01-01`, `${year}-12-31`];
  if (kind === 'W') {   // the first week is the one 4 January is in
    const fourth = msAt(y, 0, 4), monday = fourth - sinceMonday(fourth) * DAY + (i - 1) * 7 * DAY;
    return [dayAt(monday), dayAt(monday + 6 * DAY)];
  }
  const last = kind === 'Q' ? i * 3 : i;
  return [dayAt(msAt(y, kind === 'Q' ? last - 3 : last - 1, 1)), dayAt(msAt(y, last, 0))];
}
const step = (key, unit, by) => { const [first, last] = periodDays(key); return periodKey(by > 0 ? addDays(last, 1) : addDays(first, -1), unit); };

/** Every period from the first to the last one, or null when a mistyped year would make it hundreds. */
export function periodsBetween(first, last, unit, most = 600) {
  const out = [first];
  while (out[out.length - 1] < last) {
    if (out.length >= most) return null;
    out.push(step(out[out.length - 1], unit, 1));
  }
  return out;
}

/** Names a cell's period, '—' for one without a date. Rows repeat their days, so each is worked out once. */
export function periodKeyer(unit) {
  const known = new Map();
  return (value) => {
    if (!known.has(value)) { const day = dayOf(value); known.set(value, day ? periodKey(day, unit) : '—'); }
    return known.get(value);
  };
}

/** Can this column be grouped by month? A date column can, and so can one whose values all read as days. */
export function holdsDays(col, rows) {
  if (!col) return false;
  if (/^Date/i.test(String(col.type || ''))) return true;
  if (!/^(Text|Any|Choice)$/i.test(String(col.type || ''))) return false;
  const some = (rows || []).map((r) => r[col.id]).filter((v) => v != null && v !== '').slice(0, 200);
  return some.length > 0 && some.every(dayOf);
}

/**
 * The period a new chart starts with, so a year of invoices opens as twelve months and not as 365
 * bars. `most` is for a column that makes the legend, where a dozen groups are already many.
 */
export function fittingPeriod(rows, column, most = 0) {
  const days = [...new Set((rows || []).map((r) => dayOf(r[column])).filter(Boolean))].sort();
  if (most) return days.length <= most ? null : ['month', 'quarter'].find((unit) => new Set(days.map((d) => periodKey(d, unit))).size <= most) || 'year';
  if (days.length <= 31) return null;
  const span = (msOf(days[days.length - 1]) - msOf(days[0])) / DAY;
  return span <= 190 ? 'week' : span <= 366 * 5 ? 'month' : 'year';
}

// ---- in words -----------------------------------------------------------------------------------------

const MONTHS = [tr('Jan'), tr('Feb'), tr('Mar'), tr('Apr'), tr('May'), tr('Jun'), tr('Jul'), tr('Aug'), tr('Sep'), tr('Oct'), tr('Nov'), tr('Dec')];
// Dates in the reader's language, not in the document's: they stand between the widget's own words.
const written = (opts) => new Intl.DateTimeFormat(uiLanguage() === 'en' ? 'en-GB' : uiLanguage(), { timeZone: 'UTC', ...opts });

/** "21–27 Dec 2026". Either end may be open. */
export function daysInWords(from, to) {
  const f = written({ day: 'numeric', month: 'short', year: 'numeric' });
  if (from && to) return from === to ? f.format(msOf(from)) : f.formatRange ? f.formatRange(msOf(from), msOf(to)) : `${f.format(msOf(from))} – ${f.format(msOf(to))}`;
  return from ? tr('from {date}', { date: f.format(msOf(from)) }) : to ? tr('until {date}', { date: f.format(msOf(to)) }) : '';
}

/**
 * What a chart calls its periods: short on the axis and in the legend ("Dec", "W52"), whole in the
 * tooltip ("December 2026", "Week 52, 21–27 Dec 2026"). The short ones name the year only when there
 * is more than one. Anything that is no period, like the group without a date, stays as it is.
 */
export function periodNames(keys) {
  const parts = keys.map((k) => PERIOD.exec(k));
  const years = [...new Set(parts.filter(Boolean).map((p) => p[1]))];
  const brief = new Set(years.map((y) => y.slice(2))).size === years.length ? 2 : 0;
  const short = parts.map((p, i) => {
    if (!p) return keys[i];
    const [, year, kind, n] = p, of = years.length > 1 ? year.slice(brief) : '';
    if (!n) return year;
    if (kind === 'W') return tr('W{week}', { week: Number(n) }) + (of && '/' + of);
    return (kind === 'Q' ? tr('Q{quarter}', { quarter: n }) : MONTHS[Number(n) - 1] || n) + (of && ' ' + of);
  });
  const long = parts.map((p, i) => {
    if (!p) return keys[i];
    const [, year, kind, n] = p;
    if (!n) return year;
    if (kind === 'W') return tr('Week {week}, {days}', { week: Number(n), days: daysInWords(...periodDays(keys[i])) });
    return kind === 'Q' ? `${tr('Q{quarter}', { quarter: n })} ${year}` : written({ month: 'long', year: 'numeric' }).format(msOf(keys[i] + '-01'));
  });
  return { short, long };
}

/** The word after a column's name in "Sum of Amount by Date (month)". */
export const unitWord = (unit) => ({ week: tr('week'), month: tr('month'), quarter: tr('quarter'), year: tr('year') }[unit] || '');

// ---- periods that move with the calendar -------------------------------------------------------------

/** The reader's own date. */
export function todayHere(now = new Date()) { return `${pad(now.getFullYear(), 4)}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`; }

/** What "Rows to use" can keep. `days` marks the ones that ask for a number of days. */
export const MOVING = [
  { id: 'today', label: tr('Today') },
  { id: 'week', label: tr('This week') }, { id: 'month', label: tr('This month') }, { id: 'quarter', label: tr('This quarter') }, { id: 'year', label: tr('This year') },
  { id: 'week-1', label: tr('Last week') }, { id: 'month-1', label: tr('Last month') }, { id: 'quarter-1', label: tr('Last quarter') }, { id: 'year-1', label: tr('Last year') },
  { id: 'week+1', label: tr('Next week') }, { id: 'month+1', label: tr('Next month') },
  { id: 'last', label: tr('The last … days'), days: 30 }, { id: 'next', label: tr('The next … days'), days: 7 },
  { id: 'past', label: tr('Before today') }, { id: 'future', label: tr('Today or later') },
  { id: 'older', label: tr('More than … days ago'), days: 30 },
];
const daysOf = (n, def) => { const v = Math.floor(Number(n)); return v >= 1 && v <= 36500 ? v : def; };

/** The two ends of a moving period, '' for an open one; null for one this version does not know. */
export function movingRange([id, n] = [], today = todayHere()) {
  const kind = MOVING.find((m) => m.id === id);
  if (!kind) return null;
  const days = daysOf(n, kind.days);
  if (id === 'today') return { from: today, to: today };
  if (id === 'last') return { from: addDays(today, 1 - days), to: today };
  if (id === 'next') return { from: today, to: addDays(today, days - 1) };
  if (id === 'past') return { from: '', to: addDays(today, -1) };
  if (id === 'future') return { from: today, to: '' };
  if (id === 'older') return { from: '', to: addDays(today, -days - 1) };
  const [, unit, by] = /^([a-z]+)([+-]1)?$/.exec(id), now = periodKey(today, unit);
  const [from, to] = periodDays(by ? step(now, unit, Number(by)) : now);
  return { from, to };
}

/**
 * The period to compare a moving one with, or null when there is none ("before today" has nothing
 * before it). A month that is still running is compared with the same days of the month before,
 * `soFar`, or on the 3rd every figure would be down by 90 %.
 */
export function rangeBefore([id, n] = [], { today = todayHere(), soFar = true } = {}) {
  if (id === 'today') return { from: addDays(today, -1), to: addDays(today, -1) };
  if (id === 'last') { const days = daysOf(n, 30); return { from: addDays(today, 1 - 2 * days), to: addDays(today, -days) }; }
  const [, unit, by] = /^(week|month|quarter|year)(-1)?$/.exec(id) || [];
  if (!unit) return null;
  const now = periodKey(today, unit);
  if (by) { const [from, to] = periodDays(step(step(now, unit, -1), unit, -1)); return { from, to }; }
  const [start] = periodDays(now), [from, to] = periodDays(step(now, unit, -1));
  if (!soFar) return { from, to };
  // The same day of the month (or the last one it has), whatever the length of the months between.
  const months = { month: 1, quarter: 3, year: 12 }[unit];
  if (!months) return { from, to: addDays(from, (msOf(today) - msOf(start)) / DAY) };
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7)) - 1 - months;
  const last = dayAt(msAt(y, m + 1, 0)), same = last.slice(0, 8) + today.slice(8, 10);
  return { from, to: same < last ? same : last };
}
