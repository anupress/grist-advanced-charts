// Split: one copy of a block per value of a column — small multiples.
//
// Asked for on the Grist community forum by a business that budgets per project ledger: fifteen
// to thirty ledgers, each wanting its own small chart of planned against actual, sliceable by
// year. One chart of thirty ledgers is a wall, slicing down to one loses the comparison, and
// thirty blocks built by hand is the thing a dashboard tool exists to spare you. So a Chart, a
// Stat card or a Progress bar can be split by a column: the block draws one copy per value, each
// reading only its own rows, in the width the author picks, and the page's slicers apply before
// the split, so a Year slicer narrows every copy at once.
//
// Built on the one fact slicers rest on too: every block reads its rows through
// ctx.provider.records(table). A copy is the block again with a provider narrowed to one value,
// through the same filteredProvider a slicer uses, and the renderers never learn the word split.
//
// A Reference column makes one copy per row of the table it points at, in that table's own order
// of names: a ledger with no invoices this year still appears when empty copies are shown, which
// is the whole point of a budget overview.

import { formatCategory } from '../util.js';
import { filteredProvider } from './slicer.js';

/** The block types that can be split: the three that draw one figure or one chart from a table. */
export const SPLITTABLE = new Set(['chart', 'progress', 'stat']);
/** More copies than this and the page is a spreadsheet; the editor clamps to it. */
export const SPLIT_MAX = 100;
export const SPLIT_DEFAULT = { span: 3, limit: 30 };
const SPANS = new Set([3, 4, 6, 8, 12]);

/**
 * The split a block asks for, normalised, or null when it does not split.
 *
 * Empty copies are hidden for a chart (an empty chart says nothing) and shown for a stat card or
 * a progress bar (a ledger with nothing spent is a fact worth a card), unless the author chose.
 */
export function splitOf(block) {
  const s = block?.config?.split;
  if (!s || !s.column || !SPLITTABLE.has(block.type)) return null;
  const span = SPANS.has(Number(s.span)) ? Number(s.span) : SPLIT_DEFAULT.span;
  const limit = Math.min(SPLIT_MAX, Math.max(1, Number(s.limit) || SPLIT_DEFAULT.limit));
  const empty = s.empty === 'show' || s.empty === 'hide' ? s.empty : (block.type === 'chart' ? 'hide' : 'show');
  return { column: String(s.column), span, limit, empty };
}

/** The provider under every slicer wrapper: the document whole, for the list of values. */
export function rootProvider(p) {
  let r = p;
  while (r && r.baseProvider) r = r.baseProvider;
  return r;
}

// Grist's list tuple ['L', a, b] is any-of; a scalar is itself.
const cellValues = (v) => {
  if (v == null || v === '') return [];
  if (Array.isArray(v)) return (v[0] === 'L' ? v.slice(1) : v).filter((x) => x != null && x !== '');
  return [v];
};
const alpha = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });

/**
 * The values a block splits into: { key, value, label }, A to Z by label, capped.
 *
 * For a Reference column, the rows of the table it points at — every one, whether or not a row of
 * the block's table points at it. Otherwise the distinct values present in the block's table, read
 * whole: the page's slicers decide what each copy shows, never whether it exists, so a copy does not
 * vanish and reappear as a reader clicks chips.
 */
export function splitValues(block, provider) {
  const s = splitOf(block);
  const table = block.config?.table;
  if (!s || !table || !provider) return [];
  const base = rootProvider(provider);
  const col = (base.columns(table) || []).find((c) => c.id === s.column);
  if (!col) return [];
  const label = (v) => formatCategory(v, col) || String(v);
  const out = [];
  const refRows = col.refTable ? (base.records(col.refTable) || []) : [];
  if (refRows.length) {
    for (const row of refRows) out.push({ key: String(row.id), value: row.id, label: label(row.id) });
  } else {
    const seen = new Set();
    for (const row of base.records(table) || []) {
      for (const v of cellValues(row[s.column])) {
        if (col.refTable && v === 0) continue;   // Grist's empty reference
        const k = String(v);
        if (seen.has(k)) continue;
        seen.add(k);
        out.push({ key: k, value: v, label: label(v) });
      }
    }
  }
  return out.sort((a, b) => alpha(a.label, b.label)).slice(0, s.limit);
}

/**
 * The copies: for each value, the block again — its id suffixed, titled by the value, the split
 * taken off so a copy never splits again — with a provider narrowed to that value on top of
 * whatever the page's slicers already did. Each carries its rows, so a renderer can say "no data"
 * and the split can drop the copy when its empty copies are hidden.
 *
 * `splitRef` names the row a copy stands for when the split column is a Reference, so a progress
 * bar can take its target from that row (the ledger's own Budget).
 */
export function splitCopies(block, ctx) {
  const s = splitOf(block);
  const table = block.config?.table;
  if (!s || !table || !ctx?.provider) return [];
  const col = (rootProvider(ctx.provider).columns(table) || []).find((c) => c.id === s.column);
  return splitValues(block, ctx.provider).map((v) => {
    const copy = { ...block, id: `${block.id}~${v.key}`, config: { ...block.config } };
    delete copy.config.split;
    if (block.type === 'stat') copy.config.label = v.label; else copy.config.title = v.label;
    if (col?.refTable) copy.config.splitRef = { table: col.refTable, id: v.value };
    const provider = filteredProvider(ctx.provider, [{ id: `${block.id}~split`, table, column: s.column, values: new Set([v.key]) }]);
    const rows = provider.records(table) || [];
    return { ...v, block: copy, ctx: { ...ctx, provider }, rows };
  }).filter((c) => s.empty === 'show' || c.rows.length > 0);
}
