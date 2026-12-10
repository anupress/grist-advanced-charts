// Charts: "Show values" puts each value on its column, bar or line point.

import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
globalThis.document = { getElementById: () => null, documentElement: {} };
globalThis.window = {};
globalThis.getComputedStyle = () => ({ getPropertyValue: () => '' });
const { buildOption } = await import(pathToFileURL(resolve(ROOT, 'src/charts/echarts-adapter.js')).href);

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log(`  FAIL ${name}`); } };

const rows = [{ R: 'North', S: 1200 }, { R: 'South', S: 800 }, { R: 'North', S: 300 }];
const opt = (config) => buildOption({ id: 'c', type: 'chart', config: { dims: ['R'], measures: ['S'], agg: 'sum', ...config } }, { rows, columns: [] });

ok('off by default: no labels', opt({ chartType: 'column' }).series.every((s) => !s.label));
const col = opt({ chartType: 'column', showValues: true });
ok('column: shown above', col.series[0].label?.show && col.series[0].label.position === 'top');
ok('the label is the formatted value', col.series[0].label.formatter({ value: 1500 }) === '1.5K' || /1[.,]5/.test(col.series[0].label.formatter({ value: 1500 })));
ok('an empty value shows nothing', col.series[0].label.formatter({ value: null }) === '');
const bar = opt({ chartType: 'bar', showValues: true });
ok('horizontal bar: shown after the bar', bar.series[0].label.position === 'right');
ok('horizontal bar: room on the right', bar.grid.right === 48);
ok('stacked: inside each segment', opt({ chartType: 'column', showValues: true, stacked: true }).series[0].label.position === 'inside');
ok('line: shown above the point', opt({ chartType: 'line', showValues: true }).series[0].label.position === 'top');

// A funnel: as before by default; "Show values" puts each figure, then the rate, beside its stage.
const funnel = (extra) => buildOption({ id: 'f', type: 'chart', config: { chartType: 'funnel', dims: [], measures: ['A', 'B'], agg: 'sum', ...extra } },
  { rows: [{ A: 200, B: 50 }], columns: [{ id: 'A', label: 'Received' }, { id: 'B', label: 'Paid' }] });
const said = (o, i) => { const s = o.series[0]; return s.label.formatter({ name: s.data[i].name, value: s.data[i].value, dataIndex: i }); };
const plain = funnel({}), shown = funnel({ showValues: true });
ok('funnel: unchanged by default', said(plain, 0) === 'Received' && /^Paid · 25\s?%$/.test(said(plain, 1))
  && plain.legend.show && !plain.series[0].labelLine.show && plain.series[0].right === '8%');
ok('funnel: value under the first stage', said(shown, 0) === 'Received\n200');
ok('funnel: value before the rate', /^Paid\n50 · 25\s?%$/.test(said(shown, 1)));
ok('funnel: values replace the legend, in a readable colour', !shown.legend.show && shown.series[0].label.color !== '#fff');
ok('funnel by category: value, no rate', /^North\n1.?500$/.test(said(opt({ chartType: 'funnel', showValues: true }), 0)));
ok('funnel: widths follow the figures when they are shown', shown.series[0].minSize === 4 && plain.series[0].minSize === '14%');

console.log(`chart-values: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
