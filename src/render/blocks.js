// Renders an individual body block (stat card, chart card, or text) into a DOM node.
// Charts are mounted in a second pass (mountCharts) once the node is in the document and
// has a measurable size.

import { fmtValue, isPercent, validPattern } from '../number-format.js';
import { el, linkTarget, fromHTML, fmtNumber, fmtProgress, fmtFigure, interpolate, clamp, pctText } from '../util.js';
import { sanitizeToFragment } from '../security/sanitize.js';
import { renderInvoice } from './invoice.js';
import { icon, chartIcon, EMPTY_ART } from '../assets/icons.js';
import { computeKpi, sparkSeries, aggregate, cellReader, changeOf, AGGREGATIONS, ADDS_UP, resolveDeltaBy } from '../stats/aggregate.js';
import { PERIOD_UNITS, daysInWords, periodKeyer, unitWord } from '../stats/periods.js';
import { renderChart, isMeasureFunnel, saveChartImage } from '../charts/echarts-adapter.js';
import { getChartType, CARTESIAN, columnsAcross } from '../charts/catalog.js';
import { readVar } from '../theme/apply.js';
import { renderBreakdown } from './breakdown.js';
import { buildMapCard } from './map.js';
import { renderCounter } from './counter.js';
import { renderAccordion } from './accordion.js';
import { renderImage } from './image.js';
import { renderTestimonials } from './testimonials.js';
import { renderLiveTable } from './livetable.js';
import { renderEmbed } from './embed.js';
import { renderWidgetBlock } from './widget.js';
import { renderQRCode } from './qrcode.js';
import { renderBarcode } from './barcode.js';
import { renderFree } from './free.js';
import { renderSlicer } from './slicer.js';
import { renderCountdown } from './countdown.js';
import { renderTimeline } from './timeline.js';
import { renderPricing } from './pricing.js';
import { renderCalendar } from './calendar.js';
import { normalizeGrid, laidOutCells } from '../data/grid.js';
import { applyBlockStyle } from './block-style.js';
import { splitOf, splitCopies, rootProvider } from '../data/split.js';
import { ownRows } from '../data/own-rows.js';

import { tr, trn } from '../i18n.js';
import { blockCatalogEntry } from '../builder/block-catalog.js';
function blockData(block, ctx) {
  const table = block.config?.table || ctx.config?.dataTable;
  return { table, columns: ctx.provider.columns(table), rows: ctx.provider.records(table) };
}
const aggLabel = (id) => AGGREGATIONS.find((a) => a.id === id)?.label || tr('Sum');
const colLabel = (cols, id) => cols.find((c) => c.id === id)?.label || id;

// What a chart with a second column needs to keep each group's place and colour whatever is in view:
// its rows before the page's slicers and a split, and the whole table. The editor's preview asks for
// the same, or it would show another order than the page.
export function groupRows(block, provider, table) {
  if (!block.config?.dims?.[columnsAcross(block.config) ? 0 : 1]) return {};
  const root = rootProvider(provider);
  return { allRows: ownRows(block, root, table).records(table), tableRows: root.records(table) };
}

// A breakdown shown as a chart = a count-by-category chart over its column.
function breakdownAsChart(block) {
  const c = block.config || {};
  return { id: block.id, span: block.span, type: 'chart', config: {
    table: c.table, title: c.title, subtitle: c.subtitle, chartType: c.chartType || 'doughnut',
    dims: [c.column], measures: [], agg: 'count', order: c.order || (c.period ? 'auto' : 'value'), customOrder: c.customOrder, labels: c.labels, period: c.period,
    limit: c.limit, colors: c.colors, only: c.only } };
}

// Block types that read rows from a table; everything else (text, spacer, qrcode, …) renders the
// same regardless of what data is around.
const TABLE_BOUND = new Set(['stat', 'chart', 'breakdown', 'map', 'livetable', 'calendar', 'free']);

// A block pointing at a table this document doesn't have — the normal state right after installing
// a template that names its own tables (see adaptTemplateToTable in data/provider.js: it leaves a
// block intact rather than guessing it onto an unrelated table) — used to render as a silently
// empty card: a blank world map, a KPI reading 0, a headerless grid. That reads as "broken" when
// it actually just means "not pointed at your data yet", so say so instead, keeping the block's own
// title visible so the template's structure still reads.
function missingTableNotice(block, ctx) {
  const c = block.config || {};
  const wanted = c.table;
  if (!wanted) return null;
  if (!TABLE_BOUND.has(block.type) && !((block.type === 'progress' || block.type === 'qrcode') && c.mode === 'data')) return null;
  const tables = ctx.provider?.tables?.() || [];
  if (!tables.length) return null; // no schema to judge against (not connected yet) — leave it alone
  if (tables.some((t) => t.id === wanted)) return null;

  const title = c.title || c.label || '';
  return el('div', { class: 'ap-card ap-needstable' }, [
    title ? el('div', { class: 'ap-needstable__title', text: title }) : null,
    el('div', { class: 'ap-needstable__row' }, [
      icon('database'),
      el('div', {}, [
        el('div', { class: 'ap-needstable__lead', text: tr('Needs a table named “{wanted}”', { wanted: wanted }) }),
        el('div', { class: 'ap-needstable__hint', text: ctx.edit?.active
          ? tr('This document doesn\'t have that table. Click to point this block at one of yours.')
          : tr('This block hasn\'t been pointed at a table in this document yet.') }),
      ]),
    ]),
  ]);
}

export function renderBlock(block, page) {
  // The rows the author kept it to, under everything else: the card, its copies, the preview in the
  // editor and the printout all come through here.
  const own = ownRows(block, page.provider, block.config?.table || page.config?.dataTable);
  const ctx = own === page.provider ? page : { ...page, provider: own };
  const notice = missingTableNotice(block, ctx);
  if (notice) return finishBlock(block, ctx, notice);
  // A split block is the block many times over: the whole row, with the copies flowing inside it
  // in the width the author chose. See data/split.js.
  if (splitOf(block)) return finishBlock({ ...block, span: 12 }, ctx, renderSplit(block, ctx));
  return finishBlock(block, ctx, renderInner(block, ctx));
}

/**
 * One copy of a block per value of a column. The block's own title heads the set; each copy is
 * titled by its value and rendered by the same function as the block alone would be, with a
 * provider narrowed to that value — so a chart copy is mounted, resized and printed like any chart.
 */
function renderSplit(block, ctx) {
  const s = splitOf(block);
  const c = block.config || {};
  const copies = splitCopies(block, ctx);
  const title = block.type === 'stat' ? c.label : c.title;
  return el('div', { class: 'ap-split', dataset: { blockId: block.id } }, [
    title ? el('div', { class: 'ap-split__title', text: title }) : null,
    copies.length
      ? el('div', { class: 'ap-split__grid' }, copies.map((cp) =>
        el('div', { class: 'ap-split__cell', dataset: { span: String(s.span) } }, [renderInner(cp.block, cp.ctx)])))
      : el('div', { class: 'ap-card ap-split__empty' }, [
        el('div', { class: 'ap-empty' }, [fromHTML(EMPTY_ART), el('div', { text: tr('Nothing to split into yet.') })]),
      ]),
  ]);
}

function renderInner(block, ctx) {
  let inner;
  if (block.type === 'stat') inner = renderStat(block, ctx);
  else if (block.type === 'text') inner = renderText(block, ctx);
  else if (block.type === 'breakdown') inner = (block.config?.display === 'chart')
    ? renderChartCard(breakdownAsChart(block), ctx) : renderBreakdown(block, ctx);
  else if (block.type === 'map') inner = buildMapCard(block, ctx);
  else if (block.type === 'spacer') inner = renderSpacer(block);
  else if (block.type === 'button') inner = renderButton(block, ctx);
  else if (block.type === 'icon') inner = renderIconBlock(block, ctx);
  else if (block.type === 'progress') inner = renderProgressBlock(block, ctx);
  else if (block.type === 'counter') inner = renderCounter(block);
  else if (block.type === 'accordion') inner = renderAccordion(block, ctx);
  else if (block.type === 'image') inner = renderImage(block, ctx);
  else if (block.type === 'testimonials') inner = renderTestimonials(block, ctx);
  else if (block.type === 'livetable') inner = renderLiveTable(block, ctx);
  else if (block.type === 'invoice') inner = renderInvoice(block, ctx);
  else if (block.type === 'embed') inner = renderEmbed(block);
  else if (block.type === 'widget') inner = renderWidgetBlock(block, ctx);
  else if (block.type === 'qrcode') inner = renderQRCode(block, ctx);
  else if (block.type === 'barcode') inner = renderBarcode(block);
  else if (block.type === 'free') inner = renderFree(block, ctx);
  else if (block.type === 'slicer') inner = renderSlicer(block, ctx);
  else if (block.type === 'countdown') inner = renderCountdown(block);
  else if (block.type === 'timeline') inner = renderTimeline(block);
  else if (block.type === 'divider') inner = renderDivider(block);
  else if (block.type === 'pagebreak') inner = renderPageBreak(block);
  else if (block.type === 'pricing') inner = renderPricing(block, ctx);
  else if (block.type === 'calendar') inner = renderCalendar(block, ctx);
  else if (block.type === 'grid') inner = renderGridBlock(block, ctx);
  else inner = renderChartCard(block, ctx);
  return inner;
}

// Where the next sheet of paper starts (the print rules in site.css). On screen, a marked line.
function renderPageBreak(block) {
  return el('div', { class: 'ap-pagebreak', dataset: { blockId: block.id } }, [el('span', { text: tr('Page break') })]);
}

// Whether a block in a cell may be longer than a page of A4 and so has to be free to grow in print
// (.is-growing in site.css). A table and an invoice always are: neither has a frame on paper that
// should end level with its neighbour's. A text is judged by its length, generously: from about
// 60% of a page, which holds some 4,000 letters over the full width.
const growsInPrint = (type, node, share) => type === 'livetable' || type === 'invoice' || node.textContent.length > 2400 * share;

// A Grid block: a panel of cells, each holding one whole block rendered through renderBlock, so a
// chart in a cell is the same chart it would be on the page — same editor, same mount pass, same
// slicer narrowing (ctx.cellContext hands each child its own provider). Empty cells keep their
// place: on the page as blank space, in the editor as an Add button. laidOutCells says which cells
// there are once the wide and tall blocks have taken theirs.
function renderGridBlock(block, ctx) {
  const c = normalizeGrid(block.config);
  const titled = !!c.title;
  const card = el('div', {
    class: titled ? 'ap-card ap-gridblock ap-gridblock--titled' : 'ap-gridblock',
    dataset: { blockId: block.id, cols: String(c.cols), gap: c.gap },
  });
  if (titled) card.append(el('div', { class: 'ap-gridblock__title', text: c.title }));
  const grid = el('div', { class: 'ap-gridblock__grid' });
  laidOutCells(c).forEach(({ block: child, w, h, p }) => {
    if (child) {
      const childCtx = ctx.cellContext ? ctx.cellContext(child) : { ...ctx, nested: true };
      const node = renderBlock(child, childCtx);
      const cellEl = el('div', { class: 'ap-gridblock__cell' + (w > 1 ? ' is-wide' : '') + (h > 1 ? ' is-tall' : '')
        + (p < c.cols ? ' is-toprow' : '') + (growsInPrint(child.type, node, w / c.cols) ? ' is-growing' : '') }, [node]);
      // The cell is the grid item, so its size and a child's alignment land here. As variables, so
      // the narrow layouts in site.css can still give a wide block the full row.
      if (w > 1) cellEl.style.setProperty('--ap-cell-w', String(w));
      if (h > 1) cellEl.style.setProperty('--ap-cell-h', String(h));
      applyBlockStyle(child.style, { cell: cellEl, nested: true });
      grid.append(cellEl);
    } else if (ctx.edit?.active) {
      const add = el('button', { class: 'ap-gridblock__add', type: 'button', 'aria-label': tr('Add a block to cell {value}', { value: p + 1 }) }, [icon('plus'), el('span', { text: tr('Add') })]);
      add.addEventListener('click', (e) => { e.stopPropagation(); ctx.edit.onAddInGrid?.(block.id, p); });
      grid.append(el('div', { class: 'ap-gridblock__cell ap-gridblock__cell--empty' }, [add]));
    } else {
      grid.append(el('div', { class: 'ap-gridblock__cell ap-gridblock__cell--blank', 'aria-hidden': 'true' }));
    }
  });
  card.append(grid);
  return card;
}

// Grid wrapper + (in edit mode) the per-block chrome. Shared by the normal render path and the
// "needs a table" notice above, so an unconfigured block is still draggable/editable/deletable.
function finishBlock(block, ctx, inner) {
  const wrap = el('div', { class: 'ap-block' + (ctx.nested ? ' ap-block--nested' : '') + (block.type === 'pagebreak' ? ' ap-block--pagebreak' : ''),
    dataset: { span: String(block.span || 12), blockId: block.id } }, [inner]);
  // The block's own layout and style options: margin, order, row span and visibility on the
  // wrapper, padding, background, border and shadow on the card. Cell spans are applied by the
  // grid that owns the cell.
  applyBlockStyle(block.style, { wrap, inner, nested: !!ctx.nested });

  if (ctx.edit?.active) {
    inner.classList.add('ap-editable');
    inner.append(el('span', { class: 'ap-edit-tag', text: blockCatalogEntry(block.type)?.title || block.type }));
    wrap.append(el('div', { class: 'ap-block__tools' }, [
      // A block inside a Grid block lives in its cell; the page-level drag handle has nothing to
      // offer it, and dragging one out of a cell is not a thing the page grid could mean. Move does
      // both, and reaches other pages.
      ctx.nested ? null : btn('grip', tr('Drag to reorder'), 'ap-drag-handle', null),
      btn('edit', tr('Edit'), '', (e) => { e.stopPropagation(); ctx.edit.onEditBlock?.(block.id); }),
      btn('move', tr('Move to another place'), '', (e) => { e.stopPropagation(); ctx.edit.onMoveBlock?.(block.id); }),
      btn('trash', tr('Delete'), 'ap-btn--danger', (e) => { e.stopPropagation(); ctx.edit.onDeleteBlock?.(block.id); }),
    ]));
    // A click anywhere in the block opens its editor — unless it landed in a block nested inside
    // this one, whose own handler has already opened the right editor and must not be overruled
    // by this one opening the grid's as the event bubbles up.
    inner.addEventListener('click', (e) => {
      if (e.target.closest('.ap-block') !== wrap) return;
      ctx.edit.onEditBlock?.(block.id);
    });
  } else if (ctx.pickButton) {
    // View mode: the one control a viewer gets, for adding this block to a printout. Supplied
    // through ctx rather than imported, because print/printout.js renders blocks itself and
    // importing it here would close the loop between the two modules. Null for a block that
    // cannot be printed (an embedded frame), which then simply has no control.
    const pick = ctx.pickButton(block);
    if (pick) wrap.append(el('div', { class: 'ap-block__pick' }, [pick]));
  }
  return wrap;
}
function btn(ic, title, cls, on) {
  const b = el('button', { class: 'ap-btn ap-btn--icon ap-btn--sm ' + (cls || ''), title, 'aria-label': title }, [icon(ic)]);
  if (on) b.addEventListener('click', on); return b;
}

function renderStat(block, ctx) {
  const c = block.config || {};
  const { rows, columns } = blockData(block, ctx);
  // Resolved, not read straight off the config — see resolveDeltaBy: an unset value picks a date
  // column automatically, and one left pointing at a table the block no longer uses falls back
  // instead of quietly producing no trend at all.
  const deltaBy = resolveDeltaBy(c.deltaBy, columns);
  // A pattern that can't be read counts as none: the automatic format and the unit stay.
  const pattern = validPattern(c.numberFormat) ? c.numberFormat : null;
  const as = { col: columns.find((x) => x.id === c.column), agg: c.agg || 'sum', pattern };
  // Two decimals of 0.2567 would read 26% where the column shows 25.67%.
  const precise = !!pattern || isPercent(as.col, as.agg);
  // A pattern says its own unit, and a percentage already carries its sign.
  const suffix = String(c.format?.suffix || '').trim();
  const unit = !suffix || pattern || (suffix === '%' && isPercent(as.col, as.agg)) ? '' : ' ' + suffix;
  const figure = { column: c.column, agg: as.agg, precise, cols: columns };
  let { value, delta } = computeKpi(rows, { ...figure, deltaBy, value: c.value });
  // Kept to "this month", a card is compared with the month before (3.26.0). Its rows alone would
  // only give one half of the month against the other.
  let spans = null;
  if (c.deltaBy !== null && c.value !== 'latest') ctx.provider.before?.((days) => {
    spans = days;
    delta = changeOf(value, computeKpi(ctx.provider.records(c.table || ctx.config?.dataTable), figure).value);
  });
  const spark = sparkSeries(rows, { column: c.column, deltaBy, agg: c.agg || 'sum', cols: columns });
  const card = el('div', { class: 'ap-card ap-stat', dataset: { blockId: block.id } }, [
    el('div', { class: 'ap-stat__head' }, [
      el('div', {}, [
        el('div', { class: 'ap-stat__label', text: c.label || c.column || tr('Metric') }),
        // A unit after the number, "1,680 kg" (3.10.0): the label said what was counted, never in what.
        el('div', { class: 'ap-stat__value', text: fmtValue(value, as, () => fmtFigure(value, c.format || { compact: true })) + unit }),
      ]),
      el('div', { class: 'ap-stat__icon' }, [
        c.iconData ? el('img', { src: c.iconData, alt: '', style: { width: '21px', height: '21px', objectFit: 'contain' } }) : icon(c.icon || 'pulse'),
      ]),
    ]),
  ]);
  if (delta != null) card.append(deltaRow(delta, c.lowerBetter, spans && tr('{days} against {before}', { days: daysInWords(spans.now.from, spans.now.to), before: daysInWords(spans.then.from, spans.then.to) })));
  if (spark.length > 1) card.append(sparkline(spark));
  return card;
}

/**
 * The change under a number. The arrow says which way it went; the colour says whether that is good.
 * For open invoices or returns a rise is not, so those cards can say that lower is better (3.26.0).
 * No change at all takes neither: "+0%" stood there in the green of a rise.
 */
function deltaRow(delta, lowerBetter, days) {
  const good = lowerBetter ? delta < 0 : delta > 0;
  return el('div', { class: 'ap-stat__delta ap-stat__delta--' + (delta === 0 ? 'flat' : good ? 'up' : 'down'),
    title: [days, lowerBetter && delta ? tr('Lower is better here') : null].filter(Boolean).join('. ') || null }, [
    delta === 0 ? null : icon(delta > 0 ? 'arrowUp' : 'arrowDown'),
    `${delta > 0 ? '+' : ''}${pctText(delta || 0)}`, el('span', { class: 'ap-muted', text: tr(' vs prev. period') }),
  ]);
}

function sparkline(data) {
  const w = 280, h = 36, min = Math.min(...data), max = Math.max(...data), span = max - min || 1;
  const step = w / (data.length - 1);
  const pts = data.map((v, i) => [i * step, h - 4 - ((v - min) / span) * (h - 8)]);
  const line = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
  const area = line + ` L ${w} ${h} L 0 ${h} Z`;
  const col = readVar('--ap-primary') || '#6d5efc';
  // aria-hidden: the sparkline restates the trend the card already gives as a number and a
  // percentage change, so announcing it again adds an unlabelled graphic and no information.
  return fromHTML(`<svg class="ap-stat__spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <path d="${area}" fill="${col}" opacity="0.10"/>
    <path d="${line}" fill="none" stroke="${col}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.85"/></svg>`);
}

function renderChartCard(block, ctx) {
  const c = block.config || {};
  const { columns, rows, table } = blockData(block, ctx);
  const units = [c.period, c.seriesPeriod].map((u) => (PERIOD_UNITS.includes(u) ? u : null));
  const dimNames = (c.dims || []).map((d, i) => colLabel(columns, d) + (units[i] ? ` (${unitWord(units[i])})` : '')).join(' · ');
  // Twelve years side by side are named by the first and the last.
  const across = columnsAcross(c), names = (c.measures || []).map((m) => colLabel(columns, m));
  const meaNames = across && names.length > 3 ? tr('{first} to {last}', { first: names[0], last: names[names.length - 1] }) : names.join(', ');
  // "Count rows" already names what it counts, so it takes no "of" clause. Pasting one on anyway
  // produced "Count rows of — by Status" on every counting chart, where the dash is a placeholder
  // standing in for a measure that correctly does not exist.
  const measurePart = meaNames ? tr(' of {measures}', { measures: meaNames }) : '';
  // A staged funnel is a sequence, so it says so. "Sum of Impressions, Clicks, Leads, Customers"
  // is technically what happened and tells the reader nothing about the order that gives the chart
  // its meaning; an arrow between the stages does.
  const plain = isMeasureFunnel(c)
    ? names.join(' → ')
    : c.chartType === 'scatter'
      ? `${meaNames}` : `${aggLabel(c.agg)}${measurePart}${dimNames ? tr(' by {dims}', { dims: dimNames }) : ''}`;
  // A running total or a share reads as a plain sum unless the card says so.
  const drawn = CARTESIAN.has(c.chartType || 'column');
  const summed = drawn && c.running && (!c.measures?.length || ADDS_UP.has(c.agg || 'sum')) ? tr('{what}, running total', { what: plain }) : plain;
  const auto = drawn && c.stacked && c.percentStack ? tr('{what}, shares in %', { what: summed }) : summed;
  const dim0 = (c.dims || [])[0];
  const groupOf = units[0] ? periodKeyer(units[0]) : (v) => (v == null ? '' : String(v));
  const groups = dim0 ? new Set(rows.map((r) => groupOf(r[dim0]))).size : across ? names.length : 0;
  const summing = (c.measures || []).slice(0, across ? undefined : 1);
  const total = Math.round(summing.length ? rows.reduce((s, r) => s + summing.reduce((sum, m) => sum + (parseFloat(r[m]) || 0), 0), 0) : rows.length);
  const sub = c.subtitle ? interpolate(c.subtitle, { count: rows.length, groups, total }) : auto;

  const chartEl = el('div', { class: 'ap-chart' });
  const title = c.title || tr('Chart');
  const save = rows.length ? el('button', { class: 'ap-chartcard__save', type: 'button', title: tr('Download as a sharp image'),
    'aria-label': tr('Download {title} as an image', { title }), onClick: () => saveChartImage(chartEl, title) }, [icon('download')]) : null;
  const head = el('div', { class: 'ap-chartcard__head' }, [
    el('div', {}, [ el('div', { class: 'ap-chartcard__title', text: title }),
      el('div', { class: 'ap-chartcard__sub', text: sub }) ]),
    // Before the label, so the label stays where it was and the block's "+" keeps the corner.
    el('div', { class: 'ap-chartcard__tools' }, [
      save,
      el('span', { class: 'ap-chip ap-chartcard__type' }, [ chartIcon(c.chartType || 'column'),
        el('span', { text: getChartType(c.chartType).label }) ]),
    ]),
  ]);

  const card = el('div', { class: 'ap-card ap-chartcard', dataset: { blockId: block.id } }, [head]);
  if (!rows.length) card.append(el('div', { class: 'ap-empty' }, [ fromHTML(EMPTY_ART), el('div', { text: tr('No data to display yet.') }) ]));
  else {
    card.append(chartEl);
    chartEl._apChart = { block, ctx: { rows, columns, table, ...groupRows(block, ctx.provider, table) } };
  }
  return card;
}

function renderText(block, ctx) {
  const c = block.config || {};
  // This used to be `html: c.html`, i.e. innerHTML of whatever sat in the config. That config lives
  // in a table inside a SHARED document, so it is not only written through our editor — anyone with
  // edit access to the document can put a payload in that row directly, and it would then run in
  // this widget's origin, next to the full-access window.grist. Sanitizing here rather than on save
  // also disarms any config that already contains one. See security/sanitize.js.
  const body = el('div', { class: 'ap-richtext' });
  body.appendChild(sanitizeToFragment(c.html));
  return el('div', { class: 'ap-card ap-textblock', dataset: { blockId: block.id } }, [
    c.heading ? el('h2', { text: c.heading }) : null,
    body,
  ]);
}

function renderSpacer(block) {
  const c = block.config || {};
  const h = clamp(Number(c.height) || 40, 4, 240);
  return el('div', { class: 'ap-spacer', dataset: { blockId: block.id }, style: { height: h + 'px' } });
}

function renderDivider(block) {
  const c = block.config || {};
  const style = ['solid', 'dashed', 'dotted'].includes(c.style) ? c.style : 'solid';
  const thickness = clamp(Number(c.thickness) || 1, 1, 10);
  return el('div', { class: 'ap-dividerblock', dataset: { blockId: block.id } }, [
    el('div', { class: 'ap-dividerblock__line', style: { borderTopStyle: style, borderTopColor: c.color || 'var(--ap-border)', borderTopWidth: thickness + 'px' } }),
  ]);
}

// Shared by Button and Icon: builds an <a> (external URL, target.newTab respected) or a
// <button> (jump to a page via ctx.onNav) wired up to `target`; null if no target is set, so
// the caller can fall back to a plain non-interactive element instead.
// ctx.edit is `null` only on a genuinely live (non-editing) page render (see site.js) — it's
// `undefined` in an editor-drawer preview and `{active:true,...}` while editing. In both of
// those non-live cases the real navigate/link-follow is suppressed and the click is left to
// bubble up to the block's own "open editor" listener instead — otherwise a click inside the
// editor's live preview, or on the real page while editing, could navigate this embedded
// widget's iframe away to an external URL.
function clickTarget(target, ctx, cls) {
  const isLivePage = ctx.edit === null;
  if (target?.kind === 'url' && target.url) {
    const node = el('a', { class: cls, href: target.url, target: linkTarget(target.url, target.newTab), rel: target.newTab ? 'noopener noreferrer' : null });
    node.addEventListener('click', (e) => { if (!isLivePage) e.preventDefault(); });
    return node;
  }
  if (target?.kind === 'tab' && target.tab) {
    const node = el('button', { class: cls, type: 'button' });
    node.addEventListener('click', (e) => { if (!isLivePage) { e.preventDefault(); return; } ctx.onNav?.(target.tab); });
    return node;
  }
  // Print the page. The browser's own print dialog offers "Save as PDF" everywhere, so this is
  // also the export route for things people genuinely need on paper or as an attachment — an
  // invoice, a statement of account, a booking confirmation. The print stylesheet in site.css
  // strips the nav, editor chrome and page furniture so what comes out is the content alone.
  if (target?.kind === 'print') {
    const node = el('button', { class: cls, type: 'button' });
    node.addEventListener('click', (e) => { if (!isLivePage) { e.preventDefault(); return; } window.print(); });
    return node;
  }
  return null;
}
const alignJustify = (a) => (a === 'center' ? 'center' : a === 'right' ? 'flex-end' : 'flex-start');

function renderButton(block, ctx) {
  const c = block.config || {};
  const cls = 'ap-btn' + (c.style === 'primary' ? ' ap-btn--primary' : c.style === 'soft' ? ' ap-btn--soft' : '');
  const node = clickTarget(c.target, ctx, cls) || el('span', { class: cls });
  node.textContent = c.label || tr('Button');
  return el('div', { class: 'ap-card ap-buttonblock', dataset: { blockId: block.id }, style: { justifyContent: alignJustify(c.align) } }, [node]);
}

function renderIconBlock(block, ctx) {
  const c = block.config || {};
  const size = { s: 36, m: 52, l: 72 }[c.size] || 52;
  const glyphSize = Math.round(size * 0.46);
  const glyph = c.iconData
    ? el('img', { src: c.iconData, alt: '', style: { width: glyphSize + 'px', height: glyphSize + 'px', objectFit: 'contain' } })
    : icon(c.icon || 'sparkles');
  if (!c.iconData) Object.assign(glyph.style, { width: glyphSize + 'px', height: glyphSize + 'px' });
  const node = clickTarget(c.target, ctx, 'ap-iconblock__badge') || el('span', { class: 'ap-iconblock__badge' });
  Object.assign(node.style, { width: size + 'px', height: size + 'px', background: c.bg || 'var(--ap-grad)', color: c.color || '#fff' });
  node.append(glyph);
  return el('div', { class: 'ap-card ap-iconblock', dataset: { blockId: block.id }, style: { justifyContent: alignJustify(c.align) } }, [node]);
}

function renderProgressBlock(block, ctx) {
  const c = block.config || {};
  let value = Number(c.value) || 0;
  if (c.mode === 'data' && c.valueColumn) {
    const { rows, columns } = blockData(block, ctx);
    value = aggregate(rows.map(cellReader(columns, c.valueColumn)), c.agg || 'sum');
  }
  // The target too can come from the data (3.11.0): a column of the same rows (a Budget looked up
  // onto every invoice, summarised — max, since every row of a ledger carries the same figure), or,
  // for a bar split by a Reference, the column of the row each copy stands for (the ledger's own
  // Budget). That is what makes "planned against actual" one block for thirty ledgers.
  let target = Number(c.target) || 0;
  if (c.mode === 'data' && c.targetMode === 'ref' && c.targetColumn && c.splitRef) {
    const row = (rootProvider(ctx.provider)?.records?.(c.splitRef.table) || []).find((r) => r.id === c.splitRef.id);
    target = Number(row?.[c.targetColumn]) || 0;
  } else if (c.mode === 'data' && c.targetMode === 'data' && c.targetColumn) {
    const { rows, columns } = blockData(block, ctx);
    target = aggregate(rows.map(cellReader(columns, c.targetColumn)), c.targetAgg || 'max') || 0;
  }
  const pct = target > 0 ? clamp(Math.round((value / target) * 100), 0, 100) : 0;
  // Units go after the number ("9,000 leads"); currency goes before it. Without a prefix the only
  // way to show money was suffix:'$', which rendered "1.2M $" — it did, on eight bars across five
  // templates. The suffix keeps its automatic leading space; the prefix deliberately gets none,
  // because "$ 1.2M" is wrong in every currency that leads.
  const col = c.mode === 'data' && !c.prefix && !c.suffix ? blockData(block, ctx).columns.find((x) => x.id === c.valueColumn) : null;
  const amount = (n) => fmtValue(n, { col, agg: c.agg || 'sum' }, () => fmtProgress(n, target, { prefix: c.prefix || '', suffix: c.suffix || '' }));
  return el('div', { class: 'ap-card ap-progressblock', dataset: { blockId: block.id } }, [
    el('div', { class: 'ap-progressblock__head' }, [
      el('span', { class: 'ap-progressblock__title', text: c.title || tr('Progress') }),
      el('span', { class: 'ap-progressblock__val', text: `${amount(value)} / ${amount(target)}` }),
    ]),
    el('div', { class: 'ap-progressblock__track' }, [
      el('div', { class: 'ap-progressblock__fill', style: { width: pct + '%', background: c.color || 'var(--ap-primary)' } }),
    ]),
    el('span', { class: 'ap-progressblock__pct', text: pctText(pct) }),
  ]);
}

// Mount charts that were deferred during DOM build.
export function mountCharts(scope) {
  (scope || document).querySelectorAll('.ap-chart, .ap-preview__chart').forEach((c) => {
    if (c._apChart) { const { block, ctx } = c._apChart; renderChart(c, block, ctx); }
  });
}
