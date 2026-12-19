// The slicer's resolution rules, against a small relational document of the shape Grist gives us.
//
// Three tables: Clients (Country), Invoices (Client is Ref:Clients, Region is a Choice), Sales
// (Region is a Choice). Every rule in data/slicer.js is exercised, plus the two things that are
// easy to get wrong — that an empty selection filters nothing, and that a table with no relation
// to the slicer is left completely alone.
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve as _resolve } from 'node:path';

const ROOT = _resolve(dirname(fileURLToPath(import.meta.url)), '..');
const R = (p) => pathToFileURL(_resolve(ROOT, p)).href;
const S = await import(R('src/data/slicer.js'));

let pass = 0, fail = 0;
const eq = (name, got, want) => {
  if (JSON.stringify(got) === JSON.stringify(want)) pass++;
  else { fail++; console.log(`  FAIL ${name}\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`); }
};

// ---- a tiny document -------------------------------------------------------------------------
const clientLabels = { 1: 'Harbour Freight', 2: 'Meridian Biotech', 3: 'Cedar Mills' };
const TABLES = {
  Clients: {
    columns: [{ id: 'Name', type: 'Text' }, { id: 'Country', type: 'Choice' }],
    records: [
      { id: 1, Name: 'Harbour Freight', Country: 'UK' },
      { id: 2, Name: 'Meridian Biotech', Country: 'DE' },
      { id: 3, Name: 'Cedar Mills', Country: 'UK' },
    ],
  },
  Invoices: {
    columns: [
      { id: 'Number', type: 'Text' },
      { id: 'Client', type: 'Ref:Clients', refTable: 'Clients', refVisibleCol: 'Name', refLabels: clientLabels },
      { id: 'Region', type: 'Choice' },
      { id: 'Tags', type: 'RefList:Clients', refTable: 'Clients', refVisibleCol: 'Name', refLabels: clientLabels },
      { id: 'Amount', type: 'Numeric' },
    ],
    records: [
      { id: 10, Number: 'INV-1', Client: 1, Region: 'North', Tags: ['L', 1, 2], Amount: 100 },
      { id: 11, Number: 'INV-2', Client: 2, Region: 'South', Tags: ['L', 2], Amount: 200 },
      { id: 12, Number: 'INV-3', Client: 3, Region: 'North', Tags: null, Amount: 300 },
      { id: 13, Number: 'INV-4', Client: 0, Region: 'South', Tags: ['L', 3], Amount: 400 },
    ],
  },
  Sales: {
    columns: [{ id: 'Region', type: 'Choice' }, { id: 'Revenue', type: 'Numeric' }],
    records: [{ id: 1, Region: 'North', Revenue: 5 }, { id: 2, Region: 'South', Revenue: 7 }, { id: 3, Region: 'North', Revenue: 9 }],
  },
  Unrelated: {
    columns: [{ id: 'Thing', type: 'Text' }],
    records: [{ id: 1, Thing: 'a' }, { id: 2, Thing: 'b' }],
  },
};
const base = {
  tables: () => Object.keys(TABLES).map((id) => ({ id, label: id })),
  columns: (t) => TABLES[t]?.columns || [],
  records: (t) => TABLES[t]?.records || [],
  defaultTable: () => 'Sales',
  isLive: false,
};
const ids = (rows) => rows.map((r) => r.id);
const sl = (table, column, ...values) => ({ table, column, values: new Set(values.map(String)) });

// ---- rule 1: same table ----------------------------------------------------------------------
console.log('rule 1 — same table');
let p = S.resolveFilter(sl('Sales', 'Region', 'North'), 'Sales', base.columns('Sales'), base);
eq('Region=North on Sales keeps the North rows', ids(base.records('Sales').filter(p)), [1, 3]);
p = S.resolveFilter(sl('Sales', 'Region', 'North', 'South'), 'Sales', base.columns('Sales'), base);
eq('two values are OR', ids(base.records('Sales').filter(p)), [1, 2, 3]);

// ---- rule 2: same column id elsewhere ----------------------------------------------------------
console.log('rule 2 — same column name on another table');
p = S.resolveFilter(sl('Sales', 'Region', 'South'), 'Invoices', base.columns('Invoices'), base);
eq('a Region slicer on Sales narrows Invoices by their own Region', ids(base.records('Invoices').filter(p)), [11, 13]);

// ---- rule 3: slicer column is a reference ------------------------------------------------------
console.log('rule 3 — slicer on a reference column');
p = S.resolveFilter(sl('Invoices', 'Client', 2), 'Clients', base.columns('Clients'), base);
eq('picking a client narrows the Clients table to that row', ids(base.records('Clients').filter(p)), [2]);
p = S.resolveFilter(sl('Invoices', 'Client', 2), 'Invoices', base.columns('Invoices'), base);
eq('...and its own table by the same column (rule 1 wins first)', ids(base.records('Invoices').filter(p)), [11]);
p = S.resolveFilter(sl('Invoices', 'Tags', 2), 'Invoices', base.columns('Invoices'), base);
eq('a RefList matches any-of', ids(base.records('Invoices').filter(p)), [10, 11]);

// ---- rule 4: the target references the slicer's table -------------------------------------------
console.log('rule 4 — through a reference, Grist\'s "select by"');
p = S.resolveFilter(sl('Clients', 'Country', 'UK'), 'Invoices', base.columns('Invoices'), base);
eq('Country=UK on Clients narrows Invoices through Client', ids(base.records('Invoices').filter(p)), [10, 12]);
p = S.resolveFilter(sl('Clients', 'Country', 'DE'), 'Invoices', base.columns('Invoices'), base);
eq('Country=DE finds the one German client\'s invoice', ids(base.records('Invoices').filter(p)), [11]);
eq('an empty reference (0) never matches', base.records('Invoices').filter(p).some((r) => r.Client === 0), false);

// ---- rule 5: leave unrelated tables alone --------------------------------------------------------
console.log('rule 5 — unrelated');
eq('Unrelated is not touched', S.resolveFilter(sl('Sales', 'Region', 'North'), 'Unrelated', base.columns('Unrelated'), base), null);
eq('an empty selection is no filter at all', S.resolveFilter(sl('Sales', 'Region'), 'Sales', base.columns('Sales'), base), null);

// ---- the provider wrapper ----------------------------------------------------------------------
console.log('filteredProvider');
const fp = S.filteredProvider(base, [sl('Sales', 'Region', 'North')]);
eq('records() is filtered', ids(fp.records('Sales')), [1, 3]);
eq('...for every table the rule reaches', ids(fp.records('Invoices')), [10, 12]);
eq('...and not for one it does not', ids(fp.records('Unrelated')), [1, 2]);
eq('columns() falls through untouched', fp.columns('Sales').map((c) => c.id), ['Region', 'Revenue']);
eq('tables() falls through untouched', fp.tables().length, 4);
eq('defaultTable() falls through', fp.defaultTable(), 'Sales');
eq('the base is reachable for slicer options', fp.baseProvider === base, true);
eq('no slicers means the base itself, not a wrapper', S.filteredProvider(base, []) === base, true);

// two slicers combine with AND
const both = S.filteredProvider(base, [sl('Sales', 'Region', 'North'), sl('Clients', 'Country', 'UK')]);
eq('two slicers AND together on Invoices', ids(both.records('Invoices')), [10, 12]);
const narrow = S.filteredProvider(base, [sl('Sales', 'Region', 'South'), sl('Clients', 'Country', 'UK')]);
eq('...and can narrow to nothing', ids(narrow.records('Invoices')), []);

// ---- selection state ------------------------------------------------------------------------
console.log('selection state');
S.clearAll();
eq('starts empty', S.hasSelection('s1'), false);
S.toggleValue('s1', 'North');
eq('toggle adds', [...S.getSelection('s1')], ['North']);
S.toggleValue('s1', 'South');
eq('toggle adds another (multi)', [...S.getSelection('s1')].sort(), ['North', 'South']);
S.toggleValue('s1', 'North');
eq('toggle removes', [...S.getSelection('s1')], ['South']);
S.toggleValue('s1', 2, { multi: false });
eq('single mode replaces', [...S.getSelection('s1')], ['2']);
S.toggleValue('s1', 2, { multi: false });
eq('single mode toggles off', S.hasSelection('s1'), false);
S.setSelection('s1', [1, 2]);
eq('values are stored as strings so ids and text compare alike', [...S.getSelection('s1')], ['1', '2']);
S.clearSelection('s1');
eq('clear', S.hasSelection('s1'), false);

// ---- which slicers reach which block ------------------------------------------------------------
console.log('slicersFor');
S.clearAll();
const tab = { id: 't', blocks: [
  { id: 'sl-region', type: 'slicer', config: { table: 'Sales', column: 'Region' } },
  { id: 'sl-country', type: 'slicer', config: { table: 'Clients', column: 'Country', targets: ['chart-b'] } },
  { id: 'chart-a', type: 'chart', config: { table: 'Sales' } },
  { id: 'chart-b', type: 'chart', config: { table: 'Invoices' } },
] };
eq('nothing selected, nothing reaches', S.slicersFor(tab.blocks[2], tab), []);
S.setSelection('sl-region', ['North']);
S.setSelection('sl-country', ['UK']);
eq('auto slicer reaches chart-a', S.slicersFor(tab.blocks[2], tab).map((s) => s.id), ['sl-region']);
eq('explicit targets reach only the listed block', S.slicersFor(tab.blocks[3], tab).map((s) => s.id), ['sl-region', 'sl-country']);
eq('a slicer never reaches another slicer', S.slicersFor(tab.blocks[0], tab), []);

// ---- the editor preview ------------------------------------------------------------------------
console.log('affectedBlocks');
eq('a Region slicer on Sales reaches both charts (rule 1 and rule 2)',
   S.affectedBlocks(tab.blocks[0], tab, base).map((b) => b.id), ['chart-a', 'chart-b']);
eq('a Country slicer on Clients reaches Invoices (rule 4) but not Sales',
   S.affectedBlocks(tab.blocks[1], tab, base).map((b) => b.id), ['chart-b']);

// The Glutbohne case study (3.10.4): a Year slicer set to Choose, to leave the monthly chart out,
// stopped filtering every chart added after it.
console.log('joinChosenSlicers');
{
  const page = { id: 'p', blocks: [
    { id: 'year', type: 'slicer', config: { table: 'Sales', column: 'Region', targets: ['cards'] } },   // 'monthly' left out on purpose
    { id: 'auto', type: 'slicer', config: { table: 'Sales', column: 'Region' } },
    { id: 'country', type: 'slicer', config: { table: 'Clients', column: 'Country', targets: [] } },
    { id: 'cards', type: 'stat', config: { table: 'Sales' } },
    { id: 'monthly', type: 'chart', config: { table: 'Sales' } },
  ] };
  const added = { id: 'kinds', type: 'chart', config: { table: 'Sales' } };
  page.blocks.push(added);
  const changed = S.joinChosenSlicers(added, page, base).map((s) => s.id);
  eq('a new chart joins the chosen list of a slicer that reaches it', page.blocks[0].config.targets, ['cards', 'kinds']);
  eq('...and the block left out stays out', page.blocks[0].config.targets.includes('monthly'), false);
  eq('an Automatic slicer is left as it is (it reaches new blocks already)', 'targets' in page.blocks[1].config, false);
  eq('a slicer that cannot reach the block keeps its list', page.blocks[2].config.targets, []);
  eq('it says which slicers changed', changed, ['year']);
  eq('adding it twice changes nothing', S.joinChosenSlicers(added, page, base), []);
  const grid = { id: 'g', type: 'grid', config: { cols: 2, rows: 1, cells: [{ id: 'inv', type: 'chart', config: { table: 'Invoices' } }, null] } };
  page.blocks.push(grid);
  S.joinChosenSlicers(grid, page, base);
  eq('a new grid brings in the cells the slicer reaches', [page.blocks[0].config.targets, page.blocks[2].config.targets], [['cards', 'kinds', 'inv'], ['inv']]);
  eq('a new slicer joins nothing', S.joinChosenSlicers({ id: 's2', type: 'slicer', config: { table: 'Sales', column: 'Region' } }, page, base), []);
}

// ---- options ---------------------------------------------------------------------------------
console.log('slicerOptions');
eq('choices come with counts, most common first', S.slicerOptions(base, 'Sales', 'Region').map((o) => `${o.label}:${o.count}`), ['North:2', 'South:1']);
// Equal counts, so the documented order is by label; and the empty reference (Client: 0 on INV-4)
// must not appear as a chip called "0".
eq('a reference column offers the referenced names', S.slicerOptions(base, 'Invoices', 'Client').map((o) => o.label), ['Cedar Mills', 'Harbour Freight', 'Meridian Biotech']);
eq('...keyed by the row id underneath', S.slicerOptions(base, 'Invoices', 'Client').map((o) => o.key), ['3', '1', '2']);
eq('an empty reference is not offered', S.slicerOptions(base, 'Invoices', 'Client').some((o) => o.key === '0'), false);
eq('but a real zero in a numeric column is', S.slicerOptions({ ...base, records: () => [{ id: 1, N: 0 }, { id: 2, N: 5 }], columns: () => [{ id: 'N', type: 'Numeric' }] }, 'T', 'N').map((o) => o.key), ['0', '5']);
eq('a list column counts each member', S.slicerOptions(base, 'Invoices', 'Tags').map((o) => `${o.label}:${o.count}`), ['Meridian Biotech:2', 'Cedar Mills:1', 'Harbour Freight:1']);
// A picked value has to stay on offer, or a stale default leaves the page empty with nothing lit.
const keepOf = (keep, opts = {}) => S.slicerOptions(base, 'Sales', 'Region', { ...opts, keep }).map((o) => `${o.label}:${o.count}${o.missing ? ':missing' : ''}`);
eq('keep: a picked value the data no longer has comes back last, count 0, marked missing', keepOf(new Set(['West'])), ['North:2', 'South:1', 'West:0:missing']);
eq('keep: a picked value already offered is not repeated', keepOf(['North']), ['North:2', 'South:1']);
eq('keep: a picked value below the cut-off comes back with its real count', keepOf(['South'], { limit: 1 }), ['North:2', 'South:1']);
eq('keep: an empty selection changes nothing', keepOf(new Set()), ['North:2', 'South:1']);
eq('keep: a reference picked by a row id that is gone falls back to the id',
   S.slicerOptions(base, 'Invoices', 'Client', { keep: ['9'] }).map((o) => `${o.key}:${o.count}${o.missing ? ':missing' : ''}`).pop(), '9:0:missing');

// ---- what a page opens with ------------------------------------------------------------------
console.log('applySlicerDefaults');
const fakeStore = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; };
const tabOf = (...blocks) => ({ blocks });
S.clearAll(); S.resetSlicerDefaults();
const withDefaults = { id: 'd1', type: 'slicer', config: { table: 'Sales', column: 'Region', defaults: ['North'] } };
S.applySlicerDefaults(tabOf(withDefaults), { store: fakeStore() });
eq('a slicer with defaults opens already picked', [...S.getSelection('d1')], ['North']);
S.clearSelection('d1');
S.applySlicerDefaults(tabOf(withDefaults), { store: fakeStore() });
eq('...but only once per page load, so a reader clearing it stays cleared on redraw', [...S.getSelection('d1')], []);
S.applySlicerDefaults(tabOf(withDefaults), { store: fakeStore(), force: true });
eq('...unless forced (a fresh load)', [...S.getSelection('d1')], ['North']);
S.clearSelection('d1');
S.applySlicerDefaults(tabOf({ ...withDefaults, config: { ...withDefaults.config, defaults: ['South'] } }), { store: fakeStore() });
eq('...or the author changed the defaults in the editor, which applies at once', [...S.getSelection('d1')], ['South']);

S.clearAll(); S.resetSlicerDefaults();
const remembering = { id: 'r1', type: 'slicer', config: { table: 'Sales', column: 'Region', defaults: ['North'], remember: true } };
const store = fakeStore();
store.setItem('ap-slicer:r1', JSON.stringify(['South']));
S.applySlicerDefaults(tabOf(remembering), { store });
eq('a remembered choice beats the author\'s default', [...S.getSelection('r1')], ['South']);
S.setSelection('r1', ['North', 'South']); S.rememberSelection('r1', store);
eq('rememberSelection writes the current choice', JSON.parse(store.getItem('ap-slicer:r1')), ['North', 'South']);
S.clearSelection('r1'); S.rememberSelection('r1', store);
S.clearAll(); S.resetSlicerDefaults();
S.applySlicerDefaults(tabOf(remembering), { store });
eq('a remembered EMPTY choice is kept, so a cleared default does not come back', [...S.getSelection('r1')], []);
S.forgetSelection('r1', store);
S.clearAll(); S.resetSlicerDefaults();
S.applySlicerDefaults(tabOf(remembering), { store });
eq('with nothing remembered the default applies again', [...S.getSelection('r1')], ['North']);
S.clearAll(); S.resetSlicerDefaults();
S.applySlicerDefaults(tabOf({ id: 'n1', type: 'slicer', config: { table: 'Sales', column: 'Region' } }, { id: 'c1', type: 'chart', config: {} }), { store: null });
eq('no defaults, no store: nothing is selected and nothing throws', S.hasSelection('n1'), false);
const inGrid = { id: 'g', type: 'grid', config: { cols: 1, rows: 1, cells: [{ id: 'd2', type: 'slicer', config: { table: 'Sales', column: 'Region', defaults: ['South'] } }] } };
S.applySlicerDefaults(tabOf(inGrid), { store: null });
eq('a slicer inside a Grid block gets its defaults too', [...S.getSelection('d2')], ['South']);

// 3.10.8: the editor shows the page as it opens (the author's defaults), never a reader's remembered pick
S.clearAll(); S.resetSlicerDefaults();
const remembers = { id: 'e1', type: 'slicer', config: { table: 'Sales', column: 'Region', defaults: ['North'], remember: true } };
// a reader's pick saved on this device, the way remembering writes it
const store2 = fakeStore();
S.setSelection('e1', ['South']);
for (const k of store.m.keys()) store2.setItem(k.replace(/r1/g, 'e1'), JSON.stringify(['South']));
S.applySlicerDefaults(tabOf(remembers), { store: store2, readerChoice: false });
eq('editing: the author\'s default is picked', [...S.getSelection('e1')], ['North']);
const added = { id: 'e2', type: 'slicer', config: { table: 'Sales', column: 'Region' } };
S.applySlicerDefaults(tabOf(added), { store: fakeStore(), readerChoice: false });
eq('editing: a slicer without defaults picks nothing', [...S.getSelection('e2')], []);
added.config.defaults = ['South'];
S.applySlicerDefaults(tabOf(added), { store: fakeStore(), readerChoice: false });
eq('editing: defaults set in the editor show at once', [...S.getSelection('e2')], ['South']);
delete added.config.defaults;
S.applySlicerDefaults(tabOf(added), { store: fakeStore(), readerChoice: false });
eq('editing: defaults taken away, the page opens whole again', [...S.getSelection('e2')], []);
S.clearAll(); S.resetSlicerDefaults();
S.clearAll(); S.resetSlicerDefaults();

// 3.10.14: a remembered choice belongs to its document and dashboard, not to every block of that id on this device
S.clearAll(); S.resetSlicerDefaults();
const kept = { id: 'k1', type: 'slicer', config: { table: 'Sales', column: 'Region', defaults: ['North'], remember: true } };
const store3 = fakeStore();
let scope = 'docA:site';
S.setRememberScope(() => scope);
S.setSelection('k1', ['South']); S.rememberSelection('k1', store3);
eq('the key carries the document and dashboard', [...store3.m.keys()], ['ap-slicer:docA:site:k1']);
S.clearAll(); S.resetSlicerDefaults();
scope = 'docB:site';
S.applySlicerDefaults(tabOf(kept), { store: store3 });
eq('another document with a block of that id opens on its default', [...S.getSelection('k1')], ['North']);
S.clearAll(); S.resetSlicerDefaults();
scope = 'docA:packing-table';
S.applySlicerDefaults(tabOf(kept), { store: store3 });
eq('so does a second dashboard copied from the first', [...S.getSelection('k1')], ['North']);
S.clearAll(); S.resetSlicerDefaults();
scope = 'docA:site';
S.applySlicerDefaults(tabOf(kept), { store: store3 });
eq('the same document and dashboard get the reader\'s choice back', [...S.getSelection('k1')], ['South']);
S.forgetSelection('k1', store3);
eq('forgetting removes the scoped key', store3.m.size, 0);
S.setRememberScope(() => { throw new Error('no document'); });
S.setSelection('k1', ['South']); S.rememberSelection('k1', store3);
eq('a scope that fails falls back to the plain key', [...store3.m.keys()], ['ap-slicer:k1']);
S.setRememberScope(null);
S.clearAll(); S.resetSlicerDefaults();

console.log('one choice across pages, always one value, and the values before it');
{
  const weeks = ['2026-S51', '2026-S52', '2026-S53', '2027-S01'];
  const T = { Weeks: weeks.map((W, i) => ({ id: i + 1, W })), Facts: weeks.flatMap((W, i) => ['A', 'B'].map((D, j) => ({ id: i * 2 + j + 1, W, D }))), Other: [{ id: 1, X: 1 }] };
  const base = { records: (t) => T[t] || [], columns: (t) => Object.keys(T[t]?.[0] || {}).filter((k) => k !== 'id').map((id) => ({ id, label: id, type: 'Text' })) };
  const week = (id) => ({ id, type: 'slicer', config: { table: 'Weeks', column: 'W', shared: true, required: true } });
  const card = { id: 'card', type: 'stat', config: { table: 'Facts' } };
  const line = { id: 'line', type: 'chart', config: { table: 'Facts', lookback: 3 } };
  const one = { blocks: [week('w1'), card, line] }, two = { blocks: [week('w2'), card] };
  S.applySlicerDefaults(one, { store: null, provider: base }); S.applySlicerDefaults(two, { store: null, provider: base });
  const read = (b, tab, t = 'Facts') => [...new Set(S.filteredProvider(base, S.slicersFor(b, tab)).records(t).map((r) => r.W))];
  eq('opens on the newest value, the year counted before the week', read(card, one), ['2027-S01']);
  S.setSelection(S.slicerKey(one.blocks[0]), ['2026-S53']);
  eq('a choice on one page is the choice on the other', read(card, two), ['2026-S53']);
  eq('lookback adds the values before, never the ones after', read(line, one), ['2026-S51', '2026-S52', '2026-S53']);
  S.setSelection('Weeks.W', ['2027-S01']);
  eq('lookback crosses the year end', read(line, one), ['2026-S52', '2026-S53', '2027-S01']);
  eq('an unrelated table stays whole', S.filteredProvider(base, S.slicersFor(line, one)).records('Other').length, 1);
  S.clearAll(); S.applySlicerDefaults(one, { store: null, provider: base });
  eq('never left without a value', S.hasSelection('Weeks.W'), true);
  eq('without "shared", the choice stays with the block', S.slicerKey({ id: 'z', type: 'slicer', config: { table: 'Weeks', column: 'W' } }), 'z');
  S.clearAll(); S.resetSlicerDefaults();
}

console.log('the newest value, by value or by name, among every value');
{
  const day = (i) => new Date(Date.UTC(2026, 0, 1) + i * 86400000).toISOString().slice(0, 10);
  const open = (table, col, rows) => {
    const base = { records: (t) => (t === table ? rows : []), columns: (t) => (t === table ? [col] : []) };
    const tab = { blocks: [{ id: 'n', type: 'slicer', config: { table, column: col.id, required: true } }] };
    S.clearAll(); S.resetSlicerDefaults(); S.applySlicerDefaults(tab, { store: null, provider: base });
    return [...S.getSelection('n')];
  };
  eq('a year of daily rows opens on the last day, not on one of the 200 most frequent',
    open('Daily', { id: 'D', label: 'D', type: 'Date' }, Array.from({ length: 250 }, (_, i) => ({ id: i + 1, D: day(i) }))), ['2026-09-07']);
  eq('numbers go by value: 1,234 is newer than 999',
    open('N', { id: 'V', label: 'V', type: 'Numeric', widgetOptions: { numMode: 'decimal' } }, [{ id: 1, V: 1234 }, { id: 2, V: 999 }]), ['1234']);
  // A reference whose rows were added out of order: row 1 is the newest week, row 2 the oldest.
  const names = { 1: '2026-S52', 2: '2026-S50', 3: '2026-S51' };
  const wcol = { id: 'W', label: 'W', type: 'Ref:Weeks', refTable: 'Weeks', refLabels: names };
  const base = { records: (t) => (t === 'F' ? [1, 2, 3].map((id) => ({ id, W: id })) : []), columns: (t) => (t === 'F' ? [wcol] : []) };
  const slicer = { id: 'w', type: 'slicer', config: { table: 'F', column: 'W', required: true } };
  const line = { id: 'line', type: 'chart', config: { table: 'F', lookback: 2 } };
  const tab = { blocks: [slicer, line] };
  S.clearAll(); S.resetSlicerDefaults(); S.applySlicerDefaults(tab, { store: null, provider: base });
  eq('a reference opens on its newest name', [...S.getSelection('w')], ['1']);
  eq('the values before a reference go by name, not by the order its rows were added',
    S.filteredProvider(base, S.slicersFor(line, tab)).records('F').map((r) => names[r.W]).sort(), ['2026-S51', '2026-S52']);
  const order = S.periodOrder({ type: 'Text' });
  eq('text compares its digits as numbers', ['2026-S10', '2026-S9'].map((label) => ({ label })).sort(order).map((o) => o.label), ['2026-S9', '2026-S10']);
  S.clearAll(); S.resetSlicerDefaults();
}

console.log('a range of numbers: a minimum and a maximum');
{
  const T = { Orders: [-5, 0, 9.5, 10, 100, 1000, null, ''].map((V, i) => ({ id: i + 1, V })), Text: [{ id: 1, V: '50' }, { id: 2, V: 'many' }, { id: 3, V: true }] };
  const base = { records: (t) => T[t] || [], columns: () => [{ id: 'V', type: 'Numeric' }] };
  const tab = { blocks: [{ id: 'n', type: 'slicer', config: { table: 'Orders', column: 'V', range: true } }, { id: 'c', type: 'stat', config: {} }] };
  const got = (from, to, t = 'Orders') => { S.setRange(S.slicerKey(tab.blocks[0]), from, to); return S.filteredProvider(base, S.slicersFor(tab.blocks[1], tab)).records(t).map((r) => r.id); };
  S.clearAll(); S.resetSlicerDefaults();
  eq('compared as numbers, not as text: 9.5 is below 10 and 1000 above 100', got('10', '100'), [4, 5]);
  eq('a minimum alone', got('10', ''), [4, 5, 6]);
  eq('a maximum alone leaves empty cells out', got('', '0'), [1, 2]);
  eq('zero and negative ends count as ends', got('-5', '0'), [1, 2]);
  eq('decimals', got('9.5', '9.75'), [3]);
  eq('the same column name elsewhere: text that is a number follows, the rest stays out', got('10', '100', 'Text'), [1]);
  eq('an end that is not a number is no limit on that side', got('10', 'abc'), [4, 5, 6]);
  eq('and a range with no readable end is no filter', got('abc', ''), [1, 2, 3, 4, 5, 6, 7, 8]);
  const dated = { ...tab.blocks[0], config: { ...tab.blocks[0].config, column: 'D' } };
  eq('the choice belongs to its column: dates do not come back on a number column', S.slicerKey(dated) === S.slicerKey(tab.blocks[0]), false);
  eq('a percent column is typed as it shows', S.rangeOf({ type: 'Numeric', widgetOptions: { numMode: 'percent' } }), { type: 'number', scale: 100 });
  eq('text, choices and yes/no keep their list', ['Text', 'Choice', 'Bool', 'Ref:X'].map((type) => S.rangeOf({ type })), [null, null, null, null]);
  S.clearAll(); S.resetSlicerDefaults();
}

console.log('a period: a start and an end date');
{
  const days = ['2026-02-28', '2026-03-01', '2026-03-15', '2026-03-31', '2026-04-01', null];
  const T = { Orders: days.map((D, i) => ({ id: i + 1, D })), Lines: days.map((_, i) => ({ id: i + 1, O: i + 1 })), Notes: [{ id: 1, D: 'soon' }, { id: 2, D: '2026-03-02' }], Other: [{ id: 1, X: 1 }] };
  const C = { Orders: [{ id: 'D', type: 'DateTime:Europe/Paris' }], Lines: [{ id: 'O', type: 'Ref:Orders', refTable: 'Orders' }], Notes: [{ id: 'D', type: 'Text' }], Other: [{ id: 'X', type: 'Int' }] };
  const base = { records: (t) => T[t] || [], columns: (t) => C[t] || [] };
  const per = (id, extra = {}) => ({ id, type: 'slicer', config: { table: 'Orders', column: 'D', range: true, ...extra } });
  const card = { id: 'card', type: 'stat', config: { table: 'Orders' } };
  const tab = { blocks: [per('p'), card] };
  const got = (t = 'Orders', tb = tab) => S.filteredProvider(base, S.slicersFor(card, tb)).records(t).map((r) => r.id);
  const k = S.slicerKey(tab.blocks[0]);
  S.clearAll(); S.resetSlicerDefaults();
  eq('no date set: every row, the undated one too', got(), [1, 2, 3, 4, 5, 6]);
  S.setRange(k, '2026-03-01', '2026-03-31');
  eq('both ends are included, rows with no date are not', got(), [2, 3, 4]);
  eq('a table that references it follows', got('Lines'), [2, 3, 4]);
  eq('the same column name elsewhere follows, and what is not a date stays out', got('Notes'), [2]);
  eq('an unrelated table stays whole', got('Other'), [1]);
  S.setRange(k, '2026-03-31', '');
  eq('a start alone', got(), [4, 5]);
  S.setRange(k, '', '2026-03-01');
  eq('an end alone', got(), [1, 2]);
  S.setRange(k, '', '');
  eq('both emptied clears the choice', S.hasSelection(k), false);
  const opens = { blocks: [per('q', { shared: true, defaults: ['2026-03-15..'] }), card] }, other = { blocks: [per('r', { shared: true }), card] };
  S.applySlicerDefaults(opens, { store: null, provider: base });
  eq('opens on the period the author set', got('Orders', opens), [3, 4, 5]);
  eq('and the page sharing it reads the same', got('Orders', other), [3, 4, 5]);
  // Date & time cells as Grist stores them, through the conversion the provider makes (grist/dates.js):
  // the range depends on the day being the one in the column's zone, here minutes either side of midnight.
  const { toDayString } = await import(R('src/grist/dates.js'));
  const instants = ['2026-03-31T18:29Z', '2026-03-31T18:30Z', '2026-03-31T21:59Z', '2026-03-31T22:00Z'].map((s) => Date.parse(s) / 1000);
  const upToMarch = (zone) => {
    const rows = instants.map((s, i) => ({ id: i + 1, D: toDayString(s, zone) }));
    S.setRange(k, '2026-03-01', '2026-03-31');
    return S.filteredProvider({ records: () => rows, columns: () => [{ id: 'D', type: `DateTime:${zone}` }] }, S.slicersFor(card, tab)).records('Orders').map((r) => r.id);
  };
  eq('midnight falls in the column\'s zone: Paris', upToMarch('Europe/Paris'), [1, 2, 3]);
  eq('and Kolkata, five and a half hours ahead', upToMarch('Asia/Kolkata'), [1]);
  eq('a list of values on the same column keeps its own choice', S.slicerKey(per('q', { shared: true, range: undefined })), 'Orders.D');
  S.clearAll(); S.resetSlicerDefaults();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
