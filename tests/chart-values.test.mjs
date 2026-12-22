// Charts: "Show values" puts each value on its column, bar or line point.

import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
globalThis.document = { getElementById: () => null, documentElement: {} };
globalThis.window = {};
globalThis.getComputedStyle = () => ({ getPropertyValue: () => '' });
const { buildOption, imageName, pieRing } = await import(pathToFileURL(resolve(ROOT, 'src/charts/echarts-adapter.js')).href);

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

// A funnel: names and rates by default; "Show values" puts each figure, then the rate, beside its stage.
const funnel = (extra) => buildOption({ id: 'f', type: 'chart', config: { chartType: 'funnel', dims: [], measures: ['A', 'B'], agg: 'sum', ...extra } },
  { rows: [{ A: 200, B: 50 }], columns: [{ id: 'A', label: 'Received' }, { id: 'B', label: 'Paid' }] });
const said = (o, i) => { const s = o.series[0]; return s.label.formatter({ name: s.data[i].name, value: s.data[i].value, dataIndex: i }); };
const plain = funnel({}), shown = funnel({ showValues: true });
ok('funnel: no values by default', said(plain, 0) === 'Received' && /^Paid · 25\s?%$/.test(said(plain, 1))
  && plain.legend.show && !plain.series[0].labelLine.show && plain.series[0].right === '8%');
ok('funnel: value under the first stage', said(shown, 0) === 'Received\n200');
ok('funnel: value before the rate', /^Paid\n50 · 25\s?%$/.test(said(shown, 1)));
ok('funnel: values replace the legend, in a readable colour', !shown.legend.show && shown.series[0].label.color !== '#fff');
ok('funnel by category: value, no rate', /^North\n1.?500$/.test(said(opt({ chartType: 'funnel', showValues: true }), 0)));
ok('funnel: widths follow the figures', shown.series[0].minSize === 4 && plain.series[0].minSize === 4);

// Full numbers, the theme's font and the file name of the picture (3.16.0).
const money = [{ id: 'S', label: 'Sales', type: 'Numeric', widgetOptions: { numMode: 'currency', currency: 'EUR' } }];
const big = [{ R: 'North', S: 90314.25 }, { R: 'South', S: 800 }];
const made = (config, { columns = [], width = 900, data = big } = {}) =>
  buildOption({ id: 'c', type: 'chart', config: { dims: ['R'], measures: ['S'], agg: 'sum', chartType: 'column', showValues: true, ...config } }, { rows: data, columns, width });
const word = (o, i = 0) => o.series[0].label.formatter({ value: o.series[0].data[i], seriesIndex: 0, dataIndex: i });
ok('short by default', word(made({})) === '90.31K');
// The locale decides which sign groups and which marks the decimals.
ok('full: every digit, grouped', /^90[.,]314[.,]25$/.test(word(made({ fullValues: true }))));
ok('full: the column writes it', /^€\s?90[.,]314[.,]25$/.test(word(made({ fullValues: true }, { columns: money }))));
ok('full: a count is a plain count, not money', word(made({ fullValues: true, agg: 'count' }, { columns: money })) === '1');
ok('full: an average of whole numbers stops at two decimals',
  word(made({ fullValues: true, agg: 'avg' }, { columns: [{ id: 'S', label: 'S', type: 'Int' }], data: [{ R: 'A', S: 1 }, { R: 'A', S: 2 }, { R: 'A', S: 2 }] })).replace(',', '.') === '1.67');
const three = { columns: [{ id: 'S', label: 'S', type: 'Numeric', widgetOptions: { numMode: 'decimal', decimals: 3, maxDecimals: 3 } }], data: [{ R: 'A', S: 1.23456 }] };
ok('full: three decimals stay three', word(made({ fullValues: true }, three)).replace(',', '.') === '1.235');
ok('full: flat on a wide chart', !made({ fullValues: true }).series[0].label.rotate && made({ fullValues: true }).grid.top === 16);
const narrow = made({ fullValues: true }, { width: 150 });
ok('full: upright on a narrow chart, with room above', narrow.series[0].label.rotate === 90 && narrow.series[0].label.align === 'left' && narrow.grid.top > 16 + 40);
ok('full: overlapping values are left out, short ones as before', narrow.series[0].labelLayout?.hideOverlap === true && made({}).series[0].labelLayout === undefined);
ok('full: a horizontal bar gets the room it needs', made({ chartType: 'bar', fullValues: true }, { columns: money }).grid.right > 48);
ok('full numbers need "Show values"', !made({ showValues: false, fullValues: true }).series[0].label);
globalThis.getComputedStyle = () => ({ getPropertyValue: (n) => (n === '--ap-font-body' ? 'Georgia, serif' : '') });
ok('chart text takes the body font of the font pairing', made({}).textStyle.fontFamily === 'Georgia, serif' && funnel({}).textStyle.fontFamily === 'Georgia, serif');
globalThis.getComputedStyle = () => ({ getPropertyValue: () => '' });
ok('picture: named after the card', imageName('Revenue by category') === 'Revenue by category.png');
ok('picture: characters a file cannot have are dropped', imageName('Q1/Q2: a*b?') === 'Q1 Q2 a b.png' && imageName('') === 'chart.png');

// Cell text and column labels come from a shared document. A tooltip built here as HTML must show
// them as text, never run them (3.17.0).
{
  const evil = '<img src=x onerror=alert(1)>';
  const tip = (config, data, columns, p) => buildOption({ id: 't', type: 'chart', config: { agg: 'sum', ...config } }, { rows: data, columns }).tooltip.formatter(p);
  const safe = (html) => !html.includes('<img') && html.includes('&lt;img');
  const byName = { dims: ['R'], measures: ['S'] }, one = [{ R: evil, S: 1 }];
  for (const chartType of ['pie', 'doughnut', 'funnel']) {
    ok(chartType + ' tooltip: a cell value is text', safe(tip({ chartType, ...byName }, one, [], { name: evil, value: 1, percent: 100, dataIndex: 0 })));
  }
  const stages = tip({ chartType: 'funnel', dims: [], measures: ['A', 'B'] }, [{ A: 2, B: 1 }],
    [{ id: 'A', label: evil + 'a' }, { id: 'B', label: evil + 'b' }], { name: evil + 'b', value: 1, dataIndex: 1 });
  ok('staged funnel tooltip: every stage name is text', safe(stages) && stages.split('&lt;img').length === 4);
  ok('scatter tooltip: a group name is text', safe(tip({ chartType: 'scatter', dims: ['R'], measures: ['S', 'S'] }, one, [], { seriesName: evil, value: [1, 2] })));
  // Saved settings are shared too: a pattern is not applied to scatter, and column ids are escaped.
  ok('scatter tooltip: a saved pattern adds no HTML', !tip({ chartType: 'scatter', dims: ['R'], measures: ['S', 'S'], numberFormat: `"${evil}"0` }, one, [], { seriesName: 'a', value: [1, 2] }).includes('<img'));
  ok('scatter tooltip: a column id is text', safe(tip({ chartType: 'scatter', dims: ['R'], measures: [evil, evil] }, one, [], { seriesName: 'a', value: [1, 2] })));
}

// A pattern that can't be read changes nothing: full numbers stay full.
{
  const label = (config) => buildOption({ id: 'n', type: 'chart', config: { chartType: 'column', dims: ['R'], measures: ['S'], agg: 'sum', showValues: true, fullValues: true, ...config } },
    { rows: [{ R: 'North', S: 90314 }], columns: [{ id: 'S', type: 'Numeric' }] }).series[0].label.formatter({ value: 90314, dataIndex: 0, seriesIndex: 0 });
  ok('an unreadable pattern leaves the values as they were', label({ numberFormat: '[Red]0' }) === label({}) && !/K/i.test(label({})));
}

// The names beside a pie: the ring shrinks to make room for them, and leaves them to the legend when
// it would get too small (3.19.1). Narrow and tall cards used to show "El…" and "H…".
{
  const names = ['Electronics', 'Home'];
  const pie = (width, height) => buildOption({ id: 'p', type: 'chart', config: { chartType: 'doughnut', dims: ['R'], measures: ['S'], agg: 'sum' } },
    { rows: [{ R: 'Electronics', S: 3 }, { R: 'Home', S: 1 }], width, height }).series[0];
  const wide = pie(500, 260), tight = pie(330, 260), tiny = pie(220, 260);
  ok('a wide card keeps the full ring and its names', wide.radius[1] === '72%' && wide.label.show);
  ok('a narrow card shrinks the ring to fit the names', parseInt(tight.radius[1], 10) < 72 && tight.label.show);
  ok('a very narrow card leaves the names to the legend', !tiny.label.show && !tiny.labelLine.show);
  ok('the hole keeps its share of the ring', Math.abs(parseInt(tight.radius[0], 10) / parseInt(tight.radius[1], 10) - 0.64) < 0.02);
  ok('a card of unknown size is drawn as before', pie(undefined, undefined).radius[1] === '72%' && pieRing(names, 0, 0).labels);
  // The room worked out has to hold the name: half the card, less the lines, less the ring.
  const r = pieRing(names, 330, 260);
  ok('the longest name fits beside the ring', 165 - 34 - (r.outer / 100) * 130 >= 'Electronics'.length * 6.3 - 1);
}

// Rounded ends of a stack, square bars and steady colours (3.23.0, GitHub issue 15).
{
  const { groupColors } = await import(pathToFileURL(resolve(ROOT, 'src/charts/echarts-adapter.js')).href);
  const data = [{ M: '1', W: 'a', N: 5 }, { M: '1', W: 'b', N: 3 }, { M: '2', W: 'a', N: 4 }, { M: '3', W: 'a', N: 2 }, { M: '3', W: 'b', N: -6 }];
  const made2 = (config, rows2 = data, more = {}) => buildOption({ config: { chartType: 'column', dims: ['M', 'W'], measures: ['N'], agg: 'sum', ...config } }, { rows: rows2, columns: [], ...more });
  const ends = (o) => o.series.map((s) => s.data.map((d) => (d && typeof d === 'object' ? d.itemStyle.borderRadius.join('') : '-')).join(' ')).join(' | ');
  const stack = made2({ stacked: true });
  ok('stacked: only the last segment above zero, and the last below, is rounded', ends(stack) === '- 6600 6600 | 6600 - 0066');
  ok('...and the rest of the stack is square', stack.series.every((s) => s.itemStyle.borderRadius === 0));
  ok('...the values are still there', stack.series[1].data[0].value === 3 && stack.series[0].data[0] === 5);
  ok('sideways: the same, to the right and to the left', ends(made2({ stacked: true, chartType: 'bar' })) === '- 0660 0660 | 0660 - 6006');
  ok('side by side: every bar is rounded, as before', made2({}).series.every((s) => s.itemStyle.borderRadius.join('') === '6600' && s.data.every((d) => typeof d === 'number')));
  ok('square corners', ['column', 'bar'].every((chartType) => [true, false].every((stacked) => made2({ chartType, stacked, squareBars: true }).series.every((s) => s.itemStyle.borderRadius.join('') === '0000' && s.data.every((d) => typeof d === 'number')))));
  ok('a stacked area has no ends to round', made2({ chartType: 'area', stacked: true }).series.every((s) => s.data.every((d) => typeof d === 'number')));

  const own = { colors: ['#1', '#2', '#3'] };
  ok('one color per group, in order', made2(own).color.join() === '#1,#2');
  ok('a group on its own keeps its color', made2(own, data.filter((r) => r.W === 'b'), { allRows: data, tableRows: data }).color.join() === '#2');
  ok('without a second column the palette is handed over whole', made2({ ...own, dims: ['M'] }).color.join() === '#1,#2,#3');
  const at = (...slots) => groupColors(slots.map((slot) => ({ slot })), ['#1', '#2', '#3']).join();
  ok('the first and the fourth of four would share a color: the later one takes a free one', at(0, 3) === '#1,#2');
  ok('...not one that is taken', at(0, 1, 3) === '#1,#2,#3');
  ok('more groups than colors: they repeat, as before', at(0, 1, 2, 3) === '#1,#2,#3,#1');
}

console.log(`chart-values: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
