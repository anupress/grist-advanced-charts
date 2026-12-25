// The groups of a data table: its rows under a heading for each value of a column, or for each week,
// month, quarter or year of a date, and the figures in those headings and in the table's last row
// (3.27.0). Asked for on both Grist forums: expenses by project, each project with its own total.
//
// Everything here works on the rows a reader has in front of them, searched and sorted, so a subtotal
// is always the sum of what stands under it.

import { formatCategory, formatCellValue, isFiniteNum, fmtNumber, showCell } from '../util.js';
import { COUNTING, aggregate, cellReader, choiceOrder, isBlank } from './aggregate.js';
import { PERIOD_UNITS, dayOf, periodKey, periodNames } from './periods.js';

import { tr } from '../i18n.js';

const NUMBER = /^(Numeric|Int|Currency)/i;
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/** Can this column be added up? A formula column without a type can hold numbers too. */
export function holdsNumbers(col, rows) {
  if (NUMBER.test(col?.type || '')) return true;
  if (!/^Any$/i.test(col?.type || '')) return false;
  const some = (rows || []).map((r) => r[col.id]).filter((v) => !isBlank(v)).slice(0, 200);
  return some.length > 0 && some.every((v) => typeof v === 'number');
}

/** What a new total starts as: a percentage is averaged, and a year, a number of something or a place on the map is not added up at all. */
export function firstTotal(col) {
  if (col?.widgetOptions?.numMode === 'percent') return 'avg';
  return /^(year|jahr|ann[ée]e|id|nr|no|number|nummer|num[ée]ro|zip|plz|postcode|lat(itude)?|lon(gitude)?|lng)$/i.test(String(col?.label || col?.id || '').trim().replace(/[.°#]/g, '')) ? '' : 'sum';
}

// ---- figures ------------------------------------------------------------------------------------------

// 0.1 + 0.2 is 0.30000000000000004
const clean = (n) => Math.round(n * 1e10) / 1e10;

/** One figure per total. Without a number to work it out from it is null, only a sum and a count are 0. */
export function figuresOf(rows, totals, cols) {
  const out = {};
  for (const { id, agg } of totals) {
    const read = cellReader(cols, id), values = rows.map(read);
    if (COUNTING.has(agg)) { out[id] = aggregate(values, agg); continue; }
    const nums = values.filter(isFiniteNum).map(Number);
    out[id] = nums.length ? clean(aggregate(nums, agg)) : agg === 'sum' ? 0 : null;
  }
  return out;
}

/** A figure written like the cells above it. A whole-number column can have an average with decimals. */
export function figureText(value, col, agg) {
  if (value == null) return '—';
  if (COUNTING.has(agg)) return fmtNumber(value);
  const type = String(col?.type || '');
  return formatCellValue(value, NUMBER.test(type) && (Number.isInteger(value) || !/^Int/i.test(type)) ? col : { ...col, type: 'Numeric' });
}

// ---- groups -------------------------------------------------------------------------------------------

/**
 * Rows in groups: [{ key, name, rows, figures }].
 *
 * They come in the column's own order: the list of a Choice column, time for dates, size for numbers, A
 * to Z for the rest. `order` can turn it round ('desc'), or put the largest total of a column first
 * ('by:Amount'), or the group with the most rows ('rows'). Rows without a value come last, unless they
 * are placed by a figure.
 */
export function groupTable(rows, { col, period = null, order = null, totals = [], cols = [] }) {
  const unit = PERIOD_UNITS.includes(period) ? period : null;
  const type = String(col.type || ''), read = cellReader(cols, col.id), found = new Map();
  for (const row of rows) {
    const value = read(row), day = unit ? dayOf(value) : null;
    // Two customers called Miller are two groups: a reference is told apart by its row, not by its name.
    const key = unit ? (day ? periodKey(day, unit) : '') : isBlank(value) ? '' : Array.isArray(value) ? JSON.stringify(value) : String(value);
    if (!found.has(key)) found.set(key, { key, value, rows: [] });
    found.get(key).rows.push(row);
  }
  const groups = [...found.values()];
  const words = unit ? periodNames(groups.map((g) => g.key)).long : [];
  groups.forEach((g, i) => {
    const name = !g.key ? tr('(blank)') : unit ? words[i] : /^Date/i.test(type) ? showCell(g.value, col) : formatCategory(g.value, col) || tr('(blank)');
    // "Yes" or "3" alone does not say what of.
    g.name = !g.key || (!unit && /^(Bool|Numeric|Int)/i.test(type)) ? tr('{column}: {value}', { column: col.label || col.id, value: name }) : name;
    g.figures = figuresOf(g.rows, totals, cols);
  });

  const choices = choiceOrder(cols, col.id);
  const place = (g) => { const i = choices.indexOf(g.key); return i < 0 ? choices.length : i; };
  // Grist lets a number column hold a word, "n/a" for instance. Those groups follow the numbers, A to Z.
  const figure = (g) => (isFiniteNum(g.value) ? Number(g.value) : Infinity);
  const natural = (a, b) => (unit || /^Date/i.test(type) ? (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
    : NUMBER.test(type) ? (figure(a) - figure(b)) || collator.compare(a.name, b.name)
      : (choices ? place(a) - place(b) : 0) || collator.compare(a.name, b.name));
  const inOrder = (a, b) => (!a.key - !b.key) || (order === 'desc' ? natural(b, a) : natural(a, b));
  const of = /^by:/.test(order || '') ? order.slice(3) : null;
  const size = of && totals.some((t) => t.id === of) ? (g) => g.figures[of] ?? -Infinity : order === 'rows' ? (g) => g.rows.length : null;
  return groups.sort(size ? (a, b) => { const x = size(a), y = size(b); return x === y ? inOrder(a, b) : y - x; } : inOrder);
}

// ---- pages --------------------------------------------------------------------------------------------

/**
 * What counts towards the length of a page: every row, and a folded group as one. The heading of an open
 * group does not count. It comes along with its first row on the page, so none is left at the end of one.
 */
export function unitsOf(groups, isOpen) {
  return groups.flatMap((group) => (isOpen(group)
    ? group.rows.map((row, i) => ({ group, row, first: !i, id: 'r' + row.id }))
    : [{ group, row: null, first: true, id: 'g' + group.key }]));
}

/** The lines of a page: a heading ({ group, more }), or a row ({ row }). `more` marks a group that began on an earlier page. */
export function linesOf(units) {
  const lines = [];
  let group = null;
  for (const u of units) {
    if (u.group && u.group !== group) lines.push({ group: u.group, more: !u.first });
    if (u.row) lines.push({ row: u.row });
    group = u.group;
  }
  return lines;
}
