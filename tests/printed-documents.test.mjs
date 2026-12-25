// What a printed manual needs, asked for on the Grist community forum (December 2026):
//   %Column      the record's values in text, on a page and in each copy of a printout
//   linked rows  a copy's child tables show only that record's rows
//   page breaks  a new sheet where the author says
//   cascading    a slicer offers only the choices that fit the other slicers
//   selected row a slicer follows the row selected in Grist
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve as _resolve } from 'node:path';

const ROOT = _resolve(dirname(fileURLToPath(import.meta.url)), '..');
const R = (p) => pathToFileURL(_resolve(ROOT, p)).href;
let pass = 0, fail = 0;
const eq = (name, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) pass++; else { fail++; console.log(`  FAIL ${name}\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`); } };
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log(`  FAIL ${name}`); } };

// ---- a fake host, for the selected-row note ----
const listeners = [];
globalThis.window = globalThis;
globalThis.self = globalThis;
globalThis.top = {};
globalThis.location = { search: '' };
globalThis.document = { createElement: () => ({ style: {}, classList: { add() {} }, append() {}, setAttribute() {}, addEventListener() {} }), createTextNode: (t) => ({ t }) };
globalThis.grist = {
  ready: () => setTimeout(() => listeners.forEach((f) => f({ settings: { accessLevel: 'full' } })), 5),
  on: (evt, fn) => { if (evt === 'message') listeners.push(fn); },
  docApi: {},
};
const send = (msg) => listeners.forEach((f) => f(msg));

const bridge = await import(R('src/grist/bridge.js'));
const REC = await import(R('src/data/record.js'));
const PROV = await import(R('src/data/provider.js'));
const S = await import(R('src/data/slicer.js'));
const { planPages } = await import(R('src/print/pages.js'));
const P = await import(R('src/print/printout.js'));
const { newBlock } = await import(R('src/builder/new-block.js'));
const { normalizeGrid } = await import(R('src/data/grid.js'));

// ---- a small product catalogue: products, their specifications, a vendor each ----
const TABLES = {
  Products: {
    cols: [{ id: 'Name', type: 'Text' }, { id: 'Code', type: 'Text' }, { id: 'Vendor', type: 'Ref:Vendors', refTable: 'Vendors', refLabels: { 1: 'Acme', 2: 'Bolt' } }],
    rows: [{ id: 1, Name: 'Router X', Code: 'RX-100', Vendor: 1 }, { id: 2, Name: 'Switch Y', Code: 'SY-200', Vendor: 2 }],
  },
  Specs: {
    cols: [{ id: 'Product', type: 'Ref:Products', refTable: 'Products', refLabels: { 1: 'Router X', 2: 'Switch Y' } }, { id: 'Key', type: 'Text' }, { id: 'Value', type: 'Text' }],
    rows: [{ id: 1, Product: 1, Key: 'Ports', Value: '8' }, { id: 2, Product: 1, Key: 'Speed', Value: '1G' }, { id: 3, Product: 2, Key: 'Ports', Value: '24' }],
  },
  Swaps: {   // two references back: the one named after the table counts
    cols: [{ id: 'Replacement', type: 'Ref:Products', refTable: 'Products' }, { id: 'Product', type: 'Ref:Products', refTable: 'Products' }],
    rows: [{ id: 1, Replacement: 2, Product: 1 }, { id: 2, Replacement: 1, Product: 2 }],
  },
  Vendors: { cols: [{ id: 'Company', type: 'Text' }], rows: [{ id: 1, Company: 'Acme' }, { id: 2, Company: 'Bolt' }] },
  Notes: { cols: [{ id: 'Text', type: 'Text' }], rows: [{ id: 1, Text: 'for every product' }] },
};
const provider = { records: (t) => TABLES[t]?.rows || [], columns: (t) => TABLES[t]?.cols || [] };
const router = TABLES.Products.rows[0];
const ids = (rows) => rows.map((r) => r.id);

// ---- a record's rows ----
const rec = REC.recordProvider(provider, 'Products', router);
eq('a child table: only the record\'s rows', ids(rec.records('Specs')), [1, 2]);
eq('two references back: the one named after the table', ids(rec.records('Swaps')), [1]);
eq('a table the record points at: that row', ids(rec.records('Vendors')), [1]);
eq('a table with no link stays whole', ids(rec.records('Notes')), [1]);
eq('the record\'s own table stays whole for a chart or map', ids(rec.records('Products')), [1, 2]);
eq('and is the record for a table, card or bar', ids(REC.recordProvider(provider, 'Products', router, { own: true }).records('Products')), [1]);
eq('columns still come through', rec.columns('Specs').length, 3);
eq('records narrowed by a slicer are narrowed again', ids(REC.recordProvider(S.filteredProvider(provider, [{ table: 'Specs', column: 'Key', values: new Set(['Ports']) }]), 'Products', router).records('Specs')), [1]);
ok('unlinked tables give no predicate', REC.linkPredicate(provider, 'Products', router, 'Notes') === null);

// ---- %Column ----
const vars = { Name: 'Router X', Code: null, Note: 'a & b\nsecond line', count: 'nope' };
eq('words: a column with no record picked reads as a dash', REC.fillText('%Name (%Code)', vars), 'Router X (—)');
eq('a token that names no column stays as written', REC.fillText('%Name %Nothing', vars), 'Router X %Nothing');
const text = REC.bindTokens({ type: 'text', config: { heading: '%Name', html: '<p>%Note</p>' } }, vars);
eq('a Text heading takes the value as it is', text.config.heading, 'Router X');
eq('a plain value in HTML keeps its & and line break', text.config.html, '<p>a &amp; b<br>second line</p>');
eq('a value that is markup stays markup', REC.bindTokens({ type: 'text', config: { html: '%Note' } }, { Note: '<b>bold</b>' }).config.html, '<b>bold</b>');
eq('a barcode with no record encodes nothing', REC.bindTokens({ type: 'barcode', config: { value: '%Code', caption: '%Code' } }, vars).config, { value: '', caption: '—' });
eq('a QR code that lists a column keeps its own text', REC.bindTokens({ type: 'qrcode', config: { mode: 'data', text: '%Name', caption: '%Name' } }, vars).config, { mode: 'data', text: '%Name', caption: 'Router X' });
eq('a chart keeps its own subtitle placeholders', REC.bindTokens({ type: 'chart', config: { title: '%Name', subtitle: '%count rows of %Name' } }, vars).config, { title: 'Router X', subtitle: '%count rows of Router X' });
eq('grid cells are filled too', REC.bindTokens({ type: 'grid', config: { cells: [{ type: 'text', config: { heading: '%Name' } }, null] } }, vars).config.cells[0].config.heading, 'Router X');
const slicerBlock = { type: 'slicer', config: { title: '%Name' } };
ok('a slicer\'s own words stay', REC.bindTokens(slicerBlock, vars) === slicerBlock);
const plain = { type: 'text', config: { heading: 'No tokens' } };
ok('a block without tokens is left alone', REC.bindTokens(plain, vars) === plain);
eq('a row reads as its cells do', REC.displayRow(router, TABLES.Products.cols).Vendor, 'Acme');
{
  // Through a reference (3.26.0): "%Customer.Street" on an address label, and numbers in codes.
  const people = [{ id: 'Name', type: 'Text' }, { id: 'Street', type: 'Text' }, { id: 'Since', type: 'Date', widgetOptions: { dateFormat: 'DD.MM.YYYY' } }, { id: 'Country', type: 'Ref:Lands', refTable: 'Lands', refVisibleCol: 'Name', refLabels: { 5: 'Finland' } }, { id: 'No', type: 'Numeric' }];
  const orders = [{ id: 'Customer', type: 'Ref:People', refTable: 'People', refLabels: { 1: 'Ada', 2: 'Bo' } }, { id: 'Also', type: 'RefList:People', refTable: 'People', refLabels: { 1: 'Ada', 2: 'Bo' } }, { id: 'No', type: 'Numeric' }, { id: 'Price', type: 'Numeric', widgetOptions: { numMode: 'currency', currency: 'EUR' } }];
  const book = { People: { cols: people, rows: [{ id: 1, Name: 'Ada', Street: 'Hof 1', Since: '2020-01-31', Country: 5, No: 1042 }, { id: 2, Name: 'Bo', Street: '', Since: null, Country: 0, No: 7 }] }, Orders: { cols: orders, rows: [] }, Lands: { cols: [{ id: 'Name', type: 'Text' }], rows: [{ id: 5, Name: 'Finland' }] } };
  const all = { tables: () => Object.keys(book).map((id) => ({ id })), columns: (t) => book[t]?.cols || [], records: (t) => book[t]?.rows || [] };
  const row = { id: 9, Customer: 1, Also: ['L', 1, 2], No: 1042, Price: 1234.5 };
  const said = REC.displayRow(row, orders, all);
  eq('the customer\'s own columns', ['Customer.Street', 'Customer.Since', 'Customer.Country', 'Also.Name', 'Also.Street'].map((k) => String(said[k])), ['Hof 1', '31.01.2020', 'Finland', 'Ada, Bo', 'Hof 1']);
  eq('only those asked for', Object.keys(REC.displayRow(row, orders, all, new Set(['Customer.Street']))).filter((k) => k.includes('.')), ['Customer.Street']);
  eq('no customer: they are empty', REC.displayRow({ id: 9, Customer: 0 }, orders, all, new Set(['Customer.Street']))['Customer.Street'], '');
  const code = REC.forCodes(said);
  eq('a code says numbers bare and dates as the cell holds them', [code.No, code.Price, code['Customer.No'], code['Customer.Since']], ['1042', '1234.5', '1042', '2020-01-31']);
  const link = REC.bindTokens({ type: 'qrcode', config: { mode: 'text', text: 'https://x.eu/%No?p=%Price' } }, REC.displayRow(row, [orders[2], orders[3]])).config.text;
  ok(`the link to order 1042 says 1042, a price keeps its currency: ${link}`, /^https:\/\/x\.eu\/1042\?p=.*(€|EUR)/.test(link));
  eq('a barcode never has separators', REC.bindTokens({ type: 'barcode', config: { value: '%No%Price' } }, said).config.value, '10421234.5');
  const slim = Object.create(all); slim.baseProvider = all; slim.records = () => [];
  eq('a slicer on the customers does not blank the address', REC.displayRow(row, orders, slim, new Set(['Customer.Street']))['Customer.Street'], 'Hof 1');
  const text = (vars) => REC.bindTokens({ type: 'text', config: { html: '<p>%Customer, %Customer.Street. %Customer.Nope</p>' } }, vars).config.html;
  eq('in a Text block', text(said), '<p>Ada, Hof 1. Ada.Nope</p>');
  const copy = P.bindBlockToRow({ id: 't', type: 'text', config: { html: '%Customer.Street' } }, row, orders, {}, all).config.html;
  eq('in a printout with Repeat', copy, 'Hof 1');
  const design = { tabs: [{ blocks: [{ type: 'free', config: { table: 'Orders', items: [{ kind: 'text', text: '%Customer.Country' }] } }] }] };
  eq('the table behind such a name is loaded too', [PROV.tablesInConfig(design, all).sort(), PROV.tablesInConfig(design)], [['Lands', 'Orders'], ['Orders']]);
  eq('...also behind a condition', PROV.tablesInConfig({ tabs: [{ blocks: [{ type: 'free', config: { table: 'Orders', items: [{ kind: 'text', text: 'x', when: { column: 'Customer.Country', op: 'is', value: 'Finland' } }] } }] }] }, all).sort(), ['Lands', 'Orders']);
}

const copy = P.bindBlockToRow({ id: 'g', type: 'grid', config: { cells: [{ id: 'b', type: 'barcode', config: { value: '%Code' } }, { id: 'i', type: 'invoice', config: { table: 'Products' } }] } },
  router, TABLES.Products.cols, { Code: 'from the page', Site: 'Berlin' });
eq('in a copy, grid cells take the row\'s values', copy.config.cells[0].config.value, 'RX-100');
eq('and an invoice the row', copy.config.cells[1].config.rowId, 1);

// ---- the record a page is about ----
const tab = (blocks) => ({ id: 't', blocks });
const byRef = { id: 'sp', type: 'slicer', config: { table: 'Specs', column: 'Product' } };
S.clearAll();
eq('nothing picked: columns read as a dash', REC.pageVars(tab([byRef]), provider).Name, null);
S.setSelection('sp', ['2']);
const picked = REC.pageVars(tab([byRef]), provider);
eq('one product picked through a reference: its columns', [picked.Name, picked.Code, picked.Vendor], ['Switch Y', 'SY-200', 'Bolt']);
S.setSelection('sp', ['1', '2']);
eq('two picked: no one record', REC.pageVars(tab([byRef]), provider).Name, null);
S.clearAll();
const byName = { id: 'nm', type: 'slicer', config: { table: 'Products', column: 'Name' } };
S.setSelection('nm', ['Router X']);
eq('a slicer on the table\'s own column, one row left', REC.pageVars(tab([byName]), provider).Code, 'RX-100');
S.clearAll();

// ---- choices that fit the other slicers ----
const vendor = { id: 'v', type: 'slicer', config: { table: 'Products', column: 'Vendor', cascade: true } };
const name = { id: 'n', type: 'slicer', config: { table: 'Products', column: 'Name', cascade: true } };
const page = tab([vendor, name]);
S.setSelection('v', ['1']);
eq('the other slicer narrows the choices', S.cascadeFor(name, page).map((f) => f.column), ['Vendor']);
eq('a slicer never narrows itself', S.cascadeFor(vendor, page), []);
eq('choices that fit', S.slicerOptions(S.filteredProvider(provider, S.cascadeFor(name, page)), 'Products', 'Name').map((o) => o.label), ['Router X']);
S.setSelection('n', ['Switch Y']);
S.settleCascades(page, provider, 'v');
eq('a choice that no longer fits is dropped', [...S.getSelection('n')], []);
S.setSelection('v', ['1']); S.setSelection('n', ['Switch Y']);
S.settleCascades(page, provider, 'n');
eq('the slicer just changed keeps its choice, the other gives way', [[...S.getSelection('n')], [...S.getSelection('v')]], [['Switch Y'], []]);
S.setSelection('v', ['1']); S.setSelection('n', ['Switch Y']);
S.settleCascades(page, provider);
eq('on first load the one above wins', [[...S.getSelection('v')], [...S.getSelection('n')]], [['1'], []]);
const always = { id: 'r', type: 'slicer', config: { table: 'Products', column: 'Name', cascade: true, required: true } };
S.clearAll(); S.setSelection('v', ['2']); S.setSelection('r', ['Router X']);
S.settleCascades(tab([vendor, always]), provider, 'v');
eq('one that always keeps a value takes one that fits', [...S.getSelection('r')], ['Switch Y']);
const fixed = { id: 'fx', type: 'slicer', config: { table: 'Products', column: 'Name', cascade: true, required: true } };
S.clearAll(); S.setSelection('fx', ['Router X']);
eq('an always-on slicer below does not trap the one above', S.cascadeFor(vendor, tab([vendor, fixed])), []);
eq('while one above narrows', S.cascadeFor(vendor, tab([fixed, vendor])).map((f) => f.column), ['Name']);
S.clearAll(); S.setSelection('v', ['2']); S.setSelection('n', ['Gone Z']);
S.settleCascades(page, provider, 'v');
eq('a value the data no longer has stays, shown as missing', [...S.getSelection('n')], ['Gone Z']);
S.clearAll();

// ---- the row selected in Grist ----
eq('a slicer on the selected table takes the row\'s value', S.followValues(name, { table: 'Products', rowId: 2 }, provider), ['Switch Y']);
eq('one on a reference column takes the row', S.followValues(byRef, { table: 'Products', rowId: 2 }, provider), ['2']);
eq('a table it cannot read: nothing', S.followValues(name, { table: 'Notes', rowId: 1 }, provider), null);
const follower = { id: 'f', type: 'slicer', config: { table: 'Specs', column: 'Product', follow: true } };
ok('a new selected row changes the choice', S.applyFollow(tab([follower]), { table: 'Products', rowId: 2 }, provider));
eq('to that row', [...S.getSelection('f')], ['2']);
S.setSelection('f', ['1']);
ok('the same selection is not taken twice', !S.applyFollow(tab([follower]), { table: 'Products', rowId: 2 }, provider));
eq('so the reader\'s own pick stays', [...S.getSelection('f')], ['1']);
ok('until the selection moves', S.applyFollow(tab([follower]), { table: 'Products', rowId: 1 }, provider) === false && S.getSelection('f').has('1'));
S.clearAll();

// a filter that would hide the picked row, and a reader's pick after it (found in a real document)
const vendorPick = { id: 'vp', type: 'slicer', config: { table: 'Products', column: 'Vendor' } };
const picker = { id: 'pk', type: 'slicer', config: { table: 'Products', column: 'Name', cascade: true, follow: true, required: true } };
S.setSelection('vp', ['2']);
ok('a new row lifts the filter that hides it', S.applyFollow(tab([vendorPick, picker]), { table: 'Products', rowId: 1 }, provider));
eq('cleared, with the row picked', [[...S.getSelection('vp')], [...S.getSelection('pk')]], [[], ['Router X']]);
S.clearAll(); S.setSelection('vp', ['1']);
S.applyFollow(tab([vendorPick, picker]), { table: 'Products', rowId: 1 }, provider);
eq('a filter the row passes stays', [...S.getSelection('vp')], ['1']);
S.clearAll(); S.setSelection('vp', ['2']);
S.applyFollow(tab([{ ...vendorPick, config: { ...vendorPick.config, required: true } }, picker]), { table: 'Products', rowId: 1 }, provider);
eq('one that always keeps a value moves to the row\'s', [...S.getSelection('vp')], ['1']);
S.clearAll(); S.setSelection('k', ['Speed']);
S.applyFollow(tab([{ id: 'k', type: 'slicer', config: { table: 'Specs', column: 'Key' } }, picker]), { table: 'Products', rowId: 2 }, provider);
eq('a filter on a child table is left alone', [...S.getSelection('k')], ['Speed']);
S.clearAll(); S.setSelection('vp', ['2']); S.setSelection('pk', ['Router X']);
S.settleCascades(tab([vendorPick, picker]), provider);
eq('a plain redraw leaves the followed choice', [...S.getSelection('pk')], ['Router X']);
S.settleCascades(tab([vendorPick, picker]), provider, 'vp');
eq('the reader\'s own pick moves it', [...S.getSelection('pk')], ['Switch Y']);
const shared = { ...picker, config: { ...picker.config, shared: true } };
const other = { ...vendorPick, id: 'vp2' };
S.clearAll(); S.setSelection('vp', ['2']); S.setSelection('vp2', ['2']);
S.applyFollow({ id: 'one', blocks: [vendorPick, shared] }, { table: 'Products', rowId: 1 }, provider);
S.applyFollow({ id: 'two', blocks: [other, shared] }, { table: 'Products', rowId: 1 }, provider);
eq('each page sharing a picker lifts its own filter', [[...S.getSelection('vp')], [...S.getSelection('vp2')]], [[], []]);
S.clearAll();

await bridge.connect(500);
const heard = [];
bridge.onSelectedRow((s) => heard.push(s));
send({ tableId: 'Products', rowId: 2 });
send({ tableId: 'Products', rowId: 2 });
send({ tableId: 'Products', rowId: 'new' });
send({ tableId: 'Products', dataChange: true });
eq('Grist\'s cursor note is heard once per row, not for new rows', heard, [{ table: 'Products', rowId: 2 }]);
eq('and kept for a page drawn later', bridge.selectedRow(), { table: 'Products', rowId: 2 });

// ---- page breaks ----
const rows = (...hs) => hs.map((h) => (typeof h === 'number' ? { h } : h));
eq('rows that fit: one page', planPages(rows(100, 100), 300).pages, 1);
eq('a row that does not fit moves whole', planPages(rows(200, 150), 300), { pages: 2, breaks: [{ index: 1, page: 2 }] });
eq('a page break starts a page', planPages(rows(100, { h: 100, forced: true }), 300), { pages: 2, breaks: [{ index: 1, page: 2 }] });
eq('a break before the first row adds nothing', planPages(rows({ h: 100, forced: true }), 300).pages, 1);
eq('a table taller than a page runs on: 2, 3 and 4, with the next row on 4', planPages(rows(100, 700, 100), 300).pages, 4);
eq('the gap counts', planPages(rows(150, 145), 300, 10).pages, 2);

eq('a new Page break block', newBlock('pagebreak', { table: null, provider }).type, 'pagebreak');
eq('a grid cell holds no page break', normalizeGrid({ cols: 2, rows: 1, cells: [{ id: 'x', type: 'pagebreak', config: {} }] }).cells[0], null);

console.log(`printed-documents: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
