// Builds ECharts options from a chart block config + dataset, and renders/updates.
// Uses the global `echarts` (vendored). Reads theme colors from CSS variables so charts
// restyle instantly when the palette changes.

import { groupAggregate, scatterPoints, aggregate, cellReader, columnName, COUNTING } from '../stats/aggregate.js';
import { periodNames } from '../stats/periods.js';

// Chart types whose shape claims to show a whole. Treemap is included for the same reason as pie;
// funnel is not, because its stages are a sequence rather than a partition of one total.
const WHOLE_SHAPED = new Set(['pie', 'doughnut', 'treemap']);
import { getChartType, CARTESIAN, SINGLE_SERIES, columnsAcross } from './catalog.js';
import { currentSeriesColors, readVar } from '../theme/apply.js';
import { fmtNumber, formatCellValue, pctText, escapeHtml, el, fileName, saveBlob } from '../util.js';
import { fmtValue, isPercent, validPattern } from '../number-format.js';

import { tr, trn } from '../i18n.js';
const ec = () => window.echarts;

function palette(block) {
  if (block?.config?.colors && block.config.colors.length) return block.config.colors;
  return currentSeriesColors();
}
const axisText = () => readVar('--ap-text-soft') || '#5b6076';
const gridLine = () => readVar('--ap-border') || '#e6e8f0';
const fmt = (v) => fmtNumber(v, { compact: true });

// "Show values" with full numbers: the value as its column writes it in Grist (currency and
// decimals), never shortened. Without a number format it gets grouped digits and up to two
// decimals. A count is a plain count, whatever the column is.
export function fullValue(v, col, agg) {
  const o = col?.widgetOptions || {};
  if (!COUNTING.has(agg) && (o.numMode || o.decimals != null || o.maxDecimals != null)) return formatCellValue(Number(v), col);
  return fmtNumber(v, {});
}
/**
 * How each of a chart's values is written (number-format.js). `of(i)` writes the i-th one; `all` the
 * scale they share, an axis or a dial, which reads in percent only when every value does.
 */
function writers(cfg, columns) {
  const agg = cfg.agg || 'sum', pattern = validPattern(cfg.numberFormat) ? cfg.numberFormat : null;
  const cols = (cfg.measures || []).map((m) => columns?.find((c) => c.id === m));
  const percent = cols.map((c) => isPercent(c, agg));
  const of = (i) => (v, compact = false) => fmtValue(v, { col: cols[i], agg, pattern }, () => fmtNumber(v, { compact }));
  // Ticks fall between the column's own decimals: 2.5% would read 3%.
  const shared = percent.length && percent.every(Boolean) ? { type: 'Numeric', widgetOptions: { numMode: 'percent' } } : null;
  return { of, own: (i) => !!pattern || !!percent[i], any: !!pattern || percent.some(Boolean), percent: !!shared,
    all: (v, compact = false) => fmtValue(v, { col: shared, agg, pattern }, () => fmtNumber(v, { compact })) };
}
// Canvas text takes no font from the page, so a chart names the theme's body font itself. Left
// alone, ECharts writes Microsoft YaHei on Windows, whatever font pairing is picked.
const chartFont = () => readVar('--ap-font-body') || undefined;

function baseGrid(showLegend) {
  return { left: 8, right: 16, top: showLegend ? 38 : 16, bottom: 6, containLabel: true };
}
function legendCfg(show) {
  return { show, top: 6, type: 'scroll', icon: 'roundRect', itemWidth: 11, itemHeight: 11,
           textStyle: { color: axisText(), fontSize: 12 } };
}
function tooltipCfg(trigger = 'axis', say = (v) => fmtNumber(v, {})) {
  return { trigger, appendToBody: true, valueFormatter: (v) => say(v),   // ECharts escapes this one; a `formatter` must do it itself
           backgroundColor: readVar('--ap-surface') || '#fff', borderColor: gridLine(),
           textStyle: { color: readVar('--ap-text') || '#1f2233' }, extraCssText: 'border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.12);' };
}
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MON = [tr('Jan'), tr('Feb'), tr('Mar'), tr('Apr'), tr('May'), tr('Jun'), tr('Jul'), tr('Aug'), tr('Sep'), tr('Oct'), tr('Nov'), tr('Dec')];
// A category axis built from a Date column arrives as raw ISO strings. Twelve of "2025-01-01" is
// long enough to trip the rotation heuristic below, so a simple monthly trend rendered as a wall
// of angled timestamps. Shortening to "Jan"/"Feb" (or "Jan 25" when the range crosses a year, or
// "12 Aug" for daily data) is both readable and short enough that rotation stops being needed.
// Safe to do here because groupAggregate has already sorted temporal categories lexically — this
// only changes how they are LABELLED, never their order.
function shortenDateCategories(cats) {
  if (cats.length < 2 || !cats.every((c) => ISO_DATE.test(String(c)))) return cats;
  const sameYear = new Set(cats.map((c) => String(c).slice(0, 4))).size === 1;
  const monthly = cats.every((c) => String(c).slice(8, 10) === '01');
  return cats.map((c) => {
    const s = String(c);
    const mon = MON[Number(s.slice(5, 7)) - 1] || s.slice(5, 7);
    const yy = s.slice(2, 4);
    if (monthly) return sameYear ? mon : `${mon} ${yy}`;
    return sameYear ? `${Number(s.slice(8, 10))} ${mon}` : `${Number(s.slice(8, 10))} ${mon} ${yy}`;
  });
}

const catAxis = (data, { rotate = 0, showAll = false, titles = null } = {}) => ({
  type: 'category', data, boundaryGap: true,
  // The tooltip has room for all of it: "December 2026" where the axis says "Dec".
  ...(titles ? { axisPointer: { label: { formatter: (p) => titles[p.seriesData?.[0]?.dataIndex] ?? p.value } } } : {}),
  axisLine: { lineStyle: { color: gridLine() } }, axisTick: { show: false },
  // showAll forces every category label to render (interval:0) — used once we've rotated them
  // enough to fit. Otherwise let echarts drop overlapping labels rather than overprint them into
  // an unreadable smear. (echarts' default hides labels that collide, which on 6 longish names
  // like "Emily Johnson" left only 2 of them visible — the bug this addresses.)
  axisLabel: { color: axisText(), fontSize: 11, rotate, hideOverlap: !showAll, interval: showAll ? 0 : 'auto' },
});
const valAxis = (say = fmt) => ({
  type: 'value', splitLine: { lineStyle: { color: gridLine(), type: 'dashed' } },
  axisLabel: { color: axisText(), fontSize: 11, formatter: (v) => say(v, true) }, axisLine: { show: false }, axisTick: { show: false },
});

export function buildOption(block, ctx) {
  const option = chartOption(block, ctx);
  return { ...option, textStyle: { fontFamily: chartFont(), ...option.textStyle } };
}

/**
 * One colour per group of a second column: the colour of its place among all of them, so "true" stays
 * green when a slicer leaves it on its own. With more groups than colours two of them share one, and a
 * slicer can leave just those two: the later one then takes a colour nobody in view has.
 */
export function groupColors(series, colors) {
  const want = series.map((s, i) => (s.slot ?? i) % colors.length);
  if (series.length > colors.length) return want.map((k) => colors[k]);
  const taken = new Set();
  const first = want.map((k) => (taken.has(k) ? null : (taken.add(k), k)));
  const spare = colors.map((_, k) => k).filter((k) => !taken.has(k));
  return first.map((k) => colors[k ?? spare.shift()]);
}

// Series that are groups of a column have a colour of their own, the value columns take them in turn.
const colorsFor = (series, colors) => (series[0]?.slot != null ? groupColors(series, colors) : colors);

function chartOption(block, ctx) {
  const cfg = block.config || {};
  const rows = ctx.rows || [];
  const type = cfg.chartType || 'column';
  const colors = palette(block);
  const stacked = !!cfg.stacked;
  const smooth = cfg.smooth !== false;

  const write = writers(cfg, ctx.columns);
  if (type === 'scatter') return scatterOption(cfg, rows, colors, writers({ ...cfg, numberFormat: null, agg: null }, ctx.columns), ctx.columns);
  if (type === 'gauge') return gaugeOption(cfg, rows, colors, write, ctx.columns);
  if (type === 'radar') return radarOption(cfg, rows, colors, ctx, write);
  // Checked before groupAggregate, which needs a dimension to group by and has none here.
  if (isMeasureFunnel(cfg)) return funnelOption(measureFunnelData(cfg, rows, ctx.columns), colors, { staged: true, showValues: !!cfg.showValues, write });

  const g = groupAggregate(rows, {
    dims: cfg.dims || [], measures: cfg.measures || [], agg: cfg.agg || 'sum',
    // So a chart grouped by a Reference column is labelled with names rather than row ids.
    cols: ctx.columns,
    sortByValue: cfg.sortByValue ?? SINGLE_SERIES.has(type), limit: cfg.limit || 0,
    order: cfg.order, customOrder: cfg.customOrder, labels: cfg.labels,
    seriesOrder: cfg.seriesOrder, seriesCustom: cfg.seriesCustom, allRows: ctx.allRows, tableRows: ctx.tableRows,
    // An empty month is a gap to see on an axis. In a pie it would be a slice of nothing.
    period: cfg.period, seriesPeriod: cfg.seriesPeriod, fillPeriods: !SINGLE_SERIES.has(type),
    across: columnsAcross(cfg), running: !!cfg.running && CARTESIAN.has(type),
    // A pie or doughnut asserts parts-of-a-whole by its shape, so truncating the tail draws a
    // complete circle out of incomplete data — an 8-category pie limited to 5 showed 83% of the
    // total and looked like all of it. Pooling the remainder keeps the circle honest. Bars and
    // lines make no such claim, so there a limit still simply means "top N".
    otherLabel: WHOLE_SHAPED.has(type) ? (cfg.period && cfg.order !== 'value' ? tr('Earlier') : tr('Other')) : null,
    // Full numbers keep every decimal the column shows, not two, and so does 0.2567 shown as 25.67%.
    precise: write.any || !!(cfg.showValues && cfg.fullValues),
  });

  // Display labels only — the aggregation above already used the raw values.
  const dates = g.unit ? periodNames(g.categories) : null;
  const cats = dates ? dates.short : shortenDateCategories(g.categories);
  if (g.seriesUnit) { const { short } = periodNames(g.series.map((s) => s.name)); g.series = g.series.map((s, i) => ({ ...s, name: short[i] })); }

  if (SINGLE_SERIES.has(type)) {
    const data = cats.map((c, i) => ({ name: c, value: g.series[0]?.data[i] ?? 0 }));
    const say = g.columns ? write.all : write.of(0);
    if (type === 'treemap') return treemapOption(data, colors, say);
    if (type === 'funnel') return funnelOption(data, colors, { showValues: !!cfg.showValues, write });
    return pieOption(data, colors, type === 'doughnut', say, ctx);
  }

  // Cartesian: column / bar / line / area
  const isBar = type === 'bar';
  const isLineish = type === 'line' || type === 'area';
  const showLegend = g.series.length > 1;
  // Every stack stretched to 100% (3.27.0): what each part is of its column, whatever the column comes to. A
  // part below zero counts by its size, as in a spreadsheet.
  const share = stacked && !!cfg.percentStack;
  const amounts = g.series.map((s) => s.data);
  if (share) {
    const whole = cats.map((_, i) => amounts.reduce((sum, d) => sum + Math.abs(Number(d[i]) || 0), 0));
    g.series = g.series.map((s) => ({ ...s, data: s.data.map((v, i) => (v == null || !whole[i] ? null : (v / whole[i]) * 100)) }));
  }
  const percent = (v, digits) => pctText(Number(v.toFixed(digits)));
  // Category-axis label strategy: rotate when labels are long or numerous so they stop overlapping,
  // and force every one to show while rotation keeps them legible. Only past ~18 categories do we
  // fall back to letting echarts hide overlaps — beyond that even angled labels become a wall.
  const nCats = g.categories.length;
  const maxLabelLen = cats.reduce((m, c) => Math.max(m, String(c).length), 0);
  // Rotate only when the labels genuinely will not fit flat. Judge that on the total width they
  // need — count AND length together — rather than on either alone: a bare "more than 8 categories"
  // rule tilted twelve three-letter month labels that had room to spare, while six names like
  // "Emily Johnson" must still tilt. At 11px a card's axis fits roughly 55 characters laid flat.
  const flatWidth = nCats * (maxLabelLen + 1);
  const catRotate = flatWidth > 55 ? (maxLabelLen > 14 || nCats > 12 ? 45 : 30) : 0;
  const showAllCats = catRotate > 0 && nCats <= 18;

  // Values on the marks, when the author asks: above a column or a line point, after a horizontal
  // bar, and inside each segment when series are stacked, where outside they would pile up. Short
  // like the axis (90.31K), or in full, as their column writes them.
  // A pattern of the chart's own can be as wide as a full number, so it gets the same room.
  const full = !share && !!(cfg.showValues && (cfg.fullValues || validPattern(cfg.numberFormat)));
  // Which column a value belongs to: along an axis of columns each place is one of its own, and with a
  // second category the series share the first measure.
  const places = g.columns?.map((id) => cfg.measures.indexOf(id));
  const measureOf = (p) => (places ? places[p.dataIndex] ?? 0 : cfg.dims?.[1] ? 0 : p.seriesIndex);
  const said = (p) => {
    // A sliver has no room for its share. The tooltip says it.
    if (share) return p.value == null || Math.abs(p.value) < 4 ? '' : percent(p.value, 0);
    const i = measureOf(p);
    return p.value == null ? '' : full && !write.own(i) ? fullValue(p.value, ctx.columns?.find((c) => c.id === cfg.measures?.[i]), cfg.agg || 'sum') : write.of(i)(p.value, true);
  };
  const valueLabel = cfg.showValues
    ? { show: true, fontSize: 11, formatter: said,
      ...(stacked && !isLineish ? { position: 'inside' } : { position: isBar ? 'right' : 'top', color: axisText() }) }
    : undefined;
  // A full number can be wider than its column. Then every value stands upright on its mark, and
  // the plot leaves room above the tallest one. About 6px a character at 11px.
  const labelPx = full ? 4 + 6 * Math.max(0, ...g.series.flatMap((s, si) => s.data.map((v, di) => said({ value: v, seriesIndex: si, dataIndex: di }).length))) : 0;
  const slot = ((ctx.width || 600) - 60) / Math.max(1, nCats) / (stacked || isLineish ? 1 : Math.max(1, g.series.length));
  const upright = full && !isBar && labelPx > slot;
  if (upright) Object.assign(valueLabel, { rotate: 90, verticalAlign: 'middle', align: stacked && !isLineish ? 'center' : 'left' });
  const fit = full ? { labelLayout: { hideOverlap: true } } : {};
  // Only the outer end of a bar is rounded. In a stack that is the last segment with something in it,
  // above zero and below it: rounded one by one, each segment left a notch under the next (issue 15).
  const round = cfg.squareBars ? 0 : 6;
  const outer = isBar ? [0, round, round, 0] : [round, round, 0, 0];
  const outerBelow = isBar ? [round, 0, 0, round] : [0, 0, round, round];
  const ends = stacked && round && !isLineish ? cats.map((_, i) => {
    const end = { above: -1, below: -1 };
    g.series.forEach((s, si) => { const v = Number(s.data[i]) || 0; if (v > 0) end.above = si; else if (v < 0) end.below = si; });
    return end;
  }) : null;
  const segment = (v, si, i) => (ends[i].above === si ? { value: v, itemStyle: { borderRadius: outer } }
    : ends[i].below === si ? { value: v, itemStyle: { borderRadius: outerBelow } } : v);
  const series = g.series.map((s, si) => {
    const tooltip = { valueFormatter: (v, i) => {
      const say = write.of(measureOf({ seriesIndex: si, dataIndex: i }));
      return !share ? say(v) : v == null ? say(amounts[si][i]) : `${say(amounts[si][i])} (${percent(v, 1)})`;
    } };
    if (isLineish) {
      // A month without an average is crossed, not a hole: a point between two holes would not be drawn at all.
      return { name: s.name, type: 'line', data: s.data, smooth, connectNulls: !!(g.unit || g.columns), symbol: 'circle', symbolSize: 6,
        showSymbol: g.categories.length <= 14, lineStyle: { width: 3 },
        areaStyle: type === 'area' ? { opacity: 0.18 } : undefined,
        stack: stacked ? 'total' : undefined, emphasis: { focus: 'series' }, tooltip, label: valueLabel, ...fit };
    }
    return { name: s.name, type: 'bar', data: ends ? s.data.map((v, i) => segment(v, si, i)) : s.data, stack: stacked ? 'total' : undefined,
      barMaxWidth: 46, itemStyle: { borderRadius: ends ? 0 : outer }, emphasis: { focus: 'series' }, tooltip, label: valueLabel, ...fit };
  });

  const values = !share ? valAxis(write.all) : { ...valAxis((v) => pctText(v)), min: g.series.some((s) => s.data.some((v) => v < 0)) ? -100 : 0, max: 100 };
  return {
    color: colorsFor(g.series, colors), animationDuration: 600, animationEasing: 'cubicOut',
    // A value after the longest horizontal bar needs room the plain grid does not leave, and so
    // does an upright one above the tallest column.
    grid: { ...baseGrid(showLegend), ...(valueLabel && isBar && !stacked ? { right: full ? Math.max(48, labelPx + 8) : 48 } : {}),
      ...(upright && !stacked ? { top: baseGrid(showLegend).top + labelPx } : {}) },
    legend: legendCfg(showLegend), tooltip: tooltipCfg('axis'),
    xAxis: isBar ? values : catAxis(cats, { rotate: catRotate, showAll: showAllCats, titles: dates?.long }),
    // A category y axis starts at the bottom, so a horizontal bar read its groups upwards: "Largest
    // first" put the largest last to a reader, A to Z read Z first, a Choice list ran backwards.
    // Inverted, the first group is the top bar, the way a list (and a breakdown) reads.
    yAxis: isBar ? { ...catAxis(cats, { showAll: nCats <= 18, titles: dates?.long }), inverse: true } : values,
    series,
  };
}

// How wide a name is drawn at the 11px of a pie or a radar. Where there is no canvas (the tests), an estimate.
let ruler = null;
function textWidth(text) {
  ruler ||= globalThis.document?.createElement?.('canvas').getContext?.('2d') || null;
  if (!ruler) return text.length * 6.3;
  ruler.font = `11px ${chartFont()}`;
  return ruler.measureText(text).width;
}
/**
 * The names beside a pie need room, and ECharts cuts them to "El…" when a card is narrow for its
 * height. The ring shrinks to make that room. Where it would get too small to read, the names are
 * left to the legend underneath, which lists every slice anyway.
 */
export function pieRing(names, width, height) {
  if (!width || !height) return { outer: 72, labels: true };
  const half = Math.min(width, height) / 2;   // what ECharts takes a radius percentage from
  const longest = Math.max(0, ...names.map((n) => textWidth(String(n ?? ''))));
  const room = width / 2 - 34 - longest;      // the label lines, their gap and ECharts' edge margin
  if (room >= half * 0.72) return { outer: 72, labels: true };
  if (room >= half * 0.4) return { outer: Math.floor((room / half) * 100), labels: true };
  return { outer: 72, labels: false };
}
function pieOption(data, colors, doughnut, say, size = {}) {
  const ring = pieRing(data.map((d) => d.name), size.width, size.height);
  return {
    color: colors, tooltip: { ...tooltipCfg('item'), formatter: (p) => `${escapeHtml(p.name)}<br/><b>${escapeHtml(say(p.value))}</b> (${p.percent}%)` },
    legend: { ...legendCfg(true), top: 'bottom', left: 'center' },
    series: [{ type: 'pie', radius: [doughnut ? `${Math.round(ring.outer * 0.64)}%` : '0%', `${ring.outer}%`], center: ['50%', '46%'],
      avoidLabelOverlap: true, itemStyle: { borderColor: readVar('--ap-surface') || '#fff', borderWidth: 2, borderRadius: 6 },
      label: { show: ring.labels, color: axisText(), fontSize: 11 }, labelLine: { show: ring.labels, length: 8, length2: 8 },
      data, animationType: 'scale', animationEasing: 'elasticOut' }],
  };
}
function treemapOption(data, colors, say) {
  return { color: colors, tooltip: tooltipCfg('item', say),
    series: [{ type: 'treemap', roam: false, nodeClick: false, breadcrumb: { show: false },
      itemStyle: { borderColor: readVar('--ap-surface') || '#fff', borderWidth: 2, gapWidth: 2, borderRadius: 4 },
      label: { color: '#fff', fontSize: 12, fontWeight: 600 }, data: data.map((d, i) => ({ ...d, itemStyle: { color: colors[i % colors.length] } })) }] };
}
/**
 * A funnel, in one of two modes.
 *
 * `staged` means the caller declared the order — the stages came from the measures the author
 * listed, in the sequence they listed them. That order is the whole meaning of the chart, so it is
 * neither re-sorted here nor by ECharts (`sort: 'none'`), and each stage is labelled with what
 * survived from the first one. Drop-off between stages is the only reason to draw a funnel rather
 * than a bar chart, so it should not take arithmetic to read it.
 *
 * Otherwise the stages came from a category column, where nothing guarantees an order at all, so
 * the widths are sorted largest-first and no percentage is claimed.
 */
// A conversion rate, printed so it never rounds away. A real funnel spans orders of magnitude —
// six million impressions to under a thousand customers — and at that range a percentage of the
// first stage renders every later stage as "0%", which is worse than showing nothing.
function ratePct(value, base) {
  if (!(base > 0)) return null;
  const p = (value / base) * 100;
  return pctText(p >= 10 ? Math.round(p) : p >= 1 ? p.toFixed(1) : p.toFixed(2));
}

function funnelOption(data, colors, { staged = false, showValues = false, write } = {}) {
  const say = (p) => write.of(staged ? p.dataIndex : 0)(p.value);
  const rows = staged ? [...data] : [...data].sort((a, b) => b.value - a.value);
  const first = rows[0]?.value || 0;
  // "Show values": the figure and the rate go on a line of their own beside the stage, in the theme's
  // text colour, tied to it by a thin line. Every stage is named there, so the legend goes.
  const valueLabel = { position: 'right', color: axisText(), fontSize: 12, lineHeight: 16, width: 160, overflow: 'break',
    formatter: (p) => {
      const rate = staged && p.dataIndex > 0 ? ratePct(p.value, rows[p.dataIndex - 1]?.value) : null;
      return `${p.name}\n${[say(p), rate].filter(Boolean).join(' · ')}`;
    } };
  // Stage labels carry conversion from the PREVIOUS stage, not from the first. "Of the leads we
  // got, 16% became customers" is the number anyone acts on; "0% of impressions" is arithmetic
  // nobody can use. The tooltip still gives the run from the top, for the overall picture.
  const label = showValues ? valueLabel : staged
    ? { color: '#fff', fontSize: 12, fontWeight: 600,
        formatter: (p) => {
          const prev = rows[p.dataIndex - 1];
          const r = p.dataIndex > 0 ? ratePct(p.value, prev?.value) : null;
          return r ? `${p.name} · ${r}` : p.name;
        } }
    : { color: '#fff', fontSize: 12, fontWeight: 600 };
  return { color: colors, tooltip: { ...tooltipCfg('item'),
      formatter: (p) => {
        const head = `${escapeHtml(p.name)}<br/><b>${escapeHtml(say(p))}</b>`;
        if (!staged || p.dataIndex === 0) return head;
        const step = ratePct(p.value, rows[p.dataIndex - 1]?.value);
        const all = ratePct(p.value, first);
        return `${head}<br/>${tr('{rate} of {stage}', { rate: step, stage: escapeHtml(rows[p.dataIndex - 1].name) })}<br/>${tr('{rate} of {stage}', { rate: all, stage: escapeHtml(rows[0].name) })}`;
      } },
    legend: legendCfg(!showValues),
    // ECharts spreads the widths between minSize and the full width, so a minSize of 14% drew a stage
    // worth 1% of the first at 15%. 4px only keeps a tiny stage visible.
    series: [{ type: 'funnel', ...(showValues ? { left: 8, right: '45%', top: 8 } : { left: '8%', right: '8%', top: 40 }), bottom: 8, gap: 2, minSize: 4,
      sort: staged ? 'none' : 'descending',
      label, labelLine: { show: showValues, length: 48, lineStyle: { color: gridLine() } },
      itemStyle: { borderColor: readVar('--ap-surface') || '#fff', borderWidth: 1 }, data: rows }] };
}

/**
 * Stages built from the measures themselves: impressions, then the clicks among them, then the
 * leads among those. This is what a funnel actually means, and until now it could not be expressed
 * — the chart could only take one measure across a category column, which required a table to
 * happen to carry a cumulative stage column. Almost none do: a "Stage" field records where each
 * record is NOW, so its groups partition the total rather than containing one another, and drawing
 * that as a funnel puts the largest group at the widest point whatever the sequence really is.
 */
export function measureFunnelData(cfg, rows, columns) {
  return (cfg.measures || []).map((m) => ({
    name: columnName(columns, m), value: aggregate(rows.map(cellReader(columns, m)), cfg.agg || 'sum') || 0 }));
}

// A funnel whose stages are its measures: no category dimension, two or more values in order.
export const isMeasureFunnel = (cfg) =>
  (cfg?.chartType === 'funnel') && !(cfg.dims || []).length && (cfg.measures || []).length >= 2;
// A name on as many lines as it needs. A single word that is too long ends in "…".
function inLines(name, room) {
  const lines = [''];
  for (const part of name.match(/[^\s_/-]+[\s_/-]*|^[\s_/-]+/g) || []) {
    if (lines[lines.length - 1] && textWidth((lines[lines.length - 1] + part).trim()) > room) lines.push('');
    lines[lines.length - 1] += part;
  }
  return lines.map((line) => {
    let l = line.trim();
    if (textWidth(l) <= room) return l;
    while (l.length > 1 && textWidth(l + '…') > room) l = l.slice(0, -1);
    return l + '…';
  }).join('\n');
}
/**
 * The same for the names around a radar, which were cut at the card's edge. The web shrinks to make room.
 * Where that would leave little of it, the names go on two or three lines instead.
 * { radius in percent of half the shorter side, names }
 */
export function radarWeb(names, width, height) {
  if (!width || !height || !names.length) return { radius: 64, names };
  const half = Math.min(width, height) / 2, GAP = 17;   // ECharts sets a name 15 px off its corner
  const aside = names.map((_, i) => Math.abs(Math.sin((2 * Math.PI * i) / names.length)));
  const fits = (longs) => Math.min(64, ...longs.map((long, i) => (aside[i] < 0.05 ? 64 : Math.floor((((width / 2 - long) / aside[i] - GAP) / half) * 100))));
  const whole = fits(names.map(textWidth));
  if (whole >= 44) return { radius: whole, names };
  const radius = Math.max(32, fits(names.map((n) => Math.max(...(n.match(/[^\s_/-]+/g) || ['']).map(textWidth)))));
  return { radius, names: names.map((n, i) => inLines(n, aside[i] < 0.05 ? width - 8 : width / 2 - ((radius / 100) * half + GAP) * aside[i])) };
}
function radarOption(cfg, rows, colors, { columns: cols, allRows, tableRows, width, height }, write) {
  const g = groupAggregate(rows, { dims: [cfg.dims?.[0]].filter(Boolean), measures: cfg.measures || [], agg: cfg.agg || 'sum', cols, order: cfg.order, customOrder: cfg.customOrder, labels: cfg.labels, period: cfg.period, precise: write.any,
    across: columnsAcross(cfg), seriesOrder: cfg.seriesOrder, seriesCustom: cfg.seriesCustom, allRows, tableRows });
  if (g.seriesUnit) { const { short } = periodNames(g.series.map((s) => s.name)); g.series = g.series.map((s, i) => ({ ...s, name: short[i] })); }
  // A rate tops out well under 1, where the web of every other figure may not shrink below it.
  const max = Math.max(write.percent ? 0.01 : 1, ...g.series.flatMap((s) => s.data));
  const indicator = (g.unit ? periodNames(g.categories).short : g.categories).map((c) => ({ name: c, max: max * 1.1 }));
  const web = radarWeb(indicator.map((i) => String(i.name ?? '')), width, height), said = new Map(indicator.map((i, k) => [i.name, web.names[k]]));
  return { color: colorsFor(g.series, colors), tooltip: tooltipCfg('item', write.all), legend: legendCfg(g.series.length > 1),
    radar: { indicator, radius: `${web.radius}%`, center: ['50%', '54%'], splitLine: { lineStyle: { color: gridLine() } },
      splitArea: { areaStyle: { color: ['transparent'] } }, axisLine: { lineStyle: { color: gridLine() } },
      axisName: { color: axisText(), fontSize: 11, formatter: (name) => said.get(name) ?? name } },
    series: [{ type: 'radar', data: g.series.map((s) => ({ name: s.name, value: s.data, areaStyle: { opacity: 0.12 }, lineStyle: { width: 2 } })) }] };
}
function scatterOption(cfg, rows, colors, write, cols) {
  const m = cfg.measures || [], names = m.map((id) => columnName(cols, id));
  const groups = scatterPoints(rows, { x: m[0], y: m[1], size: m[2], group: cfg.dims?.[0], cols });
  return { color: colors, tooltip: { ...tooltipCfg('item'), formatter: (p) => `${escapeHtml(p.seriesName)}<br/>${escapeHtml(names[0])}: <b>${escapeHtml(write.of(0)(p.value[0]))}</b><br/>${escapeHtml(names[1])}: <b>${escapeHtml(write.of(1)(p.value[1]))}</b>` },
    legend: legendCfg(groups.length > 1), grid: baseGrid(groups.length > 1),
    xAxis: { ...valAxis(write.of(0)), name: names[0], nameLocation: 'middle', nameGap: 26, nameTextStyle: { color: axisText() } },
    // The y-axis name runs ALONG the axis, like the x-axis name below it. Left at its default
    // ('end'), ECharts draws it above the plot — which is exactly where baseGrid has just reserved
    // space for the legend, so the two printed on top of each other whenever a scatter was grouped.
    yAxis: { ...valAxis(write.of(1)), name: names[1], nameLocation: 'middle', nameRotate: 90, nameGap: 46,
      nameTextStyle: { color: axisText() } },
    series: groups.map((gp) => ({ name: gp.name, type: 'scatter',
      symbolSize: m[2] ? (d) => Math.max(8, Math.sqrt(d[2]) / 3) : 12,
      itemStyle: { opacity: 0.8 }, data: gp.points, emphasis: { focus: 'series' } })) };
}
function gaugeOption(cfg, rows, colors, write, cols) {
  const val = aggregate(rows.map(cellReader(cols, cfg.measures?.[0])), cfg.agg || 'sum');
  // A rate fills its share of the dial: 25.7% is a quarter of it.
  const max = cfg.gaugeMax || (write.percent && val <= 1 ? 1 : niceMax(val));
  return { series: [{ type: 'gauge', radius: '92%', center: ['50%', '58%'], min: 0, max, startAngle: 210, endAngle: -30,
    progress: { show: true, width: 16, roundCap: true, itemStyle: { color: colors[0] } },
    axisLine: { lineStyle: { width: 16, color: [[1, readVar('--ap-bg-soft') || '#eef0f7']] } },
    pointer: { show: false }, axisTick: { show: false }, splitLine: { show: false },
    axisLabel: { show: false }, anchor: { show: false },
    title: { show: false }, detail: { valueAnimation: true, fontSize: 30, fontWeight: 800, offsetCenter: [0, 0],
      color: readVar('--ap-text') || '#1f2233', formatter: (v) => write.of(0)(v, true) },
    // Pass the real value, not Math.round(val): the detail formatter above already decides how to
    // display it, so rounding here only threw away precision — and on a small-magnitude metric it
    // is the whole number. An average satisfaction of 4.26 on a 0-5 dial rendered as a flat "4",
    // with the arc drawn at the wrong place to match.
    data: [{ value: val }] }] };
}
function niceMax(v) { if (v <= 0) return 100; const mag = Math.pow(10, Math.floor(Math.log10(v))); return Math.ceil(v / mag) * mag; }

// ---- Rendering / lifecycle ----
const registry = new WeakMap(); // container -> instance

export function renderChart(container, block, ctx) {
  if (!ec()) { container.innerHTML = '<div class="ap-empty">' + tr('Chart engine unavailable') + '</div>'; return null; }
  // Hidden (inactive tab) — mount later when its tab is shown.
  if (container.offsetParent === null && container.clientWidth === 0) return null;
  // Laid out but not sized yet — retry shortly (setTimeout works when backgrounded).
  if (container.clientWidth === 0 || container.clientHeight === 0) {
    const n = container._apTry || 0;
    if (n < 12) { container._apTry = n + 1; setTimeout(() => renderChart(container, block, ctx), 60); }
    return null;
  }
  container._apTry = 0;
  let inst = registry.get(container);
  if (!inst || inst.isDisposed?.()) { inst = ec().init(container, null, { renderer: 'canvas' }); registry.set(container, inst); }
  let option;
  try { option = buildOption(block, { ...ctx, width: container.clientWidth, height: container.clientHeight }); }
  catch (e) { container.innerHTML = '<div class="ap-empty">' + tr('Could not build chart') + '</div>'; return inst; }
  inst.setOption(option, true);
  container._apNames = ['pie', 'radar'].includes(option.series?.[0]?.type);   // its names are fitted again after a resize
  return inst;
}

// ---- A chart as a picture -----------------------------------------------------------------------
// Drawn again at four times the screen's pixels, so its text stays sharp when the picture is
// stretched across a page: a chart copied from the screen came out blurry in Word (asked
// 2026-12-17). The card's title goes on top, the way the card shows it.
export function saveChartImage(container, title) {
  const inst = registry.get(container);
  if (!inst || inst.isDisposed?.()) return false;
  const scale = 4;
  // A hovered bar fades the other series; the picture shows the chart at rest.
  inst.dispatchAction({ type: 'downplay' });
  const background = readVar('--ap-surface') || '#ffffff';
  const draw = { pixelRatio: scale, backgroundColor: background };
  const chart = inst.renderToCanvas ? inst.renderToCanvas(draw) : inst.getRenderedCanvas(draw);
  const head = title ? 34 * scale : 0;
  const out = el('canvas', { width: chart.width, height: chart.height + head });
  const g = out.getContext('2d');
  g.fillStyle = background;
  g.fillRect(0, 0, out.width, out.height);
  if (head) {
    g.fillStyle = readVar('--ap-text') || '#1f2233';
    g.font = `700 ${15 * scale}px ${readVar('--ap-font-head') || 'system-ui, sans-serif'}`;
    g.textBaseline = 'middle';
    g.fillText(title, 8 * scale, head / 2, out.width - 16 * scale);
  }
  g.drawImage(chart, 0, head);
  out.toBlob((blob) => { if (blob) saveBlob(blob, imageName(title)); }, 'image/png');
  return true;
}
export const imageName = (title) => fileName(title, 'chart', '.png');

export function resizeChartsIn(scope) {
  (scope || document).querySelectorAll('.ap-chart, .ap-preview__chart').forEach((c) => {
    const inst = registry.get(c); if (!inst || inst.isDisposed?.()) return;
    inst.resize();
    // Whether full numbers stand upright, and whether a pie or a radar has room for its names, depend on the
    // size, so those charts are drawn again.
    const made = c._apChart;
    if (!made || !c.clientWidth) return;
    if (made.block.config?.fullValues || made.block.config?.numberFormat || c._apNames) {
      inst.setOption({ ...buildOption(made.block, { ...made.ctx, width: c.clientWidth, height: c.clientHeight }), animation: false }, true);
    }
  });
}

let _wired = false;
export function wireGlobalResize() {
  if (_wired) return; _wired = true;
  let t; window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => resizeChartsIn(document), 120); });
}
