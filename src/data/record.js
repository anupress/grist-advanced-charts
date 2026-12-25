// The record a page, or one copy in a printout, is about, and what follows from it: %Column text,
// and tables narrowed to that record's rows.
//
// Two things name a record. A printout with Repeat draws one copy per row of a table, so each copy
// is about its row. On a page, a slicer that narrows its table to one row, or picks one row through
// a reference column, makes that row the page's record.
//
// Asked for on the Grist community forum (December 2026) by someone who writes product manuals:
// the parent record's values in the text, and its child tables beside them.

import { clone, interpolate, escapeHtml, formatCellValue, showCell } from '../util.js';
import { flattenBlocks } from './grid.js';
import { cellValues, activeSlicers, filteredProvider, getSelection, slicerKey } from './slicer.js';

// A date in the format of its Grist column. The cell's own YYYY-MM-DD goes along for the codes: a QR code
// or a barcode keeps saying what it said when it was printed.
class ShownDate extends String {
  constructor(shown, cell) { super(shown); this.cell = cell; }
}
/** The values as a code needs them: a date as the cell holds it. */
export const forCodes = (vars) => Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, v instanceof ShownDate ? v.cell : v]));

/** A row as its cells read: a reference by the name it shows, a date in the format of its column. */
export function displayRow(row, columns) {
  const out = { ...row };
  for (const col of columns || []) {
    if (!(col.id in row) || col.id === 'id') continue;
    const cell = formatCellValue(row[col.id], col), shown = showCell(row[col.id], col);
    out[col.id] = shown === cell ? cell : new ShownDate(shown, cell);
  }
  return out;
}

// ---- %Column text --------------------------------------------------------------------------------
// Titles of every block, and the text of Text, QR code and barcode blocks. A slicer's own words stay
// as written. Values are keyed by column id; null stands for a column of the record's table while no
// record is picked, which reads as a dash in words and as nothing in a code.

// A chart's or map's subtitle has placeholders of its own, which win there.
const SUBTITLE_OWN = ['count', 'groups', 'total', 'top', 'topcount', 'empty', 'missing'];
const DASH = '—';
// In a Text block's HTML a plain value keeps its line breaks and its < and &. A value that is markup
// stays markup, which renderText sanitizes with the rest of the block.
const asHtml = (v) => (/<\/?[a-z][^<>]*>/i.test(v) ? v : escapeHtml(v).replace(/\r?\n/g, '<br>'));

/** The values as a reader sees them: a dash for what no record is picked for. */
export const words = (vars) => Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, v ?? DASH]));

/** A line of words with its %Column tokens filled in. Tokens that name no column stay as written. */
export const fillText = (text, vars) => (typeof text === 'string' && text.includes('%') && vars ? interpolate(text, words(vars)) : text);

/** The block with its %Column tokens filled in: the block itself when it has none. */
export function bindTokens(block, vars) {
  if (!block || block.type === 'slicer' || !vars || !Object.keys(vars).length) return block;
  if (!JSON.stringify(block.config || {}).includes('%')) return block;
  const b = clone(block);
  const c = b.config || {};
  const say = words(vars);
  const set = (key, values) => { if (typeof c[key] === 'string' && c[key].includes('%')) c[key] = interpolate(c[key], values); };
  set('title', say);
  set('label', say);
  if (typeof c.subtitle === 'string') {
    const own = { ...say };
    for (const k of SUBTITLE_OWN) delete own[k];
    set('subtitle', own);
  }
  if (b.type === 'text') {
    set('heading', say);
    set('html', Object.fromEntries(Object.entries(say).map(([k, v]) => [k, asHtml(String(v))])));
  } else if (b.type === 'qrcode') {
    set('caption', say);
    if (c.mode !== 'data') set('text', forCodes(vars));
  } else if (b.type === 'barcode') {
    set('value', forCodes(vars));
    set('caption', say);
  } else if (b.type === 'free') {
    c.vars = vars;   // a text there is a template of its own, filled in where it is drawn (free/draw.js)
  } else if (b.type === 'grid' && Array.isArray(c.cells)) {
    c.cells = c.cells.map((x) => (x ? bindTokens(x, vars) : x));
  }
  return b;
}

// ---- a record's rows -----------------------------------------------------------------------------

const namedAfter = (colId, table) => {
  const a = String(colId).toLowerCase(), t = String(table).toLowerCase();
  return a === t || `${a}s` === t || `${a}es` === t;
};

/**
 * Which rows of `table` belong to one row of `source`: the row itself, the rows that point at it,
 * or else the rows it points at. Null when the two tables are not linked.
 */
export function linkPredicate(provider, source, row, table) {
  if (table === source) return (r) => r.id === row.id;
  const back = (provider.columns(table) || []).filter((c) => c.refTable === source);
  if (back.length) {
    // Several columns point back (a From and a To account): the one named after the table, else any.
    const named = back.find((c) => namedAfter(c.id, source));
    const via = named ? [named] : back;
    const id = String(row.id);
    return (r) => via.some((c) => cellValues(r[c.id]).some((x) => String(x) === id));
  }
  const out = (provider.columns(source) || []).filter((c) => c.refTable === table);
  if (!out.length) return null;
  const ids = new Set(out.flatMap((c) => cellValues(row[c.id])).map(String));
  return (r) => ids.has(String(r.id));
}

// The data blocks that show only the record's own row from the record's table. A chart, map or
// calendar of that table is about the whole table, and means the same beside every copy.
export const OWN_ROW = new Set(['livetable', 'stat', 'progress']);

/**
 * A provider that reads each linked table as this record's rows only. Tables not linked to the
 * record are read as they are. `own` narrows the record's own table to the record too.
 */
export function recordProvider(base, source, row, { own = false } = {}) {
  const whole = base.baseProvider || base;
  const wrap = Object.create(base);
  wrap.baseProvider = whole;
  wrap.records = (table) => {
    const t = table || whole.defaultTable?.();
    const rows = base.records(t) || [];
    if (t === source && !own) return rows;
    const keep = linkPredicate(whole, source, row, t);
    return keep ? rows.filter(keep) : rows;
  };
  return wrap;
}

// ---- the record a page is about ------------------------------------------------------------------

/**
 * One entry per table a slicer on the page can name a row of, in page order: the referenced table
 * for a slicer on a reference column (one choice picks one row of it), then the slicer's own table
 * (a page narrowed to one row of it). `row` is null while no single row is picked.
 */
export function slicerRecords(tab, provider) {
  const slicers = flattenBlocks(tab?.blocks).filter((b) => b.type === 'slicer' && b.config?.table && b.config?.column);
  if (!slicers.length) return [];
  const narrowed = filteredProvider(provider, activeSlicers(tab));
  const out = [];
  for (const s of slicers) {
    const { table, column, range } = s.config;
    const col = (provider.columns(table) || []).find((c) => c.id === column);
    if (!range && col?.refTable && /^Ref:/.test(col.type)) {
      const picked = [...getSelection(slicerKey(s))];
      const row = picked.length === 1 ? (provider.records(col.refTable) || []).find((r) => String(r.id) === picked[0]) : null;
      out.push({ table: col.refTable, row: row || null });
    }
    const rows = narrowed.records(table) || [];
    out.push({ table, row: rows.length === 1 ? rows[0] : null });
  }
  return out.map((x) => ({ ...x, columns: provider.columns(x.table) || [] }));
}

/** The %Column values of a page: from the first slicer whose table names each column. */
export function pageVars(tab, provider) {
  const vars = {};
  for (const { row, columns } of slicerRecords(tab, provider)) {
    const shown = row ? displayRow(row, columns) : null;
    for (const c of columns) {
      if (shown && vars[c.id] == null) vars[c.id] = shown[c.id] ?? '';
      else if (!(c.id in vars)) vars[c.id] = null;
    }
    if (shown && vars.id == null) vars.id = String(row.id);
  }
  return vars;
}
