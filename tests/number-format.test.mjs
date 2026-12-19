// How figures are written: columns shown as a percentage in Grist.

import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
globalThis.document = { getElementById: () => null, documentElement: {} };
globalThis.window = {};
globalThis.getComputedStyle = () => ({ getPropertyValue: () => '' });
const R = (p) => pathToFileURL(resolve(ROOT, p)).href;
const { setLocale } = await import(R('src/util.js'));
const { buildOption } = await import(R('src/charts/echarts-adapter.js'));
const { computeKpi } = await import(R('src/stats/aggregate.js'));

let pass = 0, fail = 0;
const flat = (s) => (typeof s === 'string' ? s.replace(/[\u00a0\u202f]/g, ' ') : s);
const eq = (name, got, want) => { if (JSON.stringify(flat(got)) === JSON.stringify(want)) pass++; else { fail++; console.log(`  FAIL ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); } };

setLocale('en-US');

// A percent column, in every place that used to write 0.26.
const pct = { id: 'P', label: 'Rate', type: 'Numeric', widgetOptions: { numMode: 'percent' } };
const num = { id: 'S', label: 'Sales', type: 'Numeric' };
const rows = [{ R: 'A', P: 0.2567, S: 1200 }, { R: 'B', P: 0.5, S: 800 }];
const opt = (config, columns = [pct, num]) => buildOption({ id: 'c', type: 'chart', config: { dims: ['R'], measures: ['P'], agg: 'avg', chartType: 'column', ...config } }, { rows, columns, width: 900 });
const c = opt({ showValues: true });
eq('axis', c.yAxis.axisLabel.formatter(0.025), '2.5%');
eq('the axis shows ticks between a column\'s whole percents', opt({}, [{ ...pct, widgetOptions: { numMode: 'percent', decimals: 0, maxDecimals: 0 } }]).yAxis.axisLabel.formatter(0.025), '2.5%');
eq('label, not rounded to 26% on the way', c.series[0].label.formatter({ value: c.series[0].data[0], seriesIndex: 0, dataIndex: 0 }), '25.67%');
eq('tooltip', c.series[0].tooltip.valueFormatter(0.2567), '25.67%');
eq('a count of it is a plain count', opt({ agg: 'count' }).yAxis.axisLabel.formatter(2), '2');
const mixed = opt({ measures: ['P', 'S'] });
eq('mixed with sales, the axis is plain', mixed.yAxis.axisLabel.formatter(1200), '1.2K');
eq('and each tooltip has its own', mixed.series.map((s) => s.tooltip.valueFormatter(0.5)), ['50%', '0.5']);
eq('no category', opt({ dims: [] }).yAxis.axisLabel.formatter(0.25), '25%');
eq('horizontal bars', opt({ chartType: 'bar' }).xAxis.axisLabel.formatter(0.25), '25%');
eq('doughnut', opt({ chartType: 'doughnut' }).tooltip.formatter({ name: 'A', value: 0.2567, percent: 34 }), 'A<br/><b>25.67%</b> (34%)');
const gauge = opt({ chartType: 'gauge', dims: [] }).series[0];
eq('a dial runs to 100%', [gauge.max, gauge.detail.formatter(0.2567)], [1, '25.67%']);
eq('scatter, each axis its own', ((o) => [o.xAxis.axisLabel.formatter(0.5), o.yAxis.axisLabel.formatter(1200)])(opt({ chartType: 'scatter', measures: ['P', 'S'] })), ['50%', '1.2K']);
eq('radar', opt({ chartType: 'radar' }).tooltip.valueFormatter(0.5), '50%');
eq('stat: 0.2567 stays whole only when asked', [false, true].map((precise) => computeKpi([{ P: 0.2567 }], { column: 'P', agg: 'avg', precise }).value), [0.26, 0.2567]);

eq('nothing asked: as before', ((o) => [o.yAxis.axisLabel.formatter(90314.25), o.tooltip.valueFormatter(90314.25)])(opt({ measures: ['S'] })), ['90.31K', '90,314.25']);

console.log(`number-format: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
