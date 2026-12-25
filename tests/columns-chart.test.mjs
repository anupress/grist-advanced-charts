// Charts made of the value columns themselves, running totals and stacks stretched to 100% (3.27.0).
//
// Asked for on the Grist forums again and again: a table with one column per year, a survey with one per
// question, a pupil's scores side by side. Grist's own charts want one row per year.

import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const R = (p) => pathToFileURL(resolve(ROOT, p)).href;
globalThis.document = { getElementById: () => null, documentElement: {} };
globalThis.window = {};
globalThis.getComputedStyle = () => ({ getPropertyValue: () => '' });
const { groupAggregate, columnName } = await import(R('src/stats/aggregate.js'));
const { buildOption } = await import(R('src/charts/echarts-adapter.js'));
const { columnsAcross } = await import(R('src/charts/catalog.js'));
const { evaluateTypes } = await import(R('src/charts/recommend.js'));
const { ownsRow } = await import(R('src/data/record.js'));

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log(`  FAIL ${name}`); } };
const eq = (name, got, want) => { const g = JSON.stringify(got), w = JSON.stringify(want); if (g === w) pass++; else { fail++; console.log(`  FAIL ${name}\n       got  ${g}\n       want ${w}`); } };

const YEARS = ['Y1980', 'Y1990', 'Y2000', 'Y2010'];
const columns = [{ id: 'Town', label: 'Town', type: 'Text' }, { id: 'Built', label: 'Built', type: 'Date' },
  ...YEARS.map((id) => ({ id, label: 'In ' + id.slice(1), type: 'Numeric' }))];
const rows = [
  { id: 1, Town: 'Aachen', Built: '1201-05-01', Y1980: 10, Y1990: 12, Y2000: 9, Y2010: null },
  { id: 2, Town: 'Bonn', Built: '1243-01-01', Y1980: 20, Y1990: null, Y2000: 24, Y2010: '' },
  { id: 3, Town: 'Aachen', Built: '1243-08-01', Y1980: 1, Y1990: 1, Y2000: 1, Y2010: null },
];
const group = (o, list = rows) => groupAggregate(list, { measures: YEARS, agg: 'sum', cols: columns, ...o });
const chart = (config, list = rows) => buildOption({ id: 'c', type: 'chart', config: { measures: YEARS, agg: 'sum', ...config } }, { rows: list, columns });
const drawn = (o) => o.series.map((s) => [s.name, s.data.map((d) => (d && typeof d === 'object' ? d.value : d))]);

// ---- the columns along the axis -------------------------------------------------------------------
eq('without a category every column is a group, under its name in Grist', group({}).categories, ['In 1980', 'In 1990', 'In 2000', 'In 2010']);
eq('one series for all the rows, and a column nobody filled in is a gap, not 0', group({}).series, [{ name: 'Sum', data: [31, 13, 34, null] }]);
eq('they stand as they were picked', group({ measures: ['Y2000', 'Y1980'] }).categories, ['In 2000', 'In 1980']);
eq('with a category, one series per group', drawn(chart({ chartType: 'line', dims: ['Town'], across: true })), [['Aachen', [11, 13, 10, null]], ['Bonn', [20, null, 24, null]]]);
ok('a hole in the middle of a line is crossed', chart({ chartType: 'line', dims: ['Town'], across: true }).series[1].connectNulls === true);
eq('a radar draws one shape per group', chart({ chartType: 'radar', dims: ['Town'], across: true }).series[0].data.map((d) => [d.name, d.value]), [['Aachen', [11, 13, 10, null]], ['Bonn', [20, null, 24, null]]]);
eq('without the choice, the category stays on the axis', drawn(chart({ chartType: 'column', dims: ['Town'] }))[0], ['In 1980', [11, 20]]);
eq('a count of an empty column is 0', group({ agg: 'countv' }).series[0].data, [3, 2, 3, 0]);
eq('an average reads the cells that hold something', group({ agg: 'avg' }).series[0].data, [10.33, 6.5, 11.33, null]);
eq('largest first', group({ order: 'value' }).categories.slice(0, 2), ['In 2000', 'In 1980']);
eq('...and which column stands where goes along', group({ order: 'value' }).columns.slice(0, 2), ['Y2000', 'Y1980']);
eq('an order made for the groups of a category does not touch the columns', group({ order: 'custom', customOrder: ['In 2000'] }).categories, ['In 1980', 'In 1990', 'In 2000', 'In 2010']);
const renamed = group({ labels: { 'In 1980': 'Before', 'In 1990': 'Before', 'In 2000': '2000' } });
eq('renamed, and two renamed alike are added', [renamed.categories, renamed.series[0].data, renamed.columns], [['Before', '2000', 'In 2010'], [44, 34, null], ['Y1980', 'Y2000', 'Y2010']]);
eq('the same list renames the groups in the legend', group({ dims: ['Town'], across: true, labels: { Bonn: 'Bonn am Rhein' } }).series.map((s) => s.name), ['Aachen', 'Bonn am Rhein']);
eq('a category of dates by century-old years: one series each', group({ dims: ['Built'], across: true, period: 'year' }).series.map((s) => [s.name, s.data[0]]), [['1201', 10], ['1243', 21]]);
const one = { dims: ['Town'], across: true, allRows: rows, tableRows: rows };
eq('a group keeps its colour when a slicer leaves it alone', group(one, [rows[1]]).series.map((s) => [s.name, s.slot]), [['Bonn', 1]]);
ok('a pie of the columns starts with the largest', chart({ chartType: 'pie' }).series[0].data[0].name === 'In 2000');
eq('a percentage column writes its own values', (() => {
  const cols = [{ id: 'A', label: 'A', type: 'Numeric', widgetOptions: { numMode: 'percent' } }, { id: 'B', label: 'B', type: 'Numeric' }];
  const o = buildOption({ config: { chartType: 'column', measures: ['A', 'B'], agg: 'sum' } }, { rows: [{ A: 0.25, B: 3 }], columns: cols });
  return [0, 1].map((i) => o.series[0].tooltip.valueFormatter(o.series[0].data[i], i).replace(/\s/g, ''));   // 25 % in some places
})(), ['25%', '3']);

console.log('  which charts can');
const can = (sel) => evaluateTypes(columns, { agg: 'sum', ...sel }).filter((e) => e.enabled).map((e) => e.id);
ok('two columns and no category: everything but a radar', can({ dims: [], measures: YEARS.slice(0, 2) }).includes('line') && !can({ dims: [], measures: YEARS.slice(0, 2) }).includes('radar'));
ok('three make a radar', can({ dims: [], measures: YEARS.slice(0, 3) }).includes('radar'));
eq('one column and no category is still a dial', can({ dims: [], measures: ['Y1980'] }), ['gauge']);
eq('the recommended type is the one it was', evaluateTypes(columns, { dims: [], measures: YEARS, agg: 'sum' }).filter((e) => e.recommended).map((e) => e.id), ['scatter']);
eq('the option needs one category, two columns and a chart with an axis', [
  columnsAcross({ chartType: 'line', dims: ['Town'], measures: YEARS, across: true }), columnsAcross({ chartType: 'line', dims: ['Town'], measures: YEARS }),
  columnsAcross({ chartType: 'line', dims: ['Town', 'Built'], measures: YEARS, across: true }), columnsAcross({ chartType: 'pie', dims: ['Town'], measures: YEARS, across: true }),
  columnsAcross({ chartType: 'funnel', dims: [], measures: YEARS }), columnsAcross({ measures: YEARS })], [true, false, false, false, false, true]);
eq('repeated per record, a chart of the row\'s own columns is about the row', [
  ownsRow({ type: 'chart', config: { chartType: 'radar', measures: YEARS } }), ownsRow({ type: 'chart', config: { chartType: 'column', dims: ['Town'], measures: YEARS } }),
  ownsRow({ type: 'chart', config: { chartType: 'funnel', measures: YEARS } }), ownsRow({ type: 'livetable', config: {} }), ownsRow({ type: 'map', config: {} })], [true, false, false, true, false]);

// ---- running totals ---------------------------------------------------------------------------------
console.log('  names around a radar');
const names = ['Speed', 'Quality', 'Price', 'Service', 'Range'];
const { radarWeb } = await import(R('src/charts/echarts-adapter.js'));
eq('room enough: as before', radarWeb(names, 560, 300), { radius: 64, names });
eq('without a size too', radarWeb(names), { radius: 64, names });
const tight = radarWeb(names, 178, 230);
ok('a narrow card gets a smaller web instead of cut names', tight.radius < 64 && tight.radius >= 32 && tight.names.join() === names.join());
const long = radarWeb(['Speed', 'Customer satisfaction overall', 'Price', 'Service', 'Donaudampfschifffahrtsgesellschaft'], 320, 260);
ok('long names go on more lines', long.names[1].split('\n').length > 1 && long.names[1].replace(/\n/g, ' ') === 'Customer satisfaction overall' && long.names[0] === 'Speed');
ok('one word that is too long is shortened', /^Donau.*…$/.test(long.names[4]) && long.radius >= 32);
console.log('  running totals');
const days = [['2026-01-05', 100.005, 'A'], ['2026-01-20', 50, 'B'], ['2026-03-02', 25, 'A'], ['2026-04-01', 10, 'A']].map(([D, N, S], i) => ({ id: i, D, N, S }));
const dayCols = [{ id: 'D', label: 'Day', type: 'Date' }, { id: 'N', label: 'Net', type: 'Numeric' }, { id: 'S', label: 'Shop', type: 'Text' }];
const run = (o) => groupAggregate(days, { dims: ['D'], measures: ['N'], agg: 'sum', cols: dayCols, period: 'month', running: true, ...o });
eq('each month adds the ones before it, an empty one stays level', run({}).series[0].data, [150.01, 150.01, 175.01, 185.01]);
eq('rounded once, at the end', run({ precise: true }).series[0].data, [150.005, 150.005, 175.005, 185.005]);
eq('the last two months still hold what came before', run({ limit: 2 }).series[0].data, [175.01, 185.01]);
eq('every group runs on its own', run({ dims: ['D', 'S'] }).series.map((s) => [s.name, s.data]), [['A', [100.01, 100.01, 125.01, 135.01]], ['B', [50, 50, 50, 50]]]);
eq('a count of rows runs too', run({ measures: [], agg: 'count' }).series[0].data, [2, 2, 3, 4]);
eq('an average does not', run({ agg: 'avg' }).series[0].data, groupAggregate(days, { dims: ['D'], measures: ['N'], agg: 'avg', cols: dayCols, period: 'month' }).series[0].data);
eq('along the columns', group({ running: true }).series[0].data, [31, 44, 78, null]);
ok('a pie takes no notice of it', buildOption({ config: { chartType: 'pie', dims: ['S'], measures: ['N'], running: true } }, { rows: days, columns: dayCols }).series[0].data[0].value === 135.01);

// ---- stacks stretched to 100% --------------------------------------------------------------------------
console.log('  shares');
const share = (o = {}, list = rows) => chart({ chartType: 'column', dims: ['Town'], across: true, stacked: true, percentStack: true, ...o }, list);
eq('every stack comes to 100', [0, 2].map((i) => share().series.reduce((sum, s) => sum + (s.data[i]?.value ?? s.data[i] ?? 0), 0)), [100, 100]);
eq('the axis runs from 0 to 100%', [share().yAxis.min, share().yAxis.max, share().yAxis.axisLabel.formatter(40)], [0, 100, '40%']);
eq('the tooltip says the value and its share', share().series[0].tooltip.valueFormatter(share().series[0].data[0], 0), '11 (35.5%)');
eq('the label says the share, and none on a sliver', (() => { const f = share({ showValues: true }).series[0].label.formatter; return [f({ value: 35.48, dataIndex: 0 }), f({ value: 2.1, dataIndex: 0 }), f({ value: null })]; })(), ['35%', '', '']);
ok('bars: the horizontal axis', share({ chartType: 'bar' }).xAxis.max === 100 && share({ chartType: 'bar' }).yAxis.max === undefined);
ok('only while the series are stacked', chart({ chartType: 'column', dims: ['Town'], across: true, percentStack: true }).yAxis.max === undefined);
const below = share({}, [{ Town: 'A', Y1980: 30 }, { Town: 'B', Y1980: -10 }]);
eq('a part below zero counts by its size', [below.series.map((s) => s.data[0].value ?? s.data[0]), below.yAxis.min], [[75, -25], -100]);

// ---- names from Grist ------------------------------------------------------------------------------------
console.log('  names');
const priced = [{ id: 'Unit_price', label: 'Unit price', type: 'Numeric' }, { id: 'Units_sold', label: 'Units sold', type: 'Numeric' }, { id: 'P', label: 'Product', type: 'Text' }];
const goods = [{ P: 'Tea', Unit_price: 4, Units_sold: 10 }, { P: 'Mate', Unit_price: 6, Units_sold: 3 }];
eq('a legend shows the column\'s name, not its id', buildOption({ config: { chartType: 'column', dims: ['P'], measures: ['Unit_price', 'Units_sold'] } }, { rows: goods, columns: priced }).series.map((s) => s.name), ['Unit price', 'Units sold']);
const dots = buildOption({ config: { chartType: 'scatter', dims: ['P'], measures: ['Unit_price', 'Units_sold'] } }, { rows: goods, columns: priced });
eq('so do the axes of a scatter', [dots.xAxis.name, dots.yAxis.name], ['Unit price', 'Units sold']);
eq('a column that is gone keeps its id', columnName(priced, 'Gone'), 'Gone');

console.log(`columns-chart: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
