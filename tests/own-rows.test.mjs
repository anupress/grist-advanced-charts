// Rows to use: a block's own filter (3.23.0, GitHub issue 15).
//
// A shop wanted a Stat card with the sales of promo days only. The rules under test: which rows each
// kind of filter keeps, that nothing picked means every row, that a column gone from the table means
// none, that only the block's own table is narrowed, and that slicers and a split still apply on top.

import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve as _resolve } from 'node:path';
import { readFileSync } from 'node:fs';

const ROOT = _resolve(dirname(fileURLToPath(import.meta.url)), '..');
const R = (p) => pathToFileURL(_resolve(ROOT, p)).href;
globalThis.location = { search: '?language=en' };
const { conditionsOf, conditionList, joinConditions, movesWithToday, ownRows, FILTERABLE } = await import(R('src/data/own-rows.js'));
const { filteredProvider, columnChoices } = await import(R('src/data/slicer.js'));
const { splitValues, splitCopies } = await import(R('src/data/split.js'));
const { adaptConfigToTable } = await import(R('src/data/provider.js'));

let pass = 0, fail = 0;
const eq = (name, got, want) => {
  if (JSON.stringify(got) === JSON.stringify(want)) pass++;
  else { fail++; console.log(`  FAIL ${name}\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`); }
};
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log(`  FAIL ${name}`); } };

const TABLES = {
  Shops: { columns: [{ id: 'Name', type: 'Text' }], records: [{ id: 1, Name: 'Harbour' }, { id: 2, Name: 'Station' }, { id: 3, Name: 'Airport' }] },
  Sales: {
    columns: [
      { id: 'Day', type: 'Date' }, { id: 'Amount', type: 'Numeric' }, { id: 'Promo', type: 'Bool' },
      { id: 'Region', type: 'Choice', widgetOptions: { choices: ['North', 'South', 'East', 'West'] } },
      { id: 'Tags', type: 'ChoiceList' },
      { id: 'Shop', type: 'Ref:Shops', refTable: 'Shops', refVisibleCol: 'Name', refLabels: { 1: 'Harbour', 2: 'Station', 3: 'Airport' } },
    ],
    records: [
      { id: 1, Day: '2026-05-30', Amount: 100, Promo: false, Region: 'South', Tags: ['new'], Shop: 1 },
      { id: 2, Day: '2026-06-01', Amount: 250, Promo: true, Region: 'North', Tags: ['new', 'web'], Shop: 2 },
      { id: 3, Day: '2026-06-02', Amount: 40, Promo: false, Region: 'East', Tags: [], Shop: 1 },
      { id: 4, Day: '2026-06-30', Amount: 600, Promo: true, Region: 'North', Tags: ['web'], Shop: 0 },
      { id: 5, Day: null, Amount: null, Promo: false, Region: '', Tags: null, Shop: 2 },
    ],
  },
};
const provider = {
  columns: (t) => TABLES[t || 'Sales']?.columns || [], records: (t) => TABLES[t || 'Sales']?.records || [],
  tables: () => Object.keys(TABLES).map((id) => ({ id })), defaultTable: () => 'Sales',
};
const block = (only, type = 'stat', extra = {}) => ({ id: 'b', type, config: { table: 'Sales', column: 'Amount', ...extra, only } });
const kept = (only, type) => ownRows(block(only, type), provider).records('Sales').map((r) => r.id);

// ---- which rows ------------------------------------------------------------------------------------
eq('a toggle: promo days only', kept({ column: 'Promo', is: 'one', values: ['true'] }), [2, 4]);
eq('several values: any of them', kept({ column: 'Region', is: 'one', values: ['North', 'East'] }), [2, 3, 4]);
eq('all but some: rows with no value stay', kept({ column: 'Region', is: 'none', values: ['North'] }), [1, 3, 5]);
eq('a list column: rows holding one of the values', kept({ column: 'Tags', is: 'one', values: ['web'] }), [2, 4]);
eq('a reference: by the row it points at', kept({ column: 'Shop', is: 'one', values: ['1'] }), [1, 3]);
eq('a range of dates, both ends included', kept({ column: 'Day', is: 'between', values: ['2026-06-01..2026-06-30'] }), [2, 3, 4]);
eq('open at the start', kept({ column: 'Day', is: 'between', values: ['..2026-06-01'] }), [1, 2]);
eq('a range of numbers', kept({ column: 'Amount', is: 'between', values: ['100..250'] }), [1, 2]);
eq('open at the end', kept({ column: 'Amount', is: 'between', values: ['250..'] }), [2, 4]);

// ---- when it does nothing, and when it keeps nothing -----------------------------------------------
ok('no filter hands back the very same provider', ownRows(block(undefined), provider) === provider);
ok('nothing picked yet: every row', ownRows(block({ column: 'Promo', is: 'one', values: [] }), provider) === provider);
ok('no column yet: every row', ownRows(block({ column: '', is: 'one', values: ['x'] }), provider) === provider);
eq('a column the table no longer has: no rows, not all of them', kept({ column: 'Gone', is: 'one', values: ['true'] }), []);
eq('...whichever way it was asked', [kept({ column: 'Gone', is: 'none', values: ['true'] }), kept({ column: 'Gone', is: 'between', values: ['1..2'] })], [[], []]);
eq('a filter written by hand in an unknown way reads as "one of"', conditionsOf(block({ column: 'Promo', is: 'like', values: ['true'] }))[0].is, 'one');
ok('a text block has no rows to keep', conditionsOf(block({ column: 'Promo', is: 'one', values: ['true'] }, 'text')).length === 0);
eq('the blocks that draw one table', [...FILTERABLE].sort(), ['breakdown', 'calendar', 'chart', 'free', 'livetable', 'map', 'progress', 'stat']);
ok('no provider, no fuss', ownRows(block({ column: 'Promo', is: 'one', values: ['true'] }), undefined) === undefined);

// ---- several conditions, and dates that move with the calendar (3.26.0) ----------------------------
{
  const own = (only, today, type = 'stat') => ownRows(block(only, type), provider, 'Sales', today);
  const ids = (only, today) => own(only, today).records('Sales').map((r) => r.id);
  const promo = { column: 'Promo', is: 'one', values: ['true'] };
  eq('a row meets every condition', ids({ ...promo, and: [{ column: 'Amount', is: 'between', values: ['300..'] }] }), [4]);
  eq('an unfinished one counts as none', ids({ ...promo, and: [{ column: 'Amount', is: 'between', values: [] }, { column: '', is: 'one', values: [] }] }), [2, 4]);
  eq('...the first one too', ids({ column: 'Region', is: 'one', values: [], and: [promo] }), [2, 4]);
  eq('one on a column that is gone leaves nothing', ids({ ...promo, and: [{ column: 'Gone', is: 'filled' }] }), []);
  eq('empty and filled in: a date', [ids({ column: 'Day', is: 'empty' }), ids({ column: 'Day', is: 'filled' })], [[5], [1, 2, 3, 4]]);
  eq('...a text, a list, a reference', ['Region', 'Tags', 'Shop'].map((column) => ids({ column, is: 'empty' })), [[5], [3, 5], [4]]);
  eq('a 0 in a number column is not empty', ownRows({ type: 'stat', config: { table: 'T', only: { column: 'N', is: 'filled' } } },
    { columns: () => [{ id: 'N', type: 'Numeric' }], records: () => [{ id: 1, N: 0 }, { id: 2, N: null }] }).records('T').map((r) => r.id), [1]);
  eq('this month, by the day it is', [ids({ column: 'Day', is: 'period', values: ['month'] }, '2026-06-12'), ids({ column: 'Day', is: 'period', values: ['month'] }, '2026-05-31')], [[2, 3, 4], [1]]);
  eq('the last 30 days, and more than 30 days ago', [ids({ column: 'Day', is: 'period', values: ['last', '30'] }, '2026-06-30'), ids({ column: 'Day', is: 'period', values: ['older', '30'] }, '2026-06-30')], [[2, 3, 4], [1]]);
  eq('overdue: due before today and not paid', ids({ column: 'Day', is: 'period', values: ['past'], and: [{ column: 'Tags', is: 'empty' }] }, '2026-06-15'), [3]);
  eq('a period nobody knows keeps nothing', ids({ column: 'Day', is: 'period', values: ['fortnight'] }, '2026-06-15'), []);
  ok('a plain filter does not move', !movesWithToday(block(promo)) && !own(promo).before);
  ok('a period does, wherever it stands', movesWithToday(block({ ...promo, and: [{ column: 'Day', is: 'period', values: ['month'] }] })));

  // The month before, for a number card: the same days of it while this one is running.
  const june = own({ column: 'Day', is: 'period', values: ['month'] }, '2026-06-30');
  const before = (p) => p.before((days) => ({ ids: p.records('Sales').map((r) => r.id), ...days }));
  eq('the rows of the month before, and its days', before(june), { ids: [1], now: { from: '2026-06-01', to: '2026-06-30' }, then: { from: '2026-05-01', to: '2026-05-30' } });
  eq('afterwards it reads this month again', june.records('Sales').map((r) => r.id), [2, 3, 4]);
  eq('with days still to come in it, the whole month before', before(own({ column: 'Day', is: 'period', values: ['month'] }, '2026-06-12')).then, { from: '2026-05-01', to: '2026-05-31' });
  eq('a running month without them, the same days', before(own({ column: 'Day', is: 'period', values: ['month'] }, '2026-07-10')), { ids: [2, 3], now: { from: '2026-07-01', to: '2026-07-10' }, then: { from: '2026-06-01', to: '2026-06-10' } });
  eq('the other conditions stay', before(own({ column: 'Day', is: 'period', values: ['month'], and: [promo] }, '2026-06-30')).ids, []);
  const copy = filteredProvider(june, [{ id: 's', table: 'Sales', column: 'Shop', values: new Set(['1']) }]);
  eq('a copy of a split reads its own earlier rows', [copy.records('Sales').map((r) => r.id), before(copy).ids], [[3], [1]]);
  ok('"before today" has nothing to be compared with', !own({ column: 'Day', is: 'period', values: ['past'] }, '2026-06-30').before);

  eq('the list and back', joinConditions(conditionList({ ...promo, and: [{ column: 'Day', is: 'empty' }] })), { ...promo, and: [{ column: 'Day', is: 'empty' }] });
  eq('one alone has no list behind it, none is nothing', [joinConditions([promo]), joinConditions([])], [promo, undefined]);
}

// ---- only its own table, and under everything else ------------------------------------------------
{
  const own = ownRows(block({ column: 'Promo', is: 'one', values: ['true'] }), provider);
  eq('another table is read whole', own.records('Shops').length, 3);
  eq('asked without a name, the default table is this one', own.records().map((r) => r.id), [2, 4]);
  eq('columns come straight through', own.columns('Sales').length, 6);
  ok('the provider under it can be found', own.baseProvider === provider);
  const north = filteredProvider(own, [{ id: 's', table: 'Sales', column: 'Region', values: new Set(['East', 'North']) }]);
  eq('a slicer narrows what is left', north.records('Sales').map((r) => r.id), [2, 4]);
  const june = filteredProvider(provider, [{ id: 's', table: 'Sales', column: 'Day', range: true, values: new Set(['2026-06-02..']) }]);
  eq('and the other way round', ownRows(block({ column: 'Promo', is: 'one', values: ['true'] }), june).records('Sales').map((r) => r.id), [4]);
}

// ---- with a split -----------------------------------------------------------------------------------
{
  const by = (column, only, type = 'stat') => block(only, type, { split: { column } });
  eq('copies are made of the rows kept', splitValues(by('Region', { column: 'Promo', is: 'one', values: ['true'] }), provider).map((v) => v.label), ['North']);
  eq('a Reference offers every row it can point at, whatever the filter', splitValues(by('Shop', { column: 'Promo', is: 'one', values: ['true'] }), provider).map((v) => v.label), ['Airport', 'Harbour', 'Station']);
  eq('unless the filter is on that very column', splitValues(by('Shop', { column: 'Shop', is: 'one', values: ['1'] }), provider).map((v) => v.label), ['Harbour']);
  eq('...or leaves some out', splitValues(by('Shop', { column: 'Shop', is: 'none', values: ['1'] }), provider).map((v) => v.label), ['Airport', 'Station']);
  const b = by('Region', { column: 'Amount', is: 'between', values: ['100..'] });
  const copies = splitCopies(b, { provider: ownRows(b, provider), config: {} });
  eq('each copy holds its own rows of those', copies.map((c) => `${c.label}:${c.rows.map((r) => r.id)}`), ['North:2,4', 'South:1']);
}

// ---- what the editor offers -------------------------------------------------------------------------
{
  const keys = (column, o) => columnChoices(provider, 'Sales', column, o).map((x) => x.key + (x.missing ? '?' : ''));
  eq('a toggle: No, then Yes', keys('Promo'), ['false', 'true']);
  eq('a Choice column in its own order, an unused choice marked', keys('Region'), ['North', 'South', 'East', 'West?']);
  eq('numbers by value', keys('Amount'), ['40', '100', '250', '600']);
  eq('a value picked earlier and gone since is still there to untick', keys('Amount', { keep: ['999'] }), ['40', '100', '250', '600', '999?']);
  eq('a reference by name', columnChoices(provider, 'Sales', 'Shop').map((x) => x.label), ['Harbour', 'Station']);
  eq('with every row it can point at, for a split', columnChoices(provider, 'Sales', 'Shop', { refs: true }).map((x) => x.label), ['Airport', 'Harbour', 'Station']);
}

// ---- a template moved to another table ----------------------------------------------------------------
{
  const site = (only) => ({ dataTable: 'Old', tabs: [{ id: 't', blocks: [{ id: 'x', type: 'stat', config: { table: 'Old', column: 'Amount', agg: 'sum', only } }] }] });
  const after = (only) => (adaptConfigToTable(site(only), provider)?.tabs || [])[0]?.blocks[0].config.only;
  eq('a filter on a column the table lacks goes', after({ column: 'Gone', is: 'one', values: ['x'] }), undefined);
  eq('one it has stays', after({ column: 'Promo', is: 'one', values: ['true'] }), { column: 'Promo', is: 'one', values: ['true'] });
  eq('of several, those it has stay', after({ column: 'Gone', is: 'empty', values: [], and: [{ column: 'Promo', is: 'one', values: ['true'] }] }), { column: 'Promo', is: 'one', values: ['true'] });
}

// ---- wired in ------------------------------------------------------------------------------------------
{
  const read = (p) => readFileSync(_resolve(ROOT, p), 'utf8');
  const blocks = read('src/render/blocks.js');
  ok('every way of drawing a block goes through it', /export function renderBlock\(block, page\) \{[\s\S]{0,260}const own = ownRows\(block, page\.provider, /.test(blocks));
  const editor = read('src/builder/block-editor.js');
  eq('the seven editors offer it, the map in both its modes', (editor.match(/^\s+rowsFields\(wb, provider, refreshPreview\),$/gm) || []).length, 8);
  ok('and so does the label editor', /rowsFields\(wb, provider, refreshPreview\)\] : \[\]\)/.test(editor));
  ok('the chart editor\'s preview uses the same rows', /renderChart\(previewChart, wb, \{ rows: ownRows\(wb, provider\)\.records\(table\)/.test(editor));
  ok('the calendar\'s refresh reads back through the slicers and the filter', /await s\.ctx\.provider\.refresh\(s\.table\); s\.setRows\(s\.ctx\.provider\.records\(s\.table\) \|\| \[\]\);/.test(read('src/render/calendar.js')));
}

console.log(`own-rows: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
