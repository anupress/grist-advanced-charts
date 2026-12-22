// Slicers: a block the READER uses to narrow every other block on the page.
//
// Asked for on the community thread as "something closer to a BI tool", and it is exactly that —
// the difference between a dashboard someone looks at and one they can ask a question of. Pick
// "North" and the KPI cards, the charts, the table and the map all answer for North.
//
// The whole design rests on one fact about this codebase: every block reads its rows through
// ctx.provider.records(table). A slicer therefore never has to know what a chart or a calendar is.
// It hands each block a provider whose records() returns fewer rows, and twenty-three block types
// are filtered without a line changing in any of them.
//
// THE HARD PART is not the chips, it is deciding which blocks a slicer should affect at all. The
// person who asked put his finger on it and proposed two rules; both are here, and they compose.
// For a slicer on column S.column of table S, against a block reading table T:
//
//   1. T is S            filter S.column directly.
//   2. T has S.column    a column with the same id — his "same name" rule. A Region on Sales
//                        narrows a Region on Targets, because that is what a person means.
//   3. S.column is a     the picked values are row ids of R, so filter R itself by id, and any
//      Ref:R             table with a Ref:R column by that column.
//   4. T points at S     T has a Ref:S column. "Country = DE" on Clients narrows Invoices through
//                        their Client reference — Grist's own "select by", his second idea.
//   5. otherwise         leave the block alone. A chart of an unrelated table stays whole.
//
// Rules 3 and 4 exist only because every column descriptor now carries `refTable`; a week ago
// there was nothing to follow.
//
// Several slicers combine with AND (each narrows further); values within one combine with OR. An
// empty selection is not a filter for "nothing", it is no filter at all, so a page opens whole.
//
// Selections are session state, held here rather than in the design. A reader's exploration is
// theirs for as long as the page is open, and must never be saved into the document as if the
// author had chosen it.

import { formatCategory } from '../util.js';
import { flattenBlocks } from './grid.js';

// ---- selection state ------------------------------------------------------------------------

const selections = new Map();   // slicer block id -> Set of String(value)

const key = (v) => String(v);

export function getSelection(blockId) { return selections.get(blockId) || new Set(); }
export function hasSelection(blockId) { return (selections.get(blockId)?.size || 0) > 0; }
export function setSelection(blockId, values) {
  const set = new Set([...values].map(key));
  if (set.size) selections.set(blockId, set); else selections.delete(blockId);
}
export function toggleValue(blockId, value, { multi = true } = {}) {
  const k = key(value);
  const cur = getSelection(blockId);
  if (!multi) { setSelection(blockId, cur.has(k) && cur.size === 1 ? [] : [k]); return; }
  const next = new Set(cur);
  if (next.has(k)) next.delete(k); else next.add(k);
  setSelection(blockId, next);
}
export function clearSelection(blockId) { selections.delete(blockId); }

// ---- a range ----------------------------------------------------------------------------------
//
// A slicer on a date or number column can ask for two ends instead of listing every value (config.range). Its
// choice is one value, "from..to", either side empty for no limit. Being an ordinary value, the
// defaults, the reader's remembered choice and the choice shared between pages carry it unchanged.
// Dates arrive here as YYYY-MM-DD, a Date & time column in its own zone (grist/dates.js), so they
// compare as text and both ends are included whole. Anything else compares as a number.

const isDay = (s) => /^\d{4}-\d\d-\d\d$/.test(s);
export const rangeKey = (from, to) => (from || to ? `${from || ''}..${to || ''}` : '');
export function parseRange(value) {
  // An end that is neither a day nor a number (a design edited by hand) is no limit, not "no rows".
  const [from, to] = String(value ?? '').split('..').map((v) => (isDay(v) || Number.isFinite(Number(v)) ? v : ''));
  return { from: from || '', to: to || '' };
}
export function getRange(blockId) { return parseRange([...getSelection(blockId)][0]); }
export function setRange(blockId, from, to) {
  const k = rangeKey(from, to);
  setSelection(blockId, k ? [k] : []);
}
/**
 * How a column is asked for its two ends: null when it has no order to speak of. A percent column
 * holds 0.25 and shows 25%, so its ends are typed as 25.
 */
export function rangeOf(col) {
  const type = String(col?.type || '');
  if (/^Date/i.test(type)) return { type: 'date', scale: 1 };
  if (/^(Numeric|Int|Currency)/i.test(type)) return { type: 'number', scale: col.widgetOptions?.numMode === 'percent' ? 100 : 1 };
  return null;
}
const inRange = (values) => {
  const { from, to } = parseRange([...values][0]);
  if (!from && !to) return () => true;
  if (isDay(from || to)) return (cell) => {
    const day = String(cell ?? '').slice(0, 10);
    return isDay(day) && (!from || day >= from) && (!to || day <= to);
  };
  return (cell) => {
    const n = typeof cell === 'number' || (typeof cell === 'string' && cell.trim()) ? Number(cell) : NaN;
    return Number.isFinite(n) && (!from || n >= Number(from)) && (!to || n <= Number(to));
  };
};
export function clearAll() { selections.clear(); followed.clear(); lifted.clear(); }

/**
 * The name a slicer's choice is kept under: its own id, or its table and column when the author
 * ticked "Same choice on every page" (config.shared). Two such slicers on two pages are one choice
 * shown twice, without sharing a block id, which the editor and the printout rely on.
 * A range is kept apart from a list of values, and by column: a remembered choice of dates must not
 * come back on the number column the author has since picked.
 */
export function slicerKey(block) {
  const c = block?.config || {};
  const name = `${c.table}.${c.column}`;
  const own = c.shared && c.table && c.column ? name : block?.id;
  return c.range ? `${own}:range:${name}` : own;
}
const inOrder = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true });

/**
 * Oldest to newest, for a slicer that always keeps one value and the values before its choice.
 * Numbers go by value, so 1,234 comes after 999. Everything else goes by its label, with the digits
 * in it compared as numbers: dates arrive as 2026-12-05, 2026-S9 comes before 2026-S10, and a
 * reference goes by the name it shows, not by the order its rows were added in.
 */
export function periodOrder(col) {
  // Yes/no too: as words, German "Ja" would sort before "Nein" where English "No" comes first.
  const byValue = /^(Numeric|Int|Currency|Bool)/i.test(String(col?.type || ''));
  return (a, b) => {
    if (byValue) {
      const x = Number(a.value), y = Number(b.value);
      if (Number.isFinite(x) && Number.isFinite(y)) return x - y;
    }
    return inOrder(a.label, b.label);
  };
}

// Among every value, not the 200 most frequent that slicerOptions keeps: with a year of daily
// rows, one each, those were the 200 OLDEST days, and the page opened on one of them.
function newestOption(base, table, column) {
  const col = (base.columns?.(table) || []).find((c) => c.id === column) || null;
  return slicerOptions(base, table, column, { limit: Infinity }).sort(periodOrder(col)).pop();
}

// ---- what a page opens with --------------------------------------------------------------------
//
// Two things can set a slicer before the reader touches it: the author's defaults
// (config.defaults, a list of values), and the reader's own last choice on this device
// (config.remember, kept in localStorage). The remembered choice wins when both exist, because
// it is the more recent decision; a remembered EMPTY choice is kept too, so clearing a default
// sticks until the page is reloaded elsewhere. Each is applied once per page load per slicer and
// never written into the design: the design says what the page starts with, not what someone did.

// Block id -> the defaults it was initialised with. Keyed on the settings, not just the id, so an
// author who adds a default in the editor and presses Done sees it take effect at once, while a
// plain redraw (new data, a tab switch) leaves the reader's current choice alone.
const initialised = new Map();
const STORE_PREFIX = 'ap-slicer:';

function storage() {
  try { return globalThis.localStorage || null; } catch { return null; }
}
// The choice is kept per document and dashboard (3.10.14). Keyed on the block id alone, a choice
// made in one document came back in every other one with a block of that id: a copy of the
// document, or a second dashboard copied from the first (the Glutbohne case study, chapter 12:
// the packing team's Late turned up already picked). main.js sets the scope once it knows both.
let rememberScope = () => '';
export function setRememberScope(fn) { rememberScope = typeof fn === 'function' ? fn : () => ''; }
function storeKey(blockId) {
  let scope = '';
  try { scope = String(rememberScope() || ''); } catch { /* no scope: the plain key */ }
  return STORE_PREFIX + (scope ? scope + ':' : '') + blockId;
}
function readRemembered(blockId, store) {
  try { const raw = store?.getItem(storeKey(blockId)); return raw ? JSON.parse(raw) : null; } catch { return null; }
}
export function rememberSelection(blockId, store = storage()) {
  try { store?.setItem(storeKey(blockId), JSON.stringify([...getSelection(blockId)])); } catch { /* private mode, full, blocked */ }
}
export function forgetSelection(blockId, store = storage()) {
  try { store?.removeItem(storeKey(blockId)); } catch { /* same */ }
}

// readerChoice: false while the author edits. The editor shows the page as it opens, with the author's defaults picked (it used to
// show the whole table, so a Year slicer opening on 2026 sat over cards adding up every year: the Glutbohne case study, 3.10.8),
// but not a reader's remembered choice, which belongs to the published page.
// provider: for a slicer that always keeps one value (config.required). With nothing chosen it
// opens on the newest value, so a page of running totals per week never adds the weeks up.
export function applySlicerDefaults(tab, { store = storage(), force = false, readerChoice = true, provider = null } = {}) {
  for (const b of flattenBlocks(tab?.blocks)) {
    if (b.type !== 'slicer') continue;
    const c = b.config || {};
    const id = slicerKey(b);
    const signature = JSON.stringify([Array.isArray(c.defaults) ? c.defaults : null, !!c.remember && readerChoice]);
    const prev = initialised.get(id);
    if (prev === signature && !force) continue;
    initialised.set(id, signature);
    const remembered = c.remember && readerChoice ? readRemembered(id, store) : null;
    if (Array.isArray(remembered)) { setSelection(id, remembered); continue; }
    if (Array.isArray(c.defaults) && c.defaults.length) setSelection(id, c.defaults);
    // defaults taken away in the editor: the page opens whole again, rather than keeping the old pick
    else if (prev && JSON.parse(prev)[0]?.length) setSelection(id, []);
  }
  for (const b of provider ? flattenBlocks(tab?.blocks) : []) {
    if (b.type !== 'slicer' || !b.config?.required || hasSelection(slicerKey(b))) continue;
    const newest = newestOption(provider, b.config.table, b.config.column);
    if (newest) setSelection(slicerKey(b), [newest.key]);
  }
}
export function resetSlicerDefaults() { initialised.clear(); }

// ---- value matching -------------------------------------------------------------------------

// Grist's list tuple ['L', a, b] is any-of; a scalar is itself; 0 is an empty reference.
export function cellValues(v) {
  if (v == null || v === '') return [];
  if (Array.isArray(v)) return (v[0] === 'L' ? v.slice(1) : v).filter((x) => x != null && x !== '');
  return [v];
}
const matcher = (wanted) => (cell) => cellValues(cell).some((x) => wanted.has(key(x)));

const isRef = (col) => !!col?.refTable;

/**
 * The picked value and the ones just before it in the target table, `n` in all: what a chart over
 * time needs beside cards that show one week. Counted on values present, so a year end is no gap.
 */
function withPrevious(values, n, targetTable, cols, { table, column }, base) {
  if (targetTable !== table && !cols.some((c) => c.id === column)) return values;
  const col = cols.find((c) => c.id === column) || null;
  const order = periodOrder(col);
  // The choice as an option of its own, so it is placed even when this table has no row for it.
  const asOption = (k) => { const value = isRef(col) && /^\d+$/.test(k) ? Number(k) : k; return { value, key: k, label: (col ? formatCategory(value, col) : '') || k }; };
  const upTo = [...values].map(asOption).sort(order).pop();
  const before = slicerOptions(base, targetTable, column, { limit: Infinity }).filter((o) => order(o, upTo) <= 0).sort(order);
  return new Set(before.slice(-n).map((o) => o.key));
}

/**
 * The predicate that applies a slicer to one table, or null if it does not apply.
 *
 * `base` is the UNFILTERED provider: rule 4 needs the slicer's own table whole to find which of
 * its rows were picked, and asking a filtered provider for that would be circular.
 */
export function resolveFilter(slicer, targetTable, targetCols, base) {
  const { table, column, values } = slicer;
  if (!table || !column || !values?.size || !targetTable) return null;
  const cols = targetCols || [];
  const want = slicer.range ? inRange(values) : matcher(slicer.lookback > 1 ? withPrevious(values, slicer.lookback, targetTable, cols, slicer, base) : values);

  // 1. Same table.
  if (targetTable === table) return (row) => want(row[column]);

  // 2. Same column id on another table.
  if (cols.some((c) => c.id === column)) return (row) => want(row[column]);

  // 3. The slicer column is a reference: the picked values are row ids of its target.
  const sCol = (base?.columns?.(table) || []).find((c) => c.id === column);
  if (isRef(sCol)) {
    const R = sCol.refTable;
    if (targetTable === R) return (row) => values.has(key(row.id));
    const via = cols.find((c) => c.refTable === R);
    if (via) return (row) => want(row[via.id]);
  }

  // 4. The target references the slicer's table: narrow through the reference.
  const back = cols.find((c) => c.refTable === table);
  if (back) {
    const sourceRows = base?.records?.(table) || [];
    const ids = new Set(sourceRows.filter((r) => want(r[column])).map((r) => key(r.id)));
    const viaIds = matcher(ids);
    return (row) => viaIds(row[back.id]);
  }

  return null;
}

/**
 * The slicers on a tab that should reach a given block, as {table, column, values} records.
 *
 * A slicer with an explicit `targets` list reaches only those blocks. One without reaches any block
 * the rules above can resolve — which is decided lazily, per table, inside filteredProvider, so a
 * block that reads two tables (an Invoice, say) gets the right answer for each.
 *
 * A slicer never filters itself, and slicers do not filter each other: the chips you have not
 * chosen yet should stay visible, or you could never widen a selection once narrowed. A slicer
 * can ask to offer only choices that fit the others, per slicer (cascadeFor below).
 */
export function slicersFor(block, tab) {
  return flattenBlocks(tab?.blocks)
    .filter((b) => b.type === 'slicer' && b.id !== block.id && block.type !== 'slicer' && hasSelection(slicerKey(b)))
    .filter((b) => !Array.isArray(b.config?.targets) || b.config.targets.includes(block.id))
    .map((b) => ({ ...filterOf(b),
      ...(b.config.required && block.config?.lookback > 1 ? { lookback: Number(block.config.lookback) } : {}) }));
}

// A slicer's choice as the {table, column, values} resolveFilter takes.
const filterOf = (b) => ({ id: b.id, table: b.config.table, column: b.config.column, values: getSelection(slicerKey(b)),
  ...(b.config.range ? { range: true } : {}) });

/** Every slicer on a page that has a choice, whichever blocks it filters. */
export function activeSlicers(tab) {
  return flattenBlocks(tab?.blocks).filter((b) => b.type === 'slicer' && b.config && hasSelection(slicerKey(b))).map(filterOf);
}

// ---- choices that fit the other slicers -----------------------------------------------------------
//
// Asked for on the community forum (December 2026): pick a country and the city slicer should offer
// that country's cities. A slicer set to it (config.cascade) lists the values in the rows the other
// slicers on its page leave, so a choice can be widened again from the slicer that narrowed it.

/**
 * The other slicers that narrow this one's choices: every other one with a choice, except one further
 * down the page that always keeps a value. That one cannot be cleared, so narrowing by it would leave
 * this slicer offering only what the other already has. A slicer with two ends lists nothing.
 */
export function cascadeFor(slicerBlock, tab) {
  if (!slicerBlock?.config?.cascade || slicerBlock.config.range) return [];
  const own = slicerKey(slicerBlock);
  const all = flattenBlocks(tab?.blocks);
  const at = all.findIndex((b) => b.id === slicerBlock.id);
  return all
    .filter((b, i) => b.type === 'slicer' && b.config && slicerKey(b) !== own && hasSelection(slicerKey(b))
      && !(b.config.required && at >= 0 && i > at))
    .map(filterOf);
}

/**
 * Drop from each such slicer the picked values the others no longer leave (a city still picked
 * after the country changed), and give one that always keeps a value the newest that fits.
 * `lead` is the slicer the reader just changed: its choice stands, and the others give way. A value
 * the data no longer has at all stays, shown as missing, as on any slicer.
 */
export function settleCascades(tab, base, lead = null) {
  if (!base) return;
  // Later slicers first: on a page, the one above is the wider choice, and the one below gives way.
  // One that follows Grist's selected row keeps that row's value on a plain redraw, and gives way
  // like any other once the reader picks something else.
  const cascading = flattenBlocks(tab?.blocks)
    .filter((b) => b.type === 'slicer' && b.config?.cascade && (lead || !b.config.follow) && !b.config.range && b.config.table && b.config.column).reverse();
  // a few rounds: dropping one choice can change what another offers
  for (let round = 0; round < 4; round++) {
    let changed = false;
    for (const s of cascading) {
      const id = slicerKey(s);
      const others = id === lead ? [] : cascadeFor(s, tab);
      if (!others.length) continue;
      const { table, column, required } = s.config;
      const left = slicerOptions(filteredProvider(base, others), table, column, { limit: Infinity });
      const fits = new Set(left.map((o) => o.key));
      const inData = new Set(slicerOptions(base, table, column, { limit: Infinity }).map((o) => o.key));
      const picked = [...getSelection(id)];
      let keep = picked.filter((v) => fits.has(v) || !inData.has(v));
      if (required && !keep.length && left.length) {
        const col = (base.columns(table) || []).find((c) => c.id === column) || null;
        keep = [left.sort(periodOrder(col)).pop().key];
      }
      if (keep.join('\n') !== picked.join('\n')) { setSelection(id, keep); changed = true; }
    }
    if (!changed) break;
  }
}

// ---- the row selected in Grist ---------------------------------------------------------------------
//
// A slicer set to follow it (config.follow) takes the selected row's value in its column when the
// selection is in its table, or the selected row itself when its column refers to that table. Taken
// once per selected row, so the reader can still pick another value until the selection moves.
const followed = new Map();   // slicer key -> the selected row it last took
const lifted = new Map();     // page id -> the selected row whose hiding filters it has lifted

/** The values a following slicer takes from the selected row, or null when it has none to take. */
export function followValues(block, selected, provider) {
  const { table, column } = block?.config || {};
  if (!selected || !table || !column) return null;
  if (selected.table === table) {
    const row = (provider.records(table) || []).find((r) => r.id === selected.rowId);
    const values = row ? cellValues(row[column]) : [];
    return values.length ? values.map(key) : null;
  }
  const col = (provider.columns(table) || []).find((c) => c.id === column);
  return col?.refTable === selected.table ? [key(selected.rowId)] : null;
}

/** Give each following slicer on a page a newly selected row's value; true when a choice changed. */
export function applyFollow(tab, selected, provider) {
  if (!selected || !provider) return false;
  let changed = false;
  const blocks = flattenBlocks(tab?.blocks);
  const row = `${selected.table}#${selected.rowId}`;
  const followers = new Set();
  for (const b of blocks) {
    if (b.type !== 'slicer' || !b.config?.follow || b.config.range) continue;
    const id = slicerKey(b);
    const values = followValues(b, selected, provider);
    if (!values) continue;
    followers.add(id);
    if (followed.get(id) === row) continue;
    followed.set(id, row);
    const before = [...getSelection(id)].join('\n');
    setSelection(id, values);
    if (values.join('\n') !== before) changed = true;
  }
  // Per page, not per slicer: two pages can share one following choice and have filters of their own.
  if (followers.size && lifted.get(tab.id) !== row) {
    lifted.set(tab.id, row);
    if (liftHiding(blocks, followers, selected, provider)) changed = true;
  }
  return changed;
}

// A filter that would hide the row just picked in Grist gives way, since the reader asked to see
// it: cleared, or, where one always keeps a value, moved to the newest value that shows the row.
function liftHiding(blocks, took, selected, provider) {
  const cols = provider.columns(selected.table) || [];
  const row = (provider.records(selected.table) || []).find((r) => r.id === selected.rowId);
  if (!row) return false;
  const shows = (filter) => { const pred = resolveFilter(filter, selected.table, cols, provider); return !pred || pred(row); };
  let changed = false;
  for (const s of blocks) {
    if (s.type !== 'slicer' || !s.config?.table || !s.config.column) continue;
    const id = slicerKey(s);
    if (took.has(id) || !hasSelection(id) || shows(filterOf(s))) continue;
    if (!s.config.required || s.config.range) { clearSelection(id); changed = true; continue; }
    const { table, column } = s.config;
    const order = periodOrder((provider.columns(table) || []).find((c) => c.id === column) || null);
    const fits = slicerOptions(provider, table, column, { limit: Infinity }).sort((a, b) => order(b, a))
      .find((o) => shows({ table, column, values: new Set([o.key]) }));
    if (fits) { setSelection(id, [fits.key]); changed = true; }
  }
  return changed;
}

/**
 * A provider that answers records() through the active slicers and delegates everything else.
 *
 * Built on the prototype chain rather than by copying methods, so a wrapper is a few bytes, is
 * made fresh per block per render, and stays correct if the provider grows a method tomorrow.
 * columns(), tables(), refresh() and the rest fall straight through to the real one.
 */
export function filteredProvider(base, slicers) {
  if (!slicers?.length) return base;
  const wrap = Object.create(base);
  wrap.baseProvider = base;
  wrap.records = (table) => {
    const rows = base.records(table) || [];
    const cols = base.columns(table) || [];
    const preds = slicers.map((s) => resolveFilter(s, table, cols, base)).filter(Boolean);
    return preds.length ? rows.filter((r) => preds.every((p) => p(r))) : rows;
  };
  return wrap;
}

/**
 * Which blocks on a tab a slicer would reach under the automatic rules — for the editor, so the
 * author can see the answer to "what does this filter?" before a reader ever asks it.
 */
export function affectedBlocks(slicerBlock, tab, base) {
  const c = slicerBlock.config || {};
  if (!c.table || !c.column) return [];
  // Any non-empty selection resolves the same set of tables; the value is not what decides reach.
  const probe = { table: c.table, column: c.column, values: new Set([' ']) };
  const out = [];
  for (const b of flattenBlocks(tab?.blocks)) {
    if (b.id === slicerBlock.id || b.type === 'slicer') continue;
    const t = b.config?.table;
    if (!t) continue;
    if (resolveFilter(probe, t, base.columns(t) || [], base)) out.push(b);
  }
  return out;
}

/**
 * A block just added to a page joins every slicer there that picks its blocks by hand (What it
 * filters, Choose) and would reach it. Choose stores the blocks that existed when it was set, so
 * a chart added afterwards was quietly left out: a Year slicer set to skip one monthly chart
 * stopped filtering every chart added after it, and the page showed this year's cards over
 * all-time charts (found building the Glutbohne case study, 3.10.4). Leaving one block out is
 * why anyone chooses; a new block is meant to follow the page, and can be unticked like any other.
 * Only for new blocks: one unticked on purpose and edited later stays out. Returns the slicers
 * that changed.
 */
export function joinChosenSlicers(block, tab, base) {
  if (!block || block.type === 'slicer') return [];
  const changed = [];
  for (const s of flattenBlocks(tab?.blocks)) {
    if (s.type !== 'slicer' || !Array.isArray(s.config?.targets)) continue;
    const add = affectedBlocks(s, { blocks: [block] }, base).map((b) => b.id).filter((id) => !s.config.targets.includes(id));
    if (!add.length) continue;
    s.config.targets = [...s.config.targets, ...add];
    changed.push(s);
  }
  return changed;
}

/**
 * The choices a slicer offers: each distinct value in its column, with a label and a count, from
 * the UNFILTERED table so the menu never shrinks to only what is already picked.
 */
// `keep` names values that must be offered whatever happens: the current selection. A picked value
// below the cut-off is added back with its real count; one that is not in the data at all (a
// default for last year's cohort, a reader's remembered choice after the rows changed, the same
// block id remembered from another document) comes back with a count of 0 and `missing` set. It
// still filters the page, so it has to stay visible and untickable: without this the page opened
// on "0 of 48 rows" with no chip lit and nothing to untick but Clear.
export function slicerOptions(base, table, column, { limit = 200, keep = null } = {}) {
  const col = (base.columns(table) || []).find((c) => c.id === column) || null;
  const counts = new Map();   // key -> { value, label, count }
  // 0 is Grist's empty reference and must not become a chip labelled "0". Only for references:
  // on a numeric column 0 is a perfectly real value that someone may well want to filter to.
  const skipZero = isRef(col);
  for (const row of base.records(table) || []) {
    for (const v of cellValues(row[column])) {
      if (skipZero && v === 0) continue;
      const k = key(v);
      const cur = counts.get(k);
      if (cur) cur.count++;
      else counts.set(k, { value: v, key: k, label: col ? formatCategory(v, col) || k : k, count: 1 });
    }
  }
  const shown = [...counts.values()]
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, undefined, { numeric: true }))
    .slice(0, limit);
  if (!keep) return shown;
  const have = new Set(shown.map((o) => o.key));
  for (const k of keep) {
    const kk = key(k);
    if (have.has(kk)) continue;
    have.add(kk);
    const found = counts.get(kk);
    if (found) { shown.push(found); continue; }
    // Keys are strings; a reference was picked by its row id, so give the formatter a number back.
    const value = isRef(col) && /^\d+$/.test(kk) ? Number(kk) : kk;
    shown.push({ value, key: kk, label: (col ? formatCategory(value, col) : '') || kk, count: 0, missing: true });
  }
  return shown;
}

/**
 * Every value an author can pick in a block's editor ("Rows to use", "Copies to show"), in an order
 * worth reading: a Choice column's own list, numbers by value, the rest by name. Both values of a
 * toggle and every entry of a Choice list are offered before any row holds them (marked `missing`).
 * `refs` offers every row a Reference column can point at, since a split makes a copy of each.
 */
export function columnChoices(base, table, column, { keep = [], refs = false } = {}) {
  const col = (base.columns(table) || []).find((c) => c.id === column) || null;
  const bool = /^Bool/i.test(String(col?.type || ''));
  const list = Array.isArray(col?.widgetOptions?.choices) ? col.widgetOptions.choices.map(String) : [];
  const listed = bool ? ['false', 'true'] : refs && isRef(col) ? (base.records(col.refTable) || []).map((r) => r.id) : list;
  const place = new Map(list.map((c, i) => [c, i]));
  const after = bool ? (a, b) => (a.key < b.key ? -1 : 1) : periodOrder(col);
  return slicerOptions(base, table, column, { limit: Infinity, keep: [...listed, ...keep] })
    .sort((a, b) => (place.get(a.key) ?? place.size) - (place.get(b.key) ?? place.size) || after(a, b));
}
