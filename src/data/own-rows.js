// Rows to use: a block's own filter (3.23.0).
//
// Asked for on GitHub (issue 15): a Stat card with the sales of promo days, and nothing else. A
// slicer is the wrong tool for that. It belongs to the reader, it shows on the page, and it narrows
// every block it reaches. This one is the author's: saved with the block, and only that block reads
// fewer rows. The page's slicers and a split still apply on top.
//
//   config.only = { column, is, values: [...], and: [{ column, is, values }, ...] }
//
//   one       rows whose cell holds one of the values (a list cell: any of them)
//   none      all the others, rows with an empty cell included
//   between   values holds a single "from..to", as a slicer's range does; either end may be empty
//   period    dates in a period that moves with the calendar: ['month'], ['last', '30'] (3.26.0,
//             stats/periods.js). It is worked out when the block is drawn, by the reader's date.
//   empty     rows with nothing in the cell, and `filled` the others; no values
//
// A row has to meet every condition (`and`, 3.26.0): an invoice is overdue when it was due before
// today and nothing stands in Paid on. A condition nobody finished counts as none, and with none
// every row counts. A column the table no longer has leaves no rows at all: a card called "Promo
// days" must not turn into every sale because the column was renamed in Grist.

import { resolveFilter, rangeKey } from './slicer.js';
import { cellReader, isBlank } from '../stats/aggregate.js';
import { dayOf, movingRange, rangeBefore, todayHere } from '../stats/periods.js';

/** The blocks that draw the rows of one table, and so can keep to some of them. */
export const FILTERABLE = new Set(['chart', 'stat', 'progress', 'breakdown', 'livetable', 'map', 'calendar', 'free']);
const KINDS = new Set(['one', 'none', 'between', 'period', 'empty', 'filled']);
/** The kinds that need no value. */
export const BARE = new Set(['empty', 'filled']);

/** The conditions as they are saved, finished or not. */
export const conditionList = (only) => (only ? [only, ...(Array.isArray(only.and) ? only.and : [])] : []);
/** A list of them back as `config.only`, or undefined for none. */
export function joinConditions(list) {
  const [first, ...and] = list.map(({ and: _, ...one }) => one);
  return first && (and.length ? { ...first, and } : first);
}

const finished = (list) => list.filter((o) => o?.column).map((o) => ({
  column: String(o.column), is: KINDS.has(o.is) ? o.is : 'one',
  values: new Set((Array.isArray(o.values) ? o.values : []).map(String).filter((v) => v !== '')),
})).filter((c) => c.values.size || BARE.has(c.is));

/** The finished conditions a block carries, normalised. None: it uses every row. */
export const conditionsOf = (block) => (FILTERABLE.has(block?.type) ? finished(conditionList(block.config?.only)) : []);

/** The colour rules of a data table: `config.rules`, each a condition like the ones above with a `color`. */
const rulesOf = (block) => (block?.type === 'livetable' && Array.isArray(block.config?.rules) ? block.config.rules : []);

/** Does it keep "this month" or colour what was due "before today"? Then the page is out of date tomorrow. */
export const movesWithToday = (block) => [...conditionsOf(block), ...finished(rulesOf(block))].some((c) => c.is === 'period');

const between = (c, range) => ({ ...c, is: 'between', values: new Set([rangeKey(range.from, range.to)]) });

function keeper(c, { table, cols, provider, today }) {
  if (!cols.some((x) => x.id === c.column)) return () => false;
  if (BARE.has(c.is)) { const read = cellReader(cols, c.column); return (r) => isBlank(read(r)) === (c.is === 'empty'); }
  if (c.is === 'period') {
    const range = movingRange([...c.values], today);
    return range ? keeper(between(c, range), { table, cols, provider, today }) : () => false;
  }
  const hit = resolveFilter({ table, column: c.column, values: c.values, range: c.is === 'between' }, table, cols, provider);
  return !hit ? () => false : c.is === 'none' ? (r) => !hit(r) : hit;
}

/** A table's colour rules, ready to use: [{ column, row, color, hit(row) }]. One nobody finished is left out. */
export function colorRules(block, provider, today = todayHere()) {
  const table = block.config?.table, ctx = { table, cols: provider.columns(table) || [], provider, today };
  return rulesOf(block).flatMap((rule) => finished([rule]).map((c) => ({ column: c.column, row: !!rule.row, color: rule.color || '#fff3b0', hit: keeper(c, ctx) })));
}

/** `provider` with the block's own table narrowed to the rows it keeps. Any other table is read whole. */
export function ownRows(block, provider, table = block?.config?.table, today = todayHere()) {
  const own = conditionsOf(block);
  if (!own.length || !table || !provider) return provider;
  const ctx = { table, cols: provider.columns(table) || [], provider, today };
  const every = (list) => { const all = list.map((c) => keeper(c, ctx)); return (r) => all.every((keep) => keep(r)); };
  let keep = every(own);
  const wrap = Object.create(provider);
  wrap.baseProvider = provider;
  wrap.records = (t) => {
    const rows = provider.records(t) || [];
    return (t || provider.defaultTable?.()) === table ? rows.filter(keep) : rows;
  };
  // For a number card kept to "this month": runs `fn` with the month before in its place, the same
  // days of it while this one is running, and tells it both. Whatever was put on top of this
  // provider, one copy of a split, reads the earlier rows too, because it reads through this one.
  const moving = own.find((c) => c.is === 'period' && rangeBefore([...c.values], { today }));
  if (moving) wrap.before = (fn) => {
    const ahead = wrap.records(table).some((r) => (dayOf(r[moving.column]) || '') > today);
    const now = movingRange([...moving.values], today), then = rangeBefore([...moving.values], { today, soFar: !ahead });
    if (!ahead && now.to > today) now.to = today;
    const current = keep;
    keep = every(own.map((c) => (c === moving ? between(c, then) : c)));
    try { return fn({ now, then }); } finally { keep = current; }
  };
  return wrap;
}
