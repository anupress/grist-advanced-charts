// How chart groups are ordered and named: the three asks from the community thread of October
// 2026 (a Choice column that went out of sequence, a wish for custom order, and display names
// kept in a helper column). Pure functions in stats/aggregate.js, plus the breakdown that shares
// them.
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve as _resolve } from 'node:path';

const ROOT = _resolve(dirname(fileURLToPath(import.meta.url)), '..');
const R = (p) => pathToFileURL(_resolve(ROOT, p)).href;
const A = await import(R('src/stats/aggregate.js'));

let pass = 0, fail = 0;
const eq = (name, got, want) => {
  if (JSON.stringify(got) === JSON.stringify(want)) pass++;
  else { fail++; console.log(`  FAIL ${name}\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`); }
};

const AGE = { id: 'Age', type: 'Choice', widgetOptions: { choices: ['18–24', '25–34', '35–44', '45+'] } };
const COLS = [AGE, { id: 'Sex', type: 'Choice', widgetOptions: { choices: ['F', 'M'] } }, { id: 'N', type: 'Numeric' }];
// Rows arrive in no useful order, as a master list does.
const rows = [
  { Age: '35–44', Sex: 'M', N: 5 }, { Age: '18–24', Sex: 'F', N: 2 }, { Age: '45+', Sex: 'F', N: 9 },
  { Age: '25–34', Sex: 'M', N: 4 }, { Age: '18–24', Sex: 'M', N: 1 }, { Age: '35–44', Sex: 'F', N: 3 },
];
const cats = (o) => A.groupAggregate(rows, { dims: ['Age'], measures: ['N'], agg: 'sum', cols: COLS, ...o }).categories;
const data = (o) => A.groupAggregate(rows, { dims: ['Age'], measures: ['N'], agg: 'sum', cols: COLS, ...o }).series[0].data;

console.log('order');
eq('auto is source order, as every chart was before (no saved dashboard changes shape)', cats({}), ['35–44', '18–24', '45+', '25–34']);
eq('...and the numbers travel with their groups', data({ order: 'choice' }), [3, 4, 8, 9]);
eq('auto without a Choice list is source order too', cats({ cols: null }), ['35–44', '18–24', '45+', '25–34']);
eq('value: largest first', cats({ order: 'value' }), ['45+', '35–44', '25–34', '18–24']);
eq('the old sortByValue flag still means largest first', cats({ sortByValue: true }), ['45+', '35–44', '25–34', '18–24']);
eq('label: A to Z with numbers in numeric order', cats({ order: 'label', cols: null }), ['18–24', '25–34', '35–44', '45+']);
eq('label is numeric-aware', A.orderGroups(['item 10', 'item 9', 'item 1'], [{ data: [1, 2, 3] }], { mode: 'label' }).categories, ['item 1', 'item 9', 'item 10']);
eq('custom: the list first, the rest after in source order', cats({ order: 'custom', customOrder: ['45+', '18–24'] }), ['45+', '18–24', '35–44', '25–34']);
eq('source: as the rows came even on a Choice column', cats({ order: 'source' }), ['35–44', '18–24', '45+', '25–34']);
eq('choice: explicit', cats({ order: 'choice' }), ['18–24', '25–34', '35–44', '45+']);
eq('a date axis stays chronological whatever is asked', A.groupAggregate([{ Date: '2026-03', N: 9 }, { Date: '2026-01', N: 1 }], { dims: ['Date'], measures: ['N'], order: 'value' }).categories, ['2026-01', '2026-03']);
eq('choiceOrder reads the column', A.choiceOrder(COLS, 'Sex'), ['F', 'M']);
eq('choiceOrder is null for a plain column', A.choiceOrder(COLS, 'N'), null);

console.log('labels');
eq('groups are renamed for display, in their place', cats({ labels: { '45+': '45 and over' } }), ['35–44', '18–24', '45 and over', '25–34']);
eq('a renamed group keeps its Choice-list place', cats({ order: 'choice', labels: { '18–24': 'Youngest' } }), ['Youngest', '25–34', '35–44', '45+']);
const merged = A.groupAggregate(rows, { dims: ['Age'], measures: ['N'], agg: 'sum', cols: COLS, order: 'choice', labels: { '35–44': 'Adults', '45+': 'Adults' } });
eq('two values renamed alike become one group', merged.categories, ['18–24', '25–34', 'Adults']);
eq('...with their numbers added', merged.series[0].data, [3, 4, 17]);
eq('a custom list may use the new names', cats({ order: 'custom', customOrder: ['Young', '45+'], labels: { '18–24': 'Young' } }), ['Young', '45+', '35–44', '25–34']);
eq('...or the old ones', cats({ order: 'custom', customOrder: ['18–24', '45+'], labels: { '18–24': 'Young' } }), ['Young', '45+', '35–44', '25–34']);
eq('blank or missing names leave the value as it is', A.relabelGroups(['a', 'b'], [{ data: [1, 2] }], { a: '  ', c: 'x' }).categories, ['a', 'b']);
const two = A.groupAggregate(rows, { dims: ['Age', 'Sex'], measures: ['N'], agg: 'sum', cols: COLS, order: 'choice', labels: { '18–24': 'Young' } });
eq('renaming works with a series dimension too', two.categories, ['Young', '25–34', '35–44', '45+']);
eq('...series data stays aligned', two.series.map((s) => `${s.name}:${s.data.join(',')}`), ['M:1,4,5,0', 'F:2,0,3,9']);

// 3.10.15: "Rename groups" also renames the second column's groups, which a chart draws as its legend.
// It renamed only the first column's, so "Wholesale = Cafés" on a Month and Channel chart did nothing.
console.log('labels on the series');
const sales = [
  { Month: '2026-01', Channel: 'Wholesale', Region: 'North', Revenue: 100 }, { Month: '2026-01', Channel: 'Online', Region: 'North', Revenue: 40 },
  { Month: '2026-02', Channel: 'Wholesale', Region: 'South', Revenue: 120 }, { Month: '2026-02', Channel: 'Online', Region: 'North', Revenue: 60 },
  { Month: '2026-02', Channel: 'Retail', Region: 'South', Revenue: 7 },
];
const byChannel = (o) => A.groupAggregate(sales, { dims: ['Month', 'Channel'], measures: ['Revenue'], agg: 'sum', cols: [], ...o });
const shape = (g) => g.series.map((s) => `${s.name}:${s.data.join(',')}`);
const pick = { Wholesale: 'Cafés', Online: 'Web shop' };
const plain = byChannel({ temporalDim: 'Month' });
eq('without labels the legend is the data (what the chart drew before)', shape(plain), ['Wholesale:100,120', 'Online:40,60', 'Retail:0,7']);
const renamedT = byChannel({ temporalDim: 'Month', labels: pick });
eq('a date axis: the legend is renamed', shape(renamedT), ['Cafés:100,120', 'Web shop:40,60', 'Retail:0,7']);
eq('...and the axis is untouched', renamedT.categories, ['2026-01', '2026-02']);
// A text axis takes the ordering path instead of the date one; both end in the same rename.
const byRegion = A.groupAggregate(sales, { dims: ['Region', 'Channel'], measures: ['Revenue'], agg: 'sum', cols: [], order: 'value', labels: pick });
eq('a text axis, largest first: the legend is renamed and the numbers follow their groups', [byRegion.categories, shape(byRegion)], [['South', 'North'], ['Cafés:120,100', 'Web shop:0,100', 'Retail:7,0']]);
eq('the numbers do not move: the total is the same', byChannel({ temporalDim: 'Month', labels: pick }).total, plain.total);
eq('a name nobody mentioned, or a blank one, stays as it is', shape(byChannel({ temporalDim: 'Month', labels: { Online: '  ', Missing: 'x' } })), shape(plain));
const oneName = byChannel({ temporalDim: 'Month', labels: { Wholesale: 'Trade', Online: 'Trade' } });
eq('two series renamed alike become one, in the first one\'s place', oneName.series.map((s) => s.name), ['Trade', 'Retail']);
eq('...with their numbers added', oneName.series[0].data, [140, 180]);
eq('...and nothing is lost', oneName.total, plain.total);
eq('a series renamed to another series\' name joins it', shape(byChannel({ temporalDim: 'Month', labels: { Online: 'Wholesale' } })), ['Wholesale:140,180', 'Retail:0,7']);
const both = A.groupAggregate(sales, { dims: ['Channel', 'Region'], measures: ['Revenue'], agg: 'sum', cols: [], labels: { Online: 'Web shop', North: 'Nord' } });
eq('one list renames both columns\' groups', [both.categories, both.series.map((s) => s.name)], [['Wholesale', 'Web shop', 'Retail'], ['Nord', 'South']]);
eq('a missing number stays missing when two series are added', A.relabelSeries([{ name: 'a', data: [null, 1] }, { name: 'b', data: [null, 2] }], { b: 'a' }), [{ name: 'a', data: [null, 3] }]);
eq('relabelSeries does not touch its input', (() => { const s = [{ name: 'a', data: [1] }, { name: 'b', data: [2] }]; A.relabelSeries(s, { b: 'a' }); return s; })(), [{ name: 'a', data: [1] }, { name: 'b', data: [2] }]);
// Without a second column the series are measures, not groups: a value that happens to match a
// column's name must not rename it.
const measures = A.groupAggregate(sales, { dims: ['Channel'], measures: ['Revenue'], agg: 'sum', cols: [], labels: { Revenue: 'Sales', Online: 'Web shop' } });
eq('a measure keeps its name, the groups still change', [measures.series[0].name, measures.categories], ['Revenue', ['Wholesale', 'Web shop', 'Retail']]);
eq('a count keeps its name', A.groupAggregate(sales, { dims: ['Channel'], measures: [], agg: 'count', cols: [], labels: { Count: 'Rows' } }).series[0].name, 'Count');

// The chart that gets drawn: every cartesian type reads its names from these series, and the legend
// is shown only while there is more than one.
globalThis.document = { getElementById: () => null, documentElement: {} };
globalThis.getComputedStyle = () => ({ getPropertyValue: () => '' });
const { buildOption } = await import(R('src/charts/echarts-adapter.js'));
const chart = (config) => buildOption({ config: { dims: ['Month', 'Channel'], measures: ['Revenue'], agg: 'sum', ...config } }, { rows: sales, columns: [] });
for (const chartType of ['column', 'bar', 'line', 'area']) {
  const o = chart({ chartType, labels: pick });
  eq(`${chartType}: the legend and the series carry the new names`, o.series.map((s) => s.name), ['Cafés', 'Web shop', 'Retail']);
}
eq('stacked: the same', chart({ chartType: 'column', stacked: true, labels: pick }).series.map((s) => [s.name, s.stack]), [['Cafés', 'total'], ['Web shop', 'total'], ['Retail', 'total']]);
eq('merged into one series, the legend is hidden as for any single series', [chart({ chartType: 'line', labels: { Wholesale: 'All', Online: 'All', Retail: 'All' } }).legend.show, chart({ chartType: 'line', labels: pick }).legend.show], [false, true]);
eq('a pie shows the first column\'s groups, renamed', chart({ chartType: 'pie', dims: ['Channel'], labels: pick }).series[0].data.map((d) => d.name), ['Cafés', 'Web shop', 'Retail']);

// 3.23.0 (GitHub issue 15): the second column's groups took their place from the rows in view, so a
// slicer or a split could swap two of them and their colours.
console.log('order of the second column');
const DCOLS = [{ id: 'Month', type: 'Text' }, { id: 'Weekend', type: 'Bool' }, { id: 'N', type: 'Numeric' }, { id: 'Sex', type: 'Choice', widgetOptions: { choices: ['F', 'M'] } }];
const days = [
  { Month: '1', Weekend: false, Sex: 'M', N: 1 }, { Month: '1', Weekend: true, Sex: 'F', N: 2 },
  { Month: '2', Weekend: true, Sex: 'F', N: 4 }, { Month: '2', Weekend: false, Sex: 'M', N: 8 },
];
const second = (list, o = {}) => A.groupAggregate(list, { dims: ['Month', 'Weekend'], measures: ['N'], agg: 'sum', cols: DCOLS, ...o }).series.map((s) => `${s.name}:${s.data.join(',')}@${s.slot}`);
const feb = days.slice(2);
eq('whole table: as the rows come', second(days), ['false:1,8@0', 'true:2,4@1']);
eq('February alone starts with a weekend, and keeps the order all the same', second(feb, { allRows: days, tableRows: days }), ['false:8@0', 'true:4@1']);
eq('a group left on its own keeps its place', second(days.filter((r) => r.Weekend), { allRows: days, tableRows: days }), ['true:2,4@1']);
eq('without the rest of the table, as it was', second(feb), ['true:4@0', 'false:8@1']);
eq('the block\'s own filter keeps the table\'s order too', second(feb, { allRows: feb, tableRows: days }), ['false:8@0', 'true:4@1']);
eq('...and a group it leaves out takes no colour', second(days.filter((r) => r.Weekend), { allRows: days.filter((r) => r.Weekend), tableRows: days }), ['true:2,4@0']);
eq('my own order', second(days, { seriesOrder: 'custom', seriesCustom: ['true'] }), ['true:2,4@0', 'false:1,8@1']);
eq('...typed as Yes and No', second(days, { seriesOrder: 'custom', seriesCustom: ['Yes', 'No'] }), ['true:2,4@0', 'false:1,8@1']);
eq('...or by the new names', second(days, { seriesOrder: 'custom', seriesCustom: ['Weekend'], labels: { Ja: 'Weekend', nein: 'Weekday' } }), ['Weekend:2,4@0', 'Weekday:1,8@1']);
eq('A to Z', second(days, { dims: ['Month', 'Sex'], seriesOrder: 'label' }), ['F:2,4@0', 'M:1,8@1']);
eq('the column\'s Choice list', second(days, { dims: ['Month', 'Sex'], seriesOrder: 'choice' }), ['F:2,4@0', 'M:1,8@1']);
eq('two renamed alike share one place', second(days, { labels: { Yes: 'Day', No: 'Day' } }), ['Day:3,12@0']);
eq('a toggle on the axis answers to Yes and No too', A.groupAggregate(days, { dims: ['Weekend'], measures: ['N'], cols: DCOLS, order: 'custom', customOrder: ['Yes'], labels: { Yes: 'Weekend' } }).categories, ['Weekend', 'false']);
eq('a text column that says Yes is no toggle', A.groupAggregate([{ T: 'true', N: 1 }, { T: 'maybe', N: 2 }], { dims: ['T'], measures: ['N'], labels: { Yes: 'Sure' } }).categories, ['true', 'maybe']);

console.log('breakdown');
const B = await import(R('src/render/breakdown.js'));
const bd = (o) => B.computeBreakdown(rows, 'Age', { col: AGE, ...o }).shown.map(([n, c]) => `${n}:${c}`);
eq('a breakdown still lists the biggest group first by default (ties in row order, as before)', bd({}), ['35–44:2', '18–24:2', '45+:1', '25–34:1']);
eq('...unless told to follow the Choice list', bd({ order: 'choice' }), ['18–24:2', '25–34:1', '35–44:2', '45+:1']);
eq('...and it renames and merges like a chart', bd({ labels: { '35–44': 'Adults', '45+': 'Adults' } }), ['Adults:3', '18–24:2', '25–34:1']);
eq('...and a plain column with no Choice list is unchanged', B.computeBreakdown(rows, 'N', {}).shown.length, 6);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
