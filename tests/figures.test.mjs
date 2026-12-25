// What a number is worked out from, and what a group is called. Found in December 2026 with a year of
// sales of a small shop: 22 customers were counted as 23, one of them was called "12", open invoices
// that doubled stood there in green, and a logo sent as a drawing got a black background (3.26.0).
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve as _resolve } from 'node:path';
import { readFileSync } from 'node:fs';

const ROOT = _resolve(dirname(fileURLToPath(import.meta.url)), '..');
const R = (p) => pathToFileURL(_resolve(ROOT, p)).href;
const read = (p) => readFileSync(_resolve(ROOT, p), 'utf8');

const { aggregate, cellReader, changeOf, computeKpi, groupAggregate, isBlank, scatterPoints, sparkSeries } = await import(R('src/stats/aggregate.js'));
const { formatCategory, formatCellValue, showCell } = await import(R('src/util.js'));
const { pictureOk, urlOk } = await import(R('src/security/sanitize.js'));

let pass = 0, fail = 0;
const eq = (name, got, want) => {
  if (JSON.stringify(got) === JSON.stringify(want)) pass++;
  else { fail++; console.log(`  FAIL ${name}\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`); }
};

const labels = Object.assign(Object.create(null), { 1: 'Harbour Freight', 2: '', 3: 'Cedar Mills', 4: '   ' });
const ref = { id: 'Customer', label: 'Customer', type: 'Ref:Customers', refTable: 'Customers', refLabels: labels };
const refs = { ...ref, type: 'RefList:Customers' };
const cols = [ref, { id: 'Amount', type: 'Numeric' }, { id: 'Date', type: 'Date' }, { id: 'Tags', type: 'ChoiceList' }];

console.log('a row without a name');
eq('reads as nothing, not as its number', formatCellValue(2, ref), '');
eq('a name of spaces is none', formatCellValue(4, ref), '');
eq('the same in a list of cells', showCell(2, ref), '');
eq('in a reference list only the named ones are read', formatCellValue(['L', 1, 3], refs), 'Harbour Freight, Cedar Mills');
eq('a row that is gone keeps its number', formatCellValue(99, ref), '99');
eq('as a group it is called (blank)', formatCategory(2, ref), '(blank)');
eq('no row picked is no group name', formatCategory(0, ref), '');
const sales = [
  { id: 1, Customer: 1, Amount: 10, Date: '2026-01-05', Tags: ['L', 'a', 'b'] },
  { id: 2, Customer: 2, Amount: 20, Date: '2026-01-06', Tags: ['L', 'b'] },
  { id: 3, Customer: 0, Amount: 30, Date: '2026-02-05', Tags: null },
  { id: 4, Customer: 1, Amount: 40, Date: '2026-02-06', Tags: ['L'] },
  { id: 5, Customer: 4, Amount: 0, Date: '2026-02-07', Tags: ['L', 'c'] },
];
const g = groupAggregate(sales, { dims: ['Customer'], measures: ['Amount'], agg: 'sum', cols });
eq('a chart says so too, apart from the rows without a customer',
  Object.fromEntries(g.categories.map((c, i) => [c, g.series[0].data[i]])), { 'Harbour Freight': 50, '(blank)': 20, '—': 30 });
eq('a scatter chart names its groups by the customer', scatterPoints(sales, { x: 'id', y: 'Amount', group: 'Customer', cols }).map((s) => s.name), ['Harbour Freight', '(blank)', '—']);
eq('without columns to look at it keeps the values', scatterPoints(sales, { x: 'id', y: 'Amount', group: 'Customer' }).map((s) => s.name).length, 4);

console.log('counting');
eq('an empty cell is no value', aggregate(['a', '', null, 'b', 'a', undefined, '  '], 'countd'), 2);
eq('count values leaves it out too', aggregate(['a', '', null, 'b', 'a'], 'countv'), 3);
eq('count rows counts every row', aggregate(['a', '', null, 'b', 'a'], 'count'), 5);
eq('0 is a value', [aggregate([0, 0, 5, null], 'countd'), aggregate([0, 0, 5, null], 'countv')], [2, 3]);
eq('a tick that is not set is a value', aggregate([false, true, false], 'countd'), 2);
eq('each tag of a list counts once', aggregate(sales.map((r) => r.Tags), 'countd'), 3);
eq('an empty list is empty', [isBlank(['L']), isBlank(['L', 'a']), isBlank(null), isBlank(0), isBlank(false)], [true, false, true, false, false]);
eq('nothing picked in a reference is no customer', sales.map(cellReader(cols, 'Customer')), [1, 2, null, 1, 4]);
eq('0 in a number column stays 0', sales.map(cellReader(cols, 'Amount')), [10, 20, 30, 40, 0]);
eq('different customers on a card', computeKpi(sales, { column: 'Customer', agg: 'countd', cols }).value, 3);
eq('rows with a customer', computeKpi(sales, { column: 'Customer', agg: 'countv', cols }).value, 4);
eq('a sum is what it was', computeKpi(sales, { column: 'Amount', agg: 'sum', cols }).value, 100);
eq('different customers in a chart, by month', groupAggregate(sales, { dims: ['Date'], measures: ['Customer'], agg: 'countd', cols, period: 'month' }).series[0].data, [2, 2]);

console.log('the change under a number');
eq('up, down, none', [changeOf(120, 100), changeOf(80, 100), changeOf(100, 100)], [20, -20, 0]);
eq('from below zero it still says which way', [changeOf(-50, -100), changeOf(-150, -100)], [50, -50]);
eq('nothing to measure it by', [changeOf(5, 0), changeOf(5, null), changeOf(null, 5)], [null, null, null]);
eq('the later half against the earlier one', computeKpi(sales, { column: 'Amount', agg: 'sum', deltaBy: 'Date', cols }).delta, 33.33);
eq('the line has a point per day', sparkSeries(sales, { column: 'Amount', deltaBy: 'Date', agg: 'sum', cols }), [10, 20, 30, 40, 0]);
eq('an average nobody can work out is not 0', groupAggregate([sales[0], { ...sales[3], Date: '2026-03-02' }], { dims: ['Date'], measures: ['Amount'], agg: 'avg', cols, period: 'month' }).series[0].data, [10, null, 40]);

console.log('the trend line and the pictures');
const css = read('src/styles/site.css');
const rule = (sel) => (css.match(new RegExp('^' + sel.replace(/[.\\]/g, '\\$&') + ' \\{([^}]*)\\}', 'm')) || [])[1] || '';
eq('the line is as wide as its card', /width: 100%/.test(rule('.ap-stat__spark')), true);
eq('and no thicker on a wide one', /non-scaling-stroke/.test(rule('.ap-stat__spark path')), true);
eq('no change has a colour of its own', /--ap-text-mute/.test(rule('.ap-stat__delta--flat')), true);
// The fall took the fifth chart colour of the theme: green in three themes, violet or blue in others.
const { PALETTES } = await import(R('src/theme/palettes.js'));
eq('nothing takes its meaning from a chart colour', [css, read('src/styles/builder.css'), read('src/styles/base.css')].flatMap((s) => s.match(/var\(--ap-series-\d\)/g) || []), []);
eq('a fall and an error have their own colour', [/--ap-bad/.test(rule('.ap-stat__delta--down')), /\.ap-toast--err \{ background: var\(--ap-bad\)/.test(read('src/styles/builder.css'))], [true, true]);
const hue = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), hi = Math.max(r, g, b), d = hi - Math.min(r, g, b); return Math.round((hi === r ? (((g - b) / d) + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60); };
eq('and it is a red in every theme', PALETTES.map((p) => hue(p.bad || '#ef476f')).filter((h) => h > 30 && h < 330), []);
const svg = 'data:image/svg+xml;base64,PHN2Zy8+';
eq('a label may show a drawing', pictureOk(svg), true);
eq('typed HTML may not', urlOk(svg, true), false);
eq('nothing else got in with it', [pictureOk('javascript:alert(1)'), pictureOk('data:text/html,<b>x</b>'), pictureOk('https://example.com/a.png'), pictureOk('data:image/png;base64,AA==')], [false, false, true, true]);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
