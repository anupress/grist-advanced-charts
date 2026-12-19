// How figures are written: a block's own pattern, and columns shown as a percentage in Grist.

import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
globalThis.document = { getElementById: () => null, documentElement: {} };
globalThis.window = {};
globalThis.getComputedStyle = () => ({ getPropertyValue: () => '' });
const R = (p) => pathToFileURL(resolve(ROOT, p)).href;
const { formatPattern: f, validPattern, patternPresets, fmtValue } = await import(R('src/number-format.js'));
const { setLocale } = await import(R('src/util.js'));
const { buildOption } = await import(R('src/charts/echarts-adapter.js'));
const { computeKpi } = await import(R('src/stats/aggregate.js'));

let pass = 0, fail = 0;
const flat = (s) => (typeof s === 'string' ? s.replace(/[\u00a0\u202f]/g, ' ') : s);
const eq = (name, got, want) => { if (JSON.stringify(flat(got)) === JSON.stringify(want)) pass++; else { fail++; console.log(`  FAIL ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); } };

setLocale('en-US');
for (const [n, p, want] of [
  [0.257, '0.0%', '25.7%'], [0.257, '0%', '26%'], [0.285, '0%', '29%'], [25.7, '0.0\\%', '25.7%'], [25.7, '0.0"%"', '25.7%'],
  [1234.5, '#,##0', '1,235'], [1234.5, '0.00', '1234.50'], [1.2, '0.##', '1.2'], [7, '000', '007'],
  [1234.5, '$#,##0.00', '$1,234.50'], [12, '0 "pcs; all"', '12 pcs; all'],
  [1234567, '0.0,,"M"', '1.2M'], [1234, '#,##0.0,"K"', '1.2K'], [1234567890, '#,##0,', '1,234,568'],
  [-1234, '#,##0', '-1,234'], [-1234, '#,##0;(#,##0)', '(1,234)'], [0, '0;-0;"none"', 'none'], [-0.2, '0', '0'], [-5, '$0', '-$5'],
  [2500000, '[>=1000000]0.0,,"M";[>=1000]0.0,"K";0', '2.5M'], [2500, '[>=1000000]0.0,,"M";[>=1000]0.0,"K";0', '2.5K'], [25, '[>=1000000]0.0,,"M";[>=1000]0.0,"K";0', '25'],
  [1234567.5, '# ##0.00', '1,234,567.50'], [1234, '# ##0 "pcs"', '1,234 pcs'], [1234567, '#,##0,.0', '1,234.6'], [1234567, '0.0,,', '1.2'], [1234, '#,#', '1,234'],
  [-3, '0;;"none"', ''], [0, '0;;"none"', 'none'], [3, '0;;"none"', '3'],
  [-3, '[<0]"down" 0;0', '-down 3'], [null, '0%', '—'], ['', '0%', '—'],
]) eq(`${n} as ${p}`, f(n, p), want);
for (const p of ['', 'abc', '"open 0', '0\\', '0.0.0', '0 0', '0,00', '# ##0,00', '0,0%', 'dd/mm/yyyy', '0.00E+00', '[Red]0', '0;0;0;0', '*00#', `0.${'0'.repeat(21)}`]) eq(`cannot be read: ${p}`, validPattern(p), false);
eq('an unreadable pattern leaves the usual way', fmtValue(1234.5, { pattern: '"open 0' }), '1,234.5');

setLocale('fr-FR', 'EUR');
eq('French percent', f(0.257, '0.0%'), '25,7 %');
eq('French separators', f(1234.5, '#,##0.00 "€"'), '1 234,50 €');
eq('French presets', flat(f(1234.5, patternPresets().currency)), '1 234,50 €');
setLocale('en-US', 'USD');
eq('English presets', Object.entries(patternPresets()).map(([, p]) => f(1234567, p)), ['123456700.0%', '1,234,567', '1,234,567.00', '$1,234,567.00', '1,234.6K', '1.2M']);
setLocale('de-CH', 'CHF');
eq('every preset can be read', Object.values(patternPresets()).every(validPattern), true);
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

// The chart's own pattern.
const own = opt({ numberFormat: '#,##0.0,"K"', measures: ['S'], agg: 'sum', showValues: true });
eq('pattern: axis, label and tooltip', [own.yAxis.axisLabel.formatter(1200), own.series[0].label.formatter({ value: 1200, seriesIndex: 0, dataIndex: 0 }), own.series[0].tooltip.valueFormatter(1200)], ['1.2K', '1.2K', '1.2K']);
eq('pattern: wins over the column', opt({ numberFormat: '0.000' }).yAxis.axisLabel.formatter(0.2567), '0.257');
eq('pattern: its text is escaped in an HTML tooltip', opt({ chartType: 'pie', numberFormat: '0"<b>"' }).tooltip.formatter({ name: 'A', value: 3, percent: 1 }).includes('3&lt;b&gt;'), true);
eq('pattern: left out of a scatter', opt({ chartType: 'scatter', measures: ['P', 'S'], numberFormat: '0"x"' }).xAxis.axisLabel.formatter(0.5), '50%');
eq('nothing asked: as before', ((o) => [o.yAxis.axisLabel.formatter(90314.25), o.tooltip.valueFormatter(90314.25)])(opt({ measures: ['S'] })), ['90.31K', '90,314.25']);

console.log(`number-format: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
