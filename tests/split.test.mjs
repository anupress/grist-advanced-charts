// Split: one copy of a block per value of a column (3.11.0).
//
// From the Grist community forum: a business budgets per project ledger and wants a small chart
// per ledger, planned against actual, sliceable by year. The document here is the shape Invoice
// Studio leaves behind — Invoices with a Ledger reference, a Year, a Total — plus the Ledger table
// with each ledger's Budget. Every rule in data/split.js is exercised: which values make copies,
// in what order, how a copy's rows are narrowed, how the page's slicers and the split compose, and
// what a progress bar reads as its target.

import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve as _resolve } from 'node:path';
import { readFileSync } from 'node:fs';

const ROOT = _resolve(dirname(fileURLToPath(import.meta.url)), '..');
const R = (p) => pathToFileURL(_resolve(ROOT, p)).href;
const S = await import(R('src/data/split.js'));
const { filteredProvider } = await import(R('src/data/slicer.js'));

let pass = 0, fail = 0;
const eq = (name, got, want) => {
  if (JSON.stringify(got) === JSON.stringify(want)) pass++;
  else { fail++; console.log(`  FAIL ${name}\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`); }
};
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log(`  FAIL ${name}`); } };

// ---- the document -----------------------------------------------------------------------------
const ledgerLabels = { 1: 'Project Alpha', 2: 'Project Beta', 3: 'Project Gamma' };
const TABLES = {
  Ledger: {
    columns: [{ id: 'Name', type: 'Text' }, { id: 'Budget', type: 'Numeric' }],
    records: [
      { id: 1, Name: 'Project Alpha', Budget: 20000 },
      { id: 2, Name: 'Project Beta', Budget: 15000 },
      { id: 3, Name: 'Project Gamma', Budget: 5000 },
    ],
  },
  Invoices: {
    columns: [
      { id: 'Number', type: 'Text' },
      { id: 'Ledger', type: 'Ref:Ledger', refTable: 'Ledger', refVisibleCol: 'Name', refLabels: ledgerLabels },
      { id: 'Year', type: 'Int' },
      { id: 'Status', type: 'Choice' },
      { id: 'Total', type: 'Numeric' },
      { id: 'Budget', type: 'Numeric' },   // $Ledger.Budget, looked up onto every invoice
    ],
    records: [
      { id: 10, Number: 'RE-4710-001', Ledger: 1, Year: 2026, Status: 'Paid', Total: 1080, Budget: 20000 },
      { id: 11, Number: 'RE-4710-002', Ledger: 1, Year: 2026, Status: 'Sent', Total: 960, Budget: 20000 },
      { id: 12, Number: 'RE-4720-001', Ledger: 2, Year: 2026, Status: 'Paid', Total: 1440, Budget: 15000 },
      { id: 13, Number: 'RE-4720-000', Ledger: 2, Year: 2025, Status: 'Paid', Total: 500, Budget: 15000 },
      { id: 14, Number: 'RE-0000-001', Ledger: 0, Year: 2026, Status: 'Draft', Total: 300, Budget: 0 },
    ],
  },
};
const provider = {
  columns: (t) => TABLES[t]?.columns || [],
  records: (t) => TABLES[t]?.records || [],
  tables: () => Object.keys(TABLES).map((id) => ({ id })),
};
const block = (type, split, extra = {}) => ({ id: 'b1', type, span: 4, config: { table: 'Invoices', title: 'Spent', label: 'Spent', ...extra, split } });

// ---- what a split is -----------------------------------------------------------------------------
{
  eq('no split', S.splitOf(block('chart', undefined)), null);
  eq('a text block never splits', S.splitOf({ type: 'text', config: { split: { column: 'X' } } }), null);
  eq('a chart hides its empty copies by default', S.splitOf(block('chart', { column: 'Ledger' })), { column: 'Ledger', span: 3, limit: 30, empty: 'hide' });
  eq('a progress bar shows them', S.splitOf(block('progress', { column: 'Ledger' })).empty, 'show');
  eq('and so does a stat card', S.splitOf(block('stat', { column: 'Ledger' })).empty, 'show');
  eq('the author can choose', S.splitOf(block('chart', { column: 'Ledger', empty: 'show' })).empty, 'show');
  eq('a bad width falls back', S.splitOf(block('chart', { column: 'Ledger', span: 5 })).span, 3);
  eq('a good width is kept', S.splitOf(block('chart', { column: 'Ledger', span: 6 })).span, 6);
  eq('the limit is clamped', [S.splitOf(block('chart', { column: 'Ledger', limit: 500 })).limit, S.splitOf(block('chart', { column: 'Ledger', limit: 0 })).limit], [100, 30]);
}

// ---- which values make copies ------------------------------------------------------------------
{
  const byLedger = S.splitValues(block('progress', { column: 'Ledger' }), provider);
  eq('a Reference: one per row of the table it points at, A to Z, Gamma included', byLedger.map((v) => v.label), ['Project Alpha', 'Project Beta', 'Project Gamma']);
  eq('keyed by row id', byLedger.map((v) => [v.key, v.value]), [['1', 1], ['2', 2], ['3', 3]]);
  eq('a number column: its distinct values', S.splitValues(block('chart', { column: 'Year' }), provider).map((v) => v.label), ['2025', '2026']);
  eq('a choice column, A to Z', S.splitValues(block('chart', { column: 'Status' }), provider).map((v) => v.label), ['Draft', 'Paid', 'Sent']);
  eq('capped', S.splitValues(block('chart', { column: 'Status', limit: 2 }), provider).map((v) => v.label), ['Draft', 'Paid']);
  eq('a column the table lacks', S.splitValues(block('chart', { column: 'Nope' }), provider), []);
  eq('no table, no values', S.splitValues({ id: 'x', type: 'chart', config: { split: { column: 'Ledger' } } }, provider), []);
}

// ---- the copies ---------------------------------------------------------------------------------
{
  const ctx = { provider, config: {} };
  const copies = S.splitCopies(block('progress', { column: 'Ledger' }), ctx);
  eq('a progress bar: three copies, the empty ledger among them', copies.map((c) => c.label), ['Project Alpha', 'Project Beta', 'Project Gamma']);
  eq('each reads only its own rows', copies.map((c) => c.rows.map((r) => r.Number)), [['RE-4710-001', 'RE-4710-002'], ['RE-4720-001', 'RE-4720-000'], []]);
  eq('an invoice with no ledger belongs to no copy', copies.flatMap((c) => c.rows).some((r) => r.Number === 'RE-0000-001'), false);
  eq('a copy has its own id', copies.map((c) => c.block.id), ['b1~1', 'b1~2', 'b1~3']);
  eq('and is titled by its value', copies.map((c) => c.block.config.title), ['Project Alpha', 'Project Beta', 'Project Gamma']);
  eq('a copy never splits again', copies.map((c) => S.splitOf(c.block)), [null, null, null]);
  eq('a copy knows the row it stands for', copies[0].block.config.splitRef, { table: 'Ledger', id: 1 });
  eq('the original block is untouched', block('progress', { column: 'Ledger' }).config.split, { column: 'Ledger' });

  const chart = S.splitCopies(block('chart', { column: 'Ledger' }), ctx);
  eq('a chart drops the empty copy', chart.map((c) => c.label), ['Project Alpha', 'Project Beta']);
  eq('unless told to show it', S.splitCopies(block('chart', { column: 'Ledger', empty: 'show' }), ctx).length, 3);
  eq('a stat card is labelled by its value', S.splitCopies(block('stat', { column: 'Status' }), ctx).map((c) => c.block.config.label), ['Draft', 'Paid', 'Sent']);
  eq('a value column split has no row to stand for', S.splitCopies(block('stat', { column: 'Status' }), ctx)[0].block.config.splitRef, undefined);
}

// ---- the page's slicers apply first ------------------------------------------------------------
{
  const year2026 = filteredProvider(provider, [{ id: 'yr', table: 'Invoices', column: 'Year', values: new Set(['2026']) }]);
  const ctx = { provider: year2026, config: {} };
  const copies = S.splitCopies(block('progress', { column: 'Ledger' }), ctx);
  eq('the copies are the same three ledgers', copies.map((c) => c.label), ['Project Alpha', 'Project Beta', 'Project Gamma']);
  eq('but each sees only that year', copies.map((c) => c.rows.length), [2, 1, 0]);
  eq('a chart then shows two', S.splitCopies(block('chart', { column: 'Ledger' }), ctx).map((c) => c.label), ['Project Alpha', 'Project Beta']);
  eq('the values are read under the slicer, so 2025 is still a copy of a Year split', S.splitValues(block('chart', { column: 'Year' }), year2026).map((v) => v.label), ['2025', '2026']);
  eq('the root provider is found through the wrappers', S.rootProvider(filteredProvider(year2026, [])) === provider, true);
}

// ---- which copies, in which order, under which name (3.23.0, GitHub issue 15) ---------------------
{
  const labels = (b, p = provider) => S.splitValues(b, p).map((v) => v.label);
  eq('picks are kept in splitOf only when there are some', S.splitOf(block('stat', { column: 'Status', values: [] })), { column: 'Status', span: 3, limit: 30, empty: 'show' });
  eq('...with whether the others follow', S.splitOf(block('stat', { column: 'Status', values: ['Sent'], rest: true })), { column: 'Status', span: 3, limit: 30, empty: 'show', values: ['Sent'], rest: true });
  eq('one picked: only that copy', labels(block('stat', { column: 'Status', values: ['Sent'] })), ['Sent']);
  eq('in the order picked', labels(block('stat', { column: 'Status', values: ['Sent', 'Draft'] })), ['Sent', 'Draft']);
  eq('then the others, A to Z', labels(block('stat', { column: 'Status', values: ['Sent'], rest: true })), ['Sent', 'Draft', 'Paid']);
  eq('"Show at most" never cuts what was picked', labels(block('stat', { column: 'Status', values: ['Sent', 'Paid'], limit: 1 })), ['Sent', 'Paid']);
  eq('it caps the others', labels(block('stat', { column: 'Status', values: ['Sent'], rest: true, limit: 2 })), ['Sent', 'Draft']);
  eq('a picked value no row has yet keeps its place', labels(block('stat', { column: 'Status', values: ['Late', 'Paid'] })), ['Late', 'Paid']);
  eq('a Reference by its rows, in the order picked', labels(block('progress', { column: 'Ledger', values: ['3', '1'] })), ['Project Gamma', 'Project Alpha']);
  eq('a row deleted since has no copy', labels(block('progress', { column: 'Ledger', values: ['9', '1'] })), ['Project Alpha']);

  eq('copies are renamed', labels(block('stat', { column: 'Status', names: { Paid: 'Settled', Draft: 'Not sent' } })), ['Not sent', 'Sent', 'Settled']);
  const twins = S.splitCopies(block('stat', { column: 'Status', names: { Paid: 'Out', Sent: 'Out' } }), { provider, config: {} });
  eq('two named alike share a copy, their rows together', twins.map((c) => `${c.label}:${c.rows.map((r) => r.id)}`), ['Draft:14', 'Out:10,11,12,13']);
  eq('a copy is titled by its new name', twins[1].block.config.label, 'Out');
  eq('ledgers named alike stay apart, each with its own target', S.splitValues(block('progress', { column: 'Ledger', names: { 'Project Alpha': 'X', 'Project Beta': 'X' } }), provider).length, 3);

  // A toggle: titled Yes and No in the reader's language, stored as true and false.
  const DAYS = { columns: [{ id: 'Promo', type: 'Bool' }, { id: 'Weekend', type: 'Bool' }, { id: 'Month', type: 'Text' }, { id: 'N', type: 'Numeric' }],
    records: [{ id: 1, Promo: false, Weekend: false, Month: '1', N: 1 }, { id: 2, Promo: true, Weekend: true, Month: '2', N: 2 }] };
  const days = { columns: () => DAYS.columns, records: () => DAYS.records, tables: () => [{ id: 'Invoices' }] };
  const by = (type, split, extra) => labels(block(type, split, extra), days);
  eq('a toggle still gives No, then Yes', by('stat', { column: 'Promo' }), ['No', 'Yes']);
  eq('the promo days alone', by('stat', { column: 'Promo', values: ['true'], names: { Yes: 'Promo day' } }), ['Promo day']);
  for (const [yes, no] of [['Yes', 'No'], ['ja', 'nein'], ['Oui', 'Non'], ['true', 'false']]) {
    eq(`a toggle named by ${yes} and ${no}`, by('stat', { column: 'Promo', names: { [yes]: 'Promo day', [no]: 'Regular day' } }), ['Promo day', 'Regular day']);
  }
  const names = { Yes: 'Weekend', No: 'Weekday' };
  eq('a chart split by its own second column keeps its names', by('chart', { column: 'Weekend' }, { dims: ['Month', 'Weekend'], labels: names }), ['Weekday', 'Weekend']);
  eq('"Rename copies" goes first', by('chart', { column: 'Weekend', names: { Yes: 'Sat and Sun' } }, { dims: ['Month', 'Weekend'], labels: names }), ['Sat and Sun', 'Weekday']);
  eq('split by a column it does not show, the chart\'s names say nothing', by('chart', { column: 'Promo' }, { dims: ['Month', 'Weekend'], labels: names }), ['No', 'Yes']);
}

// ---- wired in -----------------------------------------------------------------------------------
{
  const blocks = readFileSync(_resolve(ROOT, 'src/render/blocks.js'), 'utf8');
  ok('a split block takes the full row and renders its copies', /if \(splitOf\(block\)\) return finishBlock\(\{ \.\.\.block, span: 12 \}, ctx, renderSplit\(block, ctx\)\);/.test(blocks));
  ok('each copy is rendered by the block\'s own renderer', /renderInner\(cp\.block, cp\.ctx\)/.test(blocks));
  ok('a progress bar can read its target from the row a copy stands for', /c\.targetMode === 'ref' && c\.targetColumn && c\.splitRef/.test(blocks));
  ok('or from a column of its rows', /c\.targetMode === 'data' && c\.targetColumn/.test(blocks) && /c\.targetAgg \|\| 'max'/.test(blocks));
  ok('and formats the figures against that target', /fmtProgress\(n, target,/.test(blocks));
  const editor = readFileSync(_resolve(ROOT, 'src/builder/block-editor.js'), 'utf8');
  eq('the three editors offer the split', (editor.match(/splitFields\(wb, provider, (update|\(\) => \{ buildDyn\(\); refreshPreview\(\); \}), refreshPreview\)/g) || []).length, 3);
  ok('the progress editor offers the target\'s source', /field\(tr\('Target comes from'\), segmented\(/.test(editor));
  ok('a split dropped with the table also drops a target that needed it', /if \(wb\.config\.targetMode === 'ref'\) wb\.config\.targetMode = 'manual';/.test(editor));
  const css = readFileSync(_resolve(ROOT, 'src/styles/site.css'), 'utf8');
  ok('the copies flow in a twelve-column grid', /\.ap-split__grid \{ display: grid; grid-template-columns: repeat\(12, 1fr\)/.test(css));
  ok('and reflow on narrow screens, not on paper', /\.ap-split__cell\[data-span="3"\]:where\(:not\(\.ap-sheet \*\)\), \.ap-split__cell\[data-span="4"\]:where\(:not\(\.ap-sheet \*\)\) \{ grid-column: span 6; \}/.test(css));
  ok('on paper a copy is never narrower than a third of the sheet', /\.ap-sheet \.ap-split__cell\[data-span="3"\] \{ grid-column: span 4; \}/.test(css));
  const printout = readFileSync(_resolve(ROOT, 'src/print/printout.js'), 'utf8');
  ok('a split block takes the whole sheet width unless the printout chose one', /else if \(splitOf\(b\)\) b\.span = 12;/.test(printout));
}

console.log(`split: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
