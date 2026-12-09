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

console.log(`chart-values: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
