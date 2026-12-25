// Rows to use: a block's own filter (3.23.0).
//
// Asked for on GitHub (issue 15): a Stat card with the sales of promo days, and nothing else. A
// slicer is the wrong tool for that. It belongs to the reader, it shows on the page, and it narrows
// every block it reaches. This one is the author's: saved with the block, and only that block reads
// fewer rows. The page's slicers and a split still apply on top.
//
//   config.only = { column, is: 'one' | 'none' | 'between', values: [...] }
//
//   one       rows whose cell holds one of the values (a list cell: any of them)
//   none      all the others, rows with an empty cell included
//   between   values holds a single "from..to", as a slicer's range does; either end may be empty
//
// With nothing picked every row counts. A column the table no longer has leaves no rows at all: a
// card called "Promo days" must not turn into every sale because the column was renamed in Grist.

import { resolveFilter } from './slicer.js';

/** The blocks that draw the rows of one table, and so can keep to some of them. */
export const FILTERABLE = new Set(['chart', 'stat', 'progress', 'breakdown', 'livetable', 'map', 'calendar', 'free']);

/** The filter a block carries, normalised, or null when it uses every row. */
export function onlyOf(block) {
  const o = block?.config?.only;
  if (!o?.column || !FILTERABLE.has(block.type)) return null;
  const values = (Array.isArray(o.values) ? o.values : []).map(String).filter((v) => v !== '');
  if (!values.length) return null;
  return { column: String(o.column), is: o.is === 'none' || o.is === 'between' ? o.is : 'one', values: new Set(values) };
}

/** `provider` with the block's own table narrowed to the rows it keeps. Any other table is read whole. */
export function ownRows(block, provider, table = block?.config?.table) {
  const own = onlyOf(block);
  if (!own || !table || !provider) return provider;
  const cols = provider.columns(table) || [];
  const hit = cols.some((c) => c.id === own.column)
    ? resolveFilter({ table, column: own.column, values: own.values, range: own.is === 'between' }, table, cols, provider) : null;
  const keep = !hit ? () => false : own.is === 'none' ? (r) => !hit(r) : hit;
  const wrap = Object.create(provider);
  wrap.baseProvider = provider;
  wrap.records = (t) => {
    const rows = provider.records(t) || [];
    return (t || provider.defaultTable?.()) === table ? rows.filter(keep) : rows;
  };
  return wrap;
}
