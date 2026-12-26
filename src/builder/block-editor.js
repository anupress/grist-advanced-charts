// Drawer editors for the three block kinds. Charts get column pickers, type recommendations
// and a live preview that updates as you tweak. "Any column" can be used as a category or value.

import { el, clone, debounce, toast, rowLabel, clamp, currencySign } from '../util.js';
import { fmtValue, formatPattern, patternPresets, validPattern } from '../number-format.js';
import { blockCatalogEntry } from './block-catalog.js';
import { icon, chartIcon } from '../assets/icons.js';
import { openDrawer, closeDrawer, field, textInput, selectInput, tablePicker, checkboxRow, segmented, subhead, divider, primaryBtn, ghostBtn, iconPickerField, linkTargetField, colorInput, linesInput, pairsInput } from './ui.js';
import { CHART_TYPES, getChartType, CARTESIAN, SINGLE_SERIES, ACROSS, columnsAcross } from '../charts/catalog.js';
import { evaluateTypes, isMeasure, autoPick } from '../charts/recommend.js';
import { AGGREGATIONS, ADDS_UP, autoDeltaColumn, groupAggregate } from '../stats/aggregate.js';
import { MOVING, daysInWords, fittingPeriod, holdsDays, movingRange } from '../stats/periods.js';
import { firstTotal, holdsNumbers } from '../stats/table-groups.js';
import { renderChart, isMeasureFunnel } from '../charts/echarts-adapter.js';
import { renderBlock, mountCharts, groupRows } from '../render/blocks.js';
import { mountMaps, detectLatLon, geoProperties, areaColors, areaSteps } from '../render/map.js';
import { mountCounters } from '../render/counter.js';
import { mountAttachmentImages } from '../render/media-mount.js';
import { IMAGE_SIZES } from '../render/image.js';
import { guessQrColumns, QR_MAX, QR_LIMIT } from '../render/qrcode.js';
import { mountCountdowns } from '../render/countdown.js';
import { SYMBOLOGIES } from '../barcode/linear.js';
import { affectedBlocks, slicerOptions, columnChoices, parseRange, rangeKey, rangeOf } from '../data/slicer.js';
import { rangeInputs } from '../render/slicer.js';
import { hasChoiceColors } from '../render/livetable.js';
import { SPLIT_MAX, SPLIT_DEFAULT } from '../data/split.js';
import { slicerRecords } from '../data/record.js';
import { BARE, conditionList, conditionsOf, joinConditions, ownRows } from '../data/own-rows.js';
import { normalizeGrid, resizeCells, flattenBlocks, laidOutCells, seenIn, cellsFrom, cellSpan, GRID_MIN, GRID_MAX } from '../data/grid.js';
import { DEFAULT_MODULE_MM, MIN_MODULE_MM, MAX_MODULE_MM, DEFAULT_HEIGHT_MM } from '../render/barcode.js';
import { currentSeriesColors, THEME_COLORS } from '../theme/apply.js';
import { openDataEditor } from './data-editor.js';
import { richTextField } from './rich-text.js';
import { openFreeDesigner, describeFree } from './free-designer.js';
import { starterItems, slimItem } from '../free/model.js';
import { mountFree } from '../render/free.js';
import { guessInvoiceConfig, guessInvoiceItems, STYLES, STYLE_LABELS } from '../render/invoice.js';
import { pickImage, pictureOf } from './imageutil.js';
import { layoutStyleSection } from './style-section.js';
import { clearNestedOptions, linkedTableId } from '../grist/widget-host.js';
import { widgetHeight, WIDGET_MAX_HEIGHT, mountWidgets } from '../render/widget.js';

import { tr, trn } from '../i18n.js';
// Every editor closes the same way: its own fields, then the shared "Layout & style" section
// (margin, padding, spans, background, visibility and so on), then the drawer. `refresh` re-renders
// the editor's live preview so padding, background and height changes show as they are typed; the
// text editor has no preview and passes null. Kept out of each editor's own fields so the block's
// settings and its placement never share a code path.
function openEditor(title, body, footer, wb, ctx, refresh) {
  openDrawer({ title, body: [...body, layoutStyleSection(wb, ctx, refresh)], footer });
}

const SPANS = [{ value: 3, label: 'XS' }, { value: 4, label: 'S' }, { value: 6, label: 'M' }, { value: 8, label: 'L' }, { value: 12, label: tr('Full') }];

// The Block width row. On the page it is a share of the page. Inside a section it is a number of the
// section's columns, kept in `style.colSpan`: until 3.24.0 the row was greyed out there and pointed to
// a Column span further down, which a person looking for the width did not find (asked on the Grist
// community forum by someone building manuals: a two-column text beside a one-column picture).
function widthField(wb, ctx, def) {
  const { cols } = ctx?.inGrid || {};
  if (!cols) return field(tr('Block width'), segmented(SPANS, wb.span || def, (v) => { wb.span = v; }));
  const { w } = cellSpan(wb, cols, 1);
  const options = Array.from({ length: cols }, (_, i) => ({ value: i + 1, label: trn('{count} column', '{count} columns', i + 1) }));
  return field(tr('Block width'), segmented(options, w, (v) => {
    const { colSpan, ...rest } = wb.style || {};
    if (v > 1) wb.style = { ...rest, colSpan: v };
    else if (Object.keys(rest).length) wb.style = rest; else delete wb.style;
  }), cols > 1 ? tr('Of this section\'s {cols} columns. A wider block uses up the empty cells beside it.', { cols })
    : tr('This section has one column. To add more, edit the section.'));
}

// Read by slicersFor (data/slicer.js). Only meaningful beside a slicer that always keeps one value.
function lookbackField(wb, onChange) {
  return field(tr('Values up to the slicer\'s choice'),
    textInput(String(wb.config.lookback || 1), (v) => { const n = clamp(Math.floor(Number(v)) || 1, 1, 400); if (n > 1) wb.config.lookback = n; else delete wb.config.lookback; onChange(); }, { type: 'number' }),
    tr('Beside a slicer that always keeps one value. 1 shows the chosen week alone; 8 shows it with the seven before.'));
}

// ---------------- Picking values of a column ----------------
// Chips to pick from, for "Rows to use" and "Copies to show". `picked` is kept in the order picked.
// Chips are repainted in place, so the keyboard stays on the one pressed and a search is not lost. A
// long column gets a search box and its first matches: a chip for each of 3,000 dates would stall the
// drawer. `ordered` numbers the picked ones, for the copies, where the order picked is the order shown.
const CHIPS_SHOWN = 40;
const CHIPS_SEARCH = 12;
function valueChips(options, picked, onPick, label, { ordered = false } = {}) {
  let now = [...picked];
  let paints = [];
  let find = '';
  const row = el('div', { class: 'ap-slicer__chips ap-pickvalues' + (ordered ? ' is-ordered' : ''), role: 'group', 'aria-label': label });
  const more = el('div', { class: 'ap-muted ap-pickvalues__more', role: 'status' });
  const draw = () => {
    const hits = options.filter((o) => !find || String(o.label).toLowerCase().includes(find));
    const shown = hits.filter((o, i) => i < CHIPS_SHOWN || (!find && now.includes(o.key)));
    paints = [];
    row.replaceChildren(...shown.map((o) => {
      const chip = el('button', { type: 'button', class: 'ap-chip ap-slicer__chip' + (o.missing ? ' is-missing' : ''),
        title: o.missing ? tr('No rows have this value now') : null }, [el('span', { text: o.label })]);
      const paint = () => {
        const place = now.indexOf(o.key) + 1;
        chip.classList.toggle('is-active', place > 0);
        chip.setAttribute('aria-pressed', place > 0 ? 'true' : 'false');
        if (ordered) chip.dataset.place = place || '';
      };
      chip.addEventListener('click', () => { now = togglePick(now, o.key); paints.forEach((p) => p()); onPick(now); });
      paints.push(paint); paint();
      return chip;
    }));
    const rest = hits.length - shown.length;
    more.textContent = !hits.length ? tr('No value matches.') : rest ? trn('{count} more value. Search to find it.', '{count} more values. Search to find them.', rest) : '';
  };
  draw();
  const search = options.length > CHIPS_SEARCH
    ? textInput('', (v) => { find = v.trim().toLowerCase(); draw(); }, { type: 'search', placeholder: tr('Find a value…') }) : null;
  if (search) search.setAttribute('aria-label', tr('Find a value…'));
  return el('div', { class: 'ap-pickvalues__box' }, [search, row, more].filter(Boolean));
}

// ---------------- Rows to use ----------------
// A block's own filter (data/own-rows.js), right under the table in every editor that draws one:
// which rows count is part of what the block reads. It repaints itself and calls onChange for the
// preview, so picking a value never rebuilds the editor around it.
//
// One condition or several (3.26.0): a row has to meet them all. The first is `config.only` itself
// and the others follow in its `and`, so a design saved earlier reads the same.
//
// Moving the block to another table drops a condition on a column that table does not have. Opening the
// editor never does: a column renamed in Grist is shown as "not in this document", because dropping
// it would turn a card for the promo days into one for every sale at the next Apply.
const rowsTable = new WeakMap();
// The fields of one condition: the column, what counts in it, and the values, dates or numbers. `only` is
// changed in place. `redraw` is for a change that shows other fields, `onValues` for one that does not.
// A colour rule of a data table asks for the same (3.27.0), in words of its own.
function conditionFields(only, { cols, provider, table, redraw, onValues, words = {} }) {
  const set = (values) => { only.values = values; onValues(); };
  const col = cols.find((c) => c.id === only.column) || null;
  const ends = rangeOf(col);
  const toggle = /^Bool/i.test(String(col?.type || ''));
  const column = field(words.column || tr('Keep rows by'), selectInput([{ value: '', label: tr('Choose a column…') }, ...cols.map((c) => ({ value: c.id, label: c.label || c.id }))], only.column || '', (v) => {
    // Dates are mostly wanted by a period, numbers as a range, everything else by its values.
    const as = rangeOf(cols.find((c) => c.id === v))?.type, period = words.period || 'month';
    Object.assign(only, { column: v, is: as === 'date' ? 'period' : as ? 'between' : 'one', values: as === 'date' ? [period] : [] });
    redraw();
  }));
  // "All but" says nothing a toggle's other value does not say more plainly.
  const which = col && !toggle ? field(words.which || tr('Keep'), selectInput([
    ...(only.is === 'period' || holdsDays(col, provider.records(table)) ? [{ value: 'period', label: tr('Today, this month…') }] : []),
    ...(ends ? [{ value: 'between', label: ends.type === 'date' ? tr('A range of dates') : tr('A range of numbers') }] : []),
    { value: 'one', label: tr('The values I pick') }, { value: 'none', label: tr('All but the values I pick') },
    { value: 'empty', label: tr('Rows where it is empty') }, { value: 'filled', label: tr('Rows where it is filled in') },
  ], only.is || 'one', (v) => {
    // Picked values serve "the values I pick" and "all but" alike. Nothing else reads them.
    const picks = (is) => is === 'one' || is === 'none';
    if (!picks(v) || !picks(only.is || 'one')) only.values = v === 'period' ? [words.period || 'month'] : [];
    only.is = v; redraw();
  })) : null;
  const values = () => {
    if (!only.column || BARE.has(only.is)) return null;
    if (only.is === 'period') return movingFields(only, set);
    if (only.is === 'between' && ends) {
      const label = ends.type === 'date' ? words.dates || tr('Dates to keep') : words.numbers || tr('Numbers to keep');
      return field(label, rangeInputs(parseRange(only.values?.[0]), (from, to) => { const k = rangeKey(from, to); set(k ? [k] : []); }, { col, label }),
        tr('Both ends are included. Leave one empty for no limit on that side.'));
    }
    const label = only.is === 'none' ? tr('Values to leave out') : words.values || tr('Values to keep');
    return field(label, valueChips(columnChoices(provider, table, only.column, { keep: only.values || [] }), (only.values || []).map(String), set, label));
  };
  return [which ? twoUp(column, which) : column, values()];
}
function rowsFields(wb, provider, onChange) {
  const table = wb.config.table;
  const cols = provider.columns(table) || [];
  const moved = rowsTable.has(wb) && rowsTable.get(wb) !== table;
  rowsTable.set(wb, table);
  const list = () => conditionList(wb.config.only);
  const save = (next) => { wb.config.only = joinConditions(next); if (!wb.config.only) delete wb.config.only; };
  if (moved && wb.config.only) save(list().filter((o) => cols.some((c) => c.id === o.column)));

  const host = el('div');
  const status = el('div', { class: 'ap-muted ap-rowsfield__count', role: 'status' });
  const say = () => {
    const all = provider.records(table) || [];
    status.textContent = !wb.config.only?.column ? ''
      : conditionsOf(wb).length ? trn('Uses {used} of {count} row.', 'Uses {used} of {count} rows.', all.length, { used: fmtValue((ownRows(wb, provider, table).records(table) || []).length), count: fmtValue(all.length) })
      : tr('Nothing picked yet, so every row counts.');
  };
  const draw = () => {
    if (!wb.config.only) { host.replaceChildren(); return; }
    const all = list();
    say();
    host.replaceChildren(...[...all.map((only, i) => condition(only, i, all.length)),
      all[all.length - 1].column ? el('button', { class: 'ap-btn ap-btn--soft ap-btn--sm ap-rowsfield__add', type: 'button', onClick: () => { save([...list(), { column: '', is: 'one', values: [] }]); draw(); } },
        [icon('plus'), el('span', { text: tr('Add a condition') })]) : null, status].filter(Boolean));
  };
  const condition = (only, i, count) => el('div', { class: 'ap-rowsfield__one' }, [
    count > 1 ? el('div', { class: 'ap-rowsfield__head' }, [
      el('span', { class: 'ap-muted', text: i ? tr('and also') : tr('Rows have to meet all of these') }),
      iconBtn('trash', tr('Remove this condition'), () => { save(list().filter((_, k) => k !== i)); draw(); onChange(); }),
    ]) : null,
    ...conditionFields(only, { cols, provider, table, redraw: () => { draw(); onChange(); }, onValues: () => { say(); onChange(); } }),
  ]);
  draw();
  // The rows may still be on their way when the editor opens on a live document.
  if (wb.config.only && !(provider.records(table) || []).length) ensureRows(provider, table).then((rows) => { if (rows?.length && host.isConnected) draw(); });
  return el('div', { class: 'ap-rowsfield' }, [
    field(tr('Rows to use'), segmented([{ value: 'all', label: tr('All rows') }, { value: 'some', label: tr('Only some') }], wb.config.only ? 'some' : 'all', (v) => {
      if (v === 'all') delete wb.config.only; else wb.config.only ||= { column: '', is: 'one', values: [] };
      draw(); onChange();
    })),
    host,
  ]);
}

// "This month", "before today" or a number of days, with the dates that means today. Counting the days
// is left to the calendar, so a card made in December still shows the month in March.
function movingFields(only, set) {
  const [id, n] = only.values || [];
  const kind = MOVING.find((m) => m.id === id) || MOVING.find((m) => m.id === 'month');
  const hint = el('div', { class: 'ap-muted ap-rowsfield__days' });
  const say = () => { const r = movingRange(only.values) || movingRange([kind.id]); hint.textContent = tr('Today that means {days}. It moves with the calendar.', { days: daysInWords(r.from, r.to) }); };
  const host = el('div');
  const days = textInput(String(n || kind.days || ''), (v) => { const count = Math.floor(Number(v)); if (count >= 1) { set([kind.id, String(Math.min(count, 36500))]); say(); } }, { type: 'number' });
  const pick = field(tr('Period'), selectInput(MOVING.map((m) => ({ value: m.id, label: m.label })), kind.id, (v) => {
    const next = MOVING.find((m) => m.id === v);
    set(next.days ? [v, String(next.days)] : [v]);
    host.replaceWith(movingFields(only, set));
  }));
  say();
  host.append(kind.days ? twoUp(pick, field(tr('Number of days'), days)) : pick, hint);
  return host;
}

// ---------------- One copy per value ----------------
// Shared by the Chart, Stat and Progress editors (data/split.js). Built fresh with the table-dependent
// fields, because the column list is the table's: a split by a column the new table lacks is dropped
// rather than left pointing at nothing. `onText` refreshes the preview without rebuilding the editor,
// for the chips and the names: see groupOrderFields.
function splitFields(wb, provider, onChange, onText = onChange) {
  const cols = provider.columns(wb.config.table) || [];
  if (wb.config.split && !cols.some((c) => c.id === wb.config.split.column)) {
    delete wb.config.split;
    if (wb.config.targetMode === 'ref') wb.config.targetMode = 'manual';
  }
  const cur = wb.config.split || {};
  const box = el('div', {}, [
    divider(), subhead(tr('One copy per value')),
    field(tr('Split by'), selectInput(
      [{ value: '', label: tr('— no split —') }, ...cols.map((c) => ({ value: c.id, label: c.label + (c.refTable ? tr('  (one per {refTable} row)', { refTable: c.refTable }) : '') }))],
      cur.column || '',
      (v) => {
        if (!v) { delete wb.config.split; if (wb.config.targetMode === 'ref') wb.config.targetMode = 'manual'; }
        else wb.config.split = { column: v, span: cur.span || SPLIT_DEFAULT.span, limit: cur.limit || SPLIT_DEFAULT.limit, empty: cur.empty || (wb.type === 'chart' ? 'hide' : 'show') };
        onChange();
      }),
      tr('A copy of this block for every value in the column — one per ledger, region or team — each showing only its own rows. A Reference column makes one copy per row of the table it points at.')),
  ]);
  if (cur.column) {
    box.append(
      copyFields(wb, provider, onChange, onText),
      field(tr('Width of each copy'), segmented(SPANS, cur.span || SPLIT_DEFAULT.span, (v) => { wb.config.split.span = v; onChange(); })),
    );
    const empty = field(tr('Copies with no rows'), segmented([{ value: 'hide', label: tr('Hide') }, { value: 'show', label: tr('Show') }], cur.empty || (wb.type === 'chart' ? 'hide' : 'show'), (v) => { wb.config.split.empty = v; onChange(); }));
    // The copies picked by hand are the list; a cap is for the ones nobody chose.
    box.append(cur.values && !cur.rest ? empty : twoUp(
      field(tr('Show at most'), textInput(String(cur.limit ?? SPLIT_DEFAULT.limit), (v) => { wb.config.split.limit = clamp(Number(v) || SPLIT_DEFAULT.limit, 1, SPLIT_MAX); onChange(); }, { type: 'number' })),
      empty,
    ),
      el('div', { class: 'ap-muted', style: { fontSize: '11.5px', lineHeight: '1.5', marginTop: '4px' },
        text: tr('The page\'s slicers apply first, so a Year slicer narrows every copy. The block takes the full width and the copies flow inside it.') }),
    );
  }
  return box;
}

// Which copies, in which order, under which name (GitHub issue 15: a card for the promo days alone,
// where a split by a toggle could only give No first and then Yes).
function copyFields(wb, provider, onChange, onText) {
  const split = wb.config.split;
  const picking = Array.isArray(split.values);
  const label = tr('Copies, in the order you pick them');
  // A Reference makes a copy of every row it can point at, so all of those can be picked.
  const options = picking ? columnChoices(provider, wb.config.table, split.column, { keep: split.values, refs: true }) : [];
  const named = wb.type === 'chart' && (wb.config.dims || []).slice(0, 2).includes(split.column);
  return el('div', {}, [
    field(tr('Copies to show'), segmented([{ value: 'all', label: tr('All, A to Z') }, { value: 'picked', label: tr('The ones I pick') }], picking ? 'picked' : 'all', (v) => {
      if (v === 'picked') split.values ||= []; else { delete split.values; delete split.rest; }
      onChange();
    })),
    ...(picking ? [
      field(label, valueChips(options, split.values.map(String), (v) => { split.values = v; onText(); }, label, { ordered: true }), tr('To change the order, unpick and pick again. With nothing picked, every copy shows.')),
      checkboxRow(tr('Then all the others, A to Z'), !!split.rest, (on) => { if (on) split.rest = true; else delete split.rest; onChange(); }),
    ] : []),
    field(tr('Rename copies (optional)'), pairsInput(split.names || null, (v) => { if (v) split.names = v; else delete split.names; onText(); }, { placeholder: tr('Yes = Promo day\nNo = Regular day') }),
      tr('One per line: the value as it appears, an equals sign, then the name to show. Two values renamed alike share one copy.')
      + (named ? ' ' + tr('The names from Rename groups count here too.') : '')),
  ]);
}

const SUB_INFO = {
  chart: tr('Type your own text, or use placeholders that fill in live:<br><code>%count</code> rows · <code>%groups</code> categories · <code>%total</code> sum of the value.'),
  breakdown: tr('Type your own text, or use placeholders:<br><code>%total</code> rows · <code>%groups</code> distinct values · <code>%top</code> top value · <code>%topcount</code> · <code>%empty</code>.'),
  map: tr('Type your own text, or use placeholders:<br><code>%count</code> mapped · <code>%missing</code> without coordinates · <code>%total</code> rows.'),
};
function subtitleField(wb, kind, onChange, placeholder) {
  return field(tr('Subtitle'), textInput(wb.config.subtitle || '', (v) => { wb.config.subtitle = v; onChange(); }, { placeholder: placeholder || '' }), null, SUB_INFO[kind]);
}

export function openBlockEditor(block, ctx) {
  if (block.type === 'stat') return openStatEditor(block, ctx);
  if (block.type === 'text') return openTextEditor(block, ctx);
  if (block.type === 'breakdown') return openBreakdownEditor(block, ctx);
  if (block.type === 'map') return openMapEditor(block, ctx);
  if (block.type === 'spacer') return openSpacerEditor(block, ctx);
  if (block.type === 'button') return openButtonEditor(block, ctx);
  if (block.type === 'icon') return openIconEditor(block, ctx);
  if (block.type === 'progress') return openProgressEditor(block, ctx);
  if (block.type === 'counter') return openCounterEditor(block, ctx);
  if (block.type === 'accordion') return openAccordionEditor(block, ctx);
  if (block.type === 'image') return openImageEditor(block, ctx);
  if (block.type === 'testimonials') return openTestimonialsEditor(block, ctx);
  if (block.type === 'livetable') return openLiveTableEditor(block, ctx);
  if (block.type === 'invoice') return openInvoiceEditor(block, ctx);
  if (block.type === 'embed') return openEmbedEditor(block, ctx);
  if (block.type === 'widget') return openWidgetEditor(block, ctx);
  if (block.type === 'qrcode') return openQRCodeEditor(block, ctx);
  if (block.type === 'barcode') return openBarcodeEditor(block, ctx);
  if (block.type === 'free') return openFreeEditor(block, ctx);
  if (block.type === 'slicer') return openSlicerEditor(block, ctx);
  if (block.type === 'grid') return openGridEditor(block, ctx);
  if (block.type === 'countdown') return openCountdownEditor(block, ctx);
  if (block.type === 'timeline') return openTimelineEditor(block, ctx);
  if (block.type === 'divider') return openDividerEditor(block, ctx);
  if (block.type === 'pagebreak') return openPageBreakEditor(block, ctx);
  if (block.type === 'pricing') return openPricingEditor(block, ctx);
  if (block.type === 'calendar') return openCalendarEditor(block, ctx);
  return openChartEditor(block, ctx);
}

// "Edit this data" — the bridge from configuring a block to correcting what it shows.
//
// Sits directly under the table picker in every data-bound editor, because that is the moment you
// are looking at the table's name and thinking about its contents. Opening it replaces this
// drawer; closing it puts this one back, so the trip is a detour rather than a dead end.
//
// Only offered on a live document: in demo mode there is no table behind the numbers to write to,
// and a Save button that cannot save is worse than no button.
export function editDataRow(getTable, ctx, reopen) {
  const table = getTable();
  if (!ctx.provider?.isLive || !table) return null;
  const label = el('span', { text: tr('Edit the data in {table}', { table: table }) });
  const btn = el('button', { class: 'ap-btn ap-btn--soft ap-btn--sm ap-dataedit__open', type: 'button' },
    [icon('database'), label]);
  btn.addEventListener('click', () => {
    openDataEditor({
      provider: ctx.provider,
      table: getTable(),
      onSaved: reopen,   // re-render the editor so its live preview shows the new numbers
      onCancel: reopen,
    });
  });
  const row = el('div', { class: 'ap-dataedit__openrow' }, [
    btn,
    el('div', { class: 'ap-muted', style: { fontSize: '11.5px', marginTop: '4px' },
      text: tr('Correct a value or add a row without leaving the page. Writes to your Grist table.') }),
  ]);
  // The button always opened the table currently picked, but its label was written once and kept
  // naming the table the editor opened with. Any change in the drawer re-reads the picker, so the
  // label follows without each editor having to wire it. Deferred one tick: the row is built
  // before the drawer exists, and its own listeners run before this bubbled one, so the config
  // holds the new table by the time it is read.
  queueMicrotask(() => row.closest('.ap-drawer')?.addEventListener('change', () => {
    const t = getTable();
    if (t) label.textContent = tr('Edit the data in {table}', { table: t });
  }));
  return row;
}

async function ensureRows(provider, table) {
  if (provider.isLive && !provider.records(table).length) { try { await provider.prime([table]); } catch {} }
  return provider.records(table);
}

// ---------------- Chart editor ----------------
function openChartEditor(block, ctx) {
  const wb = clone(block);
  wb.config = wb.config || {};
  const provider = ctx.provider;
  let table = wb.config.table || provider.defaultTable();
  wb.config.table = table;

  const dynHost = el('div'); // holds the parts that depend on table/columns
  const previewChart = el('div', { class: 'ap-preview__chart' });
  const preview = el('div', { class: 'ap-preview' }, [previewChart]);

  const refreshPreview = debounce(async () => {
    await ensureRows(provider, wb.config.table);
    const { table } = wb.config;
    renderChart(previewChart, wb, { rows: ownRows(wb, provider).records(table), columns: provider.columns(table), table, ...groupRows(wb, provider, table) });
  }, 120);

  function rebuild() {
    const columns = provider.columns(wb.config.table);
    // A funnel built from measures reads its two pickers differently from every other chart: the
    // values ARE the stages, in the order they are listed, and there is no category at all. Saying
    // "Categories" and "Values" there would describe a chart the user is not building.
    const staged = isMeasureFunnel(wb.config);
    const funnelSelected = wb.config.chartType === 'funnel';
    // The value columns can be the groups themselves: a table with a column per year (3.27.0).
    const across = columnsAcross(wb.config);
    // Filtered: replaceChildren() turns a null child into the text "null", which the funnel note's
    // ternary handed it on every chart that is not a funnel (seen under "Values" since 3.8; 3.11.0).
    dynHost.replaceChildren(...[
      rowsFields(wb, provider, refreshPreview),
      subhead(staged ? tr('Categories  ·  leave empty to use the values below as stages')
        : !across ? tr('Categories  ·  the groups along the axis')
        : wb.config.dims?.length ? tr('Category  ·  a line, bar or shape for each group')
        : tr('Categories  ·  empty, so each value below is a group')),
      columnPicker(columns, wb.config.dims || [], (ids) => change(() => {
        const before = wb.config.dims || [];
        wb.config.dims = ids; suggestPeriods(wb, provider, before);
      }), { pickOrder: true }),
      wb.config.chartType === 'scatter' ? null : periodField(wb, 'period', columns, provider, update),
      CARTESIAN.has(wb.config.chartType) ? periodField(wb, 'seriesPeriod', columns, provider, update) : null,
      subhead(staged ? tr('Stages  ·  in order, widest first')
        : across ? tr('Values  ·  side by side, in the order you pick them')
        : tr('Values  ·  the numbers to measure')),
      columnPicker(columns, wb.config.measures || [], (ids) => { wb.config.measures = ids; update(); }, { pickOrder: true }),
      acrossField(columns),
      funnelSelected ? el('div', { class: 'ap-muted', style: { fontSize: '11.5px', marginTop: '4px', lineHeight: '1.5' }, text: staged
        ? tr('Each value is a stage, in the order listed, labelled with how much of the previous stage survived it. Reorder by unpicking and picking again.')
        : tr('A funnel means stages that each contain the next — pick no category and two or more values (impressions, clicks, leads) to build one. Grouping by a category instead only reads correctly when that column is cumulative.') }) : null,
      field(tr('Summarize values by'), selectInput(AGGREGATIONS.map((a) => ({ value: a.id, label: a.label })), wb.config.agg || 'sum', (v) => { wb.config.agg = v; update(); })),
      subhead(tr('Chart type')),
      typeGrid(columns),
      optionsBlock(),
      colorsBlock(),
      lookbackField(wb, refreshPreview),
      splitFields(wb, provider, update, refreshPreview),
    ].filter(Boolean));
  }
  function update() { rebuild(); refreshPreview(); }
  // An order typed for the groups of one column means nothing to those of another.
  function dropSeriesOrder() { delete wb.config.seriesOrder; delete wb.config.seriesCustom; }
  function change(set) {
    const legend = () => { const { dims = [], across } = wb.config; return across && dims.length === 1 ? dims[0] : dims[1]; }, before = legend();
    set();
    if (legend() !== before) dropSeriesOrder();
    update();
  }

  // What stands along the axis. Asked once two value columns are picked beside one category, and
  // hinted at before, when the table has the columns for it.
  function acrossField(columns) {
    const { dims = [], measures = [], chartType } = wb.config;
    if (!ACROSS.has(chartType) || dims.length > 1 || (!dims.length && measures.length > 1)) return null;
    if (measures.length < 2) return columns.filter(isMeasure).length < 3 ? null
      : el('div', { class: 'ap-muted', style: { fontSize: '11.5px', marginTop: '4px', lineHeight: '1.5' }, text: tr('A column for each year, month or question? Pick them all and they can stand side by side along the axis.') });
    return field(tr('Along the axis'), segmented([
      { value: 'groups', label: tr('The groups of {column}', { column: columns.find((c) => c.id === dims[0])?.label || dims[0] }) }, { value: 'columns', label: tr('The value columns') },
    ], wb.config.across ? 'columns' : 'groups', (v) => change(() => { if (v === 'columns') wb.config.across = true; else delete wb.config.across; })),
    tr('The value columns suit a table with a column for each year, month or question. Each group is then a line, bar or shape of its own.'));
  }

  function typeGrid(columns) {
    const evals = evaluateTypes(columns, { dims: wb.config.dims || [], measures: wb.config.measures || [], agg: wb.config.agg || 'sum' });
    const map = Object.fromEntries(evals.map((e) => [e.id, e]));
    const grid = el('div', { class: 'ap-typegrid' });
    for (const t of CHART_TYPES) {
      const ev = map[t.id] || {};
      const cell = el('button', { class: 'ap-typecell' + (wb.config.chartType === t.id ? ' is-active' : ''),
        disabled: !ev.enabled, title: t.label }, [chartIcon(t.icon), el('span', { text: t.label })]);
      if (ev.recommended) cell.append(el('span', { class: 'ap-rec-star', text: '★', title: tr('Recommended') }));
      cell.addEventListener('click', () => { wb.config.chartType = t.id; update(); });
      grid.append(cell);
    }
    return grid;
  }

  function optionsBlock() {
    const type = wb.config.chartType;
    const box = el('div');
    // An option that belongs to the one above it stands under it, and only while that one is on.
    const under = [];
    const paint = () => { for (const [row, shown] of under) row.style.display = shown() ? '' : 'none'; };
    const option = (label, key, shown) => {
      const row = checkboxRow(label, !!wb.config[key], (v) => { if (v) wb.config[key] = true; else delete wb.config[key]; paint(); refreshPreview(); });
      if (shown) { row.style.marginLeft = '24px'; under.push([row, shown]); }
      return row;
    };
    const shares = () => !!(wb.config.stacked && wb.config.percentStack);
    if (CARTESIAN.has(type) || type === 'funnel') {
      box.append(checkboxRow(tr('Show values'), wb.config.showValues, (v) => { wb.config.showValues = v; paint(); refreshPreview(); }));
      // A funnel writes its figures in full already, and a share has no longer form.
      if (type !== 'funnel') box.append(option(tr('Show full numbers, not shortened'), 'fullValues', () => wb.config.showValues && !shares()));
    }
    if (CARTESIAN.has(type)) {
      box.append(checkboxRow(tr('Stack series'), wb.config.stacked, (v) => { wb.config.stacked = v; paint(); refreshPreview(); }));
      box.append(option(tr('Stretch each stack to 100%, to compare shares'), 'percentStack', () => !!wb.config.stacked));
      if (!wb.config.measures?.length || ADDS_UP.has(wb.config.agg || 'sum')) box.append(option(tr('Running total: each value adds the ones before it'), 'running'));
      if (type === 'column' || type === 'bar') box.append(checkboxRow(tr('Square corners on the bars'), !!wb.config.squareBars, (v) => { if (v) wb.config.squareBars = true; else delete wb.config.squareBars; refreshPreview(); }));
      if (type === 'line' || type === 'area') box.append(checkboxRow(tr('Smooth curve'), wb.config.smooth !== false, (v) => { wb.config.smooth = v; refreshPreview(); }));
    }
    paint();
    // A scatter has a column on each axis, and one pattern cannot suit both.
    if (type !== 'scatter') box.append(numberFormatField(wb, refreshPreview));
    const columns = provider.columns(wb.config.table);
    if (columnsAcross(wb.config)) {
      if (!wb.config.dims?.length) {
        const byValue = wb.config.order ? wb.config.order === 'value' : wb.config.sortByValue ?? SINGLE_SERIES.has(type);
        box.append(field(tr('Order of groups'), selectInput([{ value: 'auto', label: tr('As you picked them') }, { value: 'value', label: tr('Largest first') }], byValue ? 'value' : 'auto',
          (v) => { wb.config.order = v; delete wb.config.sortByValue; refreshPreview(); })));
      } else if (!wb.config.period) box.append(seriesOrderFields(wb, columns, provider, update, refreshPreview));
      box.append(renameField(wb, columns, refreshPreview));
    } else if (type !== 'scatter' && type !== 'gauge' && (wb.config.dims || []).length) {
      box.append(groupOrderFields(wb, columns, wb.config.dims[0], () => { rebuild(); refreshPreview(); }, refreshPreview));
      // Only these charts draw a second column's groups.
      if (wb.config.dims[1] && !wb.config.seriesPeriod && CARTESIAN.has(type)) box.append(seriesOrderFields(wb, columns, provider, update, refreshPreview));
    }
    return box;
  }

  function colorsBlock() {
    const box = el('div', {}, [divider(), subhead(tr('Colors'))]);
    const custom = Array.isArray(wb.config.colors) && wb.config.colors.length > 0;
    box.append(checkboxRow(tr('Use custom colors (override theme)'), custom, (on) => {
      wb.config.colors = on ? currentSeriesColors().slice(0, 6) : null;
      rebuild(); refreshPreview();
    }));
    if (custom) {
      const row = el('div', { class: 'ap-row', style: { flexWrap: 'wrap' } });
      wb.config.colors.forEach((c, i) => {
        const inp = el('input', { type: 'color', class: 'ap-input-color', list: THEME_COLORS, value: c });
        inp.addEventListener('input', () => { wb.config.colors[i] = inp.value; refreshPreview(); });
        row.append(inp);
      });
      box.append(row);
    }
    return box;
  }

  const body = [
    field(tr('Title'), textInput(wb.config.title || '', (v) => { wb.config.title = v; }, { placeholder: tr('Chart title') })),
    subtitleField(wb, 'chart', () => {}, tr('Auto, or e.g. %count rows across %groups groups')),
    field(tr('Data table'), tablePicker(provider, wb.config.table,
      (v) => { wb.config.table = v; const cols = provider.columns(v); dropSeriesOrder(); delete wb.config.across; Object.assign(wb.config, autoPick(cols)); ensureRows(provider, v).then(() => { suggestPeriods(wb, provider); update(); }); })),
    editDataRow(() => wb.config.table, ctx, () => openChartEditor(block, ctx)),
    dynHost,
    widthField(wb, ctx, 6),
    subhead(tr('Live preview')),
    preview,
  ];
  const footer = [
    ghostBtn(tr('Cancel'), () => closeDrawer()),
    primaryBtn(tr('Apply'), 'check', () => { ctx.onApply(wb); closeDrawer(); }),
  ];
  openEditor(block.__isNew ? tr('Add chart') : tr('Edit chart'), body, footer, wb, ctx, refreshPreview);
  rebuild();
  refreshPreview();
  if (block.__isNew) ensureRows(provider, wb.config.table).then(() => { suggestPeriods(wb, provider); update(); });
}

// Dates by week, month, quarter or year (3.26.0). A chart's first column and its second each have their
// own, `period` and `seriesPeriod`; a breakdown has one column. Without it every date is a group of its
// own, as it always was: 651 bars for two years of invoices, and a helper column in Grist to avoid them.
const PERIOD_KEYS = ['period', 'seriesPeriod'];
const periodColumn = (config, key) => (config.dims ? config.dims[PERIOD_KEYS.indexOf(key)] : config.column);
function periodField(wb, key, columns, provider, onChange) {
  const col = columns.find((c) => c.id === periodColumn(wb.config, key));
  if (!holdsDays(col, provider.records(wb.config.table))) return null;
  return field(tr('Group {column} by', { column: col.label || col.id }), selectInput(periodChoices(), wb.config[key] || '', (v) => { setPeriod(wb.config, key, v); onChange(); }));
}
const periodChoices = () => [
  { value: '', label: tr('Day, each date on its own') }, { value: 'week', label: tr('Week, Monday to Sunday') },
  { value: 'month', label: tr('Month') }, { value: 'quarter', label: tr('Quarter') }, { value: 'year', label: tr('Year') },
];
function setPeriod(config, key, unit) {
  if (!unit) { delete config[key]; return; }
  // Periods come in the order of time. An order made for single groups would mix them up.
  const legend = ['seriesOrder', 'seriesCustom'], axis = ['order', 'customOrder', 'sortByValue'];
  for (const k of key !== 'period' ? legend : config.across ? [...axis, ...legend] : axis) delete config[k];
  config[key] = unit;
}
// A date column that was just picked starts with the period that fits its dates. One that was there
// before keeps what it has.
function suggestPeriods(wb, provider, before = []) {
  const rows = provider.records(wb.config.table) || [], columns = provider.columns(wb.config.table);
  PERIOD_KEYS.forEach((key, i) => {
    const id = periodColumn(wb.config, key);
    if (id === before[i] || (i && !wb.config.dims)) return;
    delete wb.config[key];
    if (holdsDays(columns.find((c) => c.id === id), rows)) setPeriod(wb.config, key, fittingPeriod(rows, id, i ? 12 : 0));
  });
}

// The order of a chart's groups and what they are called. Shared by the chart and breakdown
// editors, so the two blocks read the same way. The Choice-list option only appears when the
// column is a Choice column, because that is the only time it means anything.
// `onChange` is for the picker, which can change the editor's shape (My own order adds a field). `onText` is for the two text
// boxes and must NOT rebuild the editor: rebuilding replaces the box under the cursor, so a reader typing "Mid = Mid-level" lost
// their focus, and the half-typed line with it, after every keystroke. Only a paste ever got through. (Fixed in 3.8.4.)
function groupOrderFields(wb, columns, dim, onChange, onText = onChange) {
  const col = (columns || []).find((c) => c.id === dim);
  const hasChoices = Array.isArray(col?.widgetOptions?.choices) && col.widgetOptions.choices.length > 0;
  const dated = !!wb.config.period;
  // A pie, a doughnut and a treemap start with the largest slice, as long as nobody chose otherwise.
  const byValue = wb.config.sortByValue ?? SINGLE_SERIES.has(wb.config.chartType);
  const current = dated ? (wb.config.order === 'value' ? 'value' : 'auto') : wb.config.order || (byValue ? 'value' : 'auto');
  const options = dated ? [{ value: 'auto', label: tr('By date (default)') }, { value: 'value', label: tr('Largest first') }] : [
    { value: 'auto', label: tr('As the rows come (default)') },
    { value: 'value', label: tr('Largest first') },
    { value: 'label', label: tr('A to Z (numbers in order)') },
    ...(hasChoices ? [{ value: 'choice', label: tr('The column\'s Choice list') }] : []),
    { value: 'custom', label: tr('My own order…') },
  ];
  const box = el('div');
  box.append(field(tr('Order of groups'), selectInput(options, current === 'source' ? 'auto' : current, (v) => {
    wb.config.order = v; delete wb.config.sortByValue; onChange();
  }), dated ? null : hasChoices && current !== 'choice'
    ? tr('Tip: "The column\'s Choice list" shows the groups in the order they are defined in Grist.')
    : (!hasChoices && col?.type === 'Text' ? tr('Tip: make this a Choice column in Grist and its Choice list becomes an option here.') : null)));
  if (current === 'custom') {
    box.append(field(tr('Groups, one per line, in order'), linesInput(wb.config.customOrder || [], (v) => { wb.config.customOrder = v; onText(); }, { placeholder: '18–24\n25–34\n35–44' }),
      tr('Groups you leave out follow at the end, in the order the rows come.')));
  }
  box.append(renameField(wb, columns, onText));
  return box;
}
const renameField = (wb, columns, onText) => field(tr('Rename groups (optional)'),
  pairsInput(wb.config.labels || null, (v) => { wb.config.labels = v; onText(); }, { placeholder: tr('M = Male\nF = Female') }), renameGroupsHint(wb.config, columns));

// The order of the second column's groups: the legend's, the bars' side by side, a stack's from the
// bottom up. "My own order" above only ever moved the first column's (issue 15). The box opens with
// the groups as they are now, so there is something to reorder and no spelling to guess.
function seriesOrderFields(wb, columns, provider, onChange, onText) {
  const across = columnsAcross(wb.config), dims = across ? wb.config.dims : wb.config.dims.slice(0, 2);
  const dim = dims[dims.length - 1];
  const col = (columns || []).find((c) => c.id === dim);
  const hasChoices = Array.isArray(col?.widgetOptions?.choices) && col.widgetOptions.choices.length > 0;
  const current = wb.config.seriesOrder || 'auto';
  const groups = () => groupAggregate(ownRows(wb, provider).records(wb.config.table) || [], { dims, across, cols: columns, ...groupRows(wb, provider, wb.config.table) }).series.map((s) => s.name).slice(0, 40);
  const box = el('div');
  box.append(field(tr('Order of the {column} groups', { column: col?.label || dim }), selectInput([
    { value: 'auto', label: tr('As the rows come (default)') },
    { value: 'label', label: tr('A to Z (numbers in order)') },
    ...(hasChoices ? [{ value: 'choice', label: tr('The column\'s Choice list') }] : []),
    { value: 'custom', label: tr('My own order…') },
  ], current, (v) => {
    if (v === 'auto') delete wb.config.seriesOrder; else wb.config.seriesOrder = v;
    if (v === 'custom' && !wb.config.seriesCustom?.length) wb.config.seriesCustom = groups();
    onChange();
  }), tr('The first group takes the first color. In a stack it sits at the bottom.')));
  if (current === 'custom') {
    box.append(field(tr('{column} groups, one per line, in order', { column: col?.label || dim }), linesInput(wb.config.seriesCustom || [], (v) => { wb.config.seriesCustom = v; onText(); }),
      tr('Groups you leave out follow at the end, in the order the rows come.')));
  }
  return box;
}

// What the Rename groups box says it renames. A chart with a second column draws that column's
// groups as its legend (the series), and the same list renames those too, so the hint names the
// column; saying so matters because the box sits under the FIRST column's order. A pie or a
// funnel takes only the first column's groups for its slices, and a breakdown has one column, so
// neither mentions it. Exported for the tests.
export function renameGroupsHint(config, columns) {
  const across = columnsAcross(config);
  if (across && !config.dims?.length) return tr('One per line: the column\'s name, an equals sign, then the name to show. Two columns renamed alike are added together.');
  const base = tr('One per line: the value as it appears, an equals sign, then the name to show. Two values renamed alike are added together.');
  if (across) return `${base} ${tr('The same list renames the columns along the axis.')}`;
  const second = config?.dims?.[1];
  if (!second || !CARTESIAN.has(config.chartType)) return base;
  const label = (columns || []).find((c) => c.id === second)?.label || second;
  return `${base} ${tr('The same list renames the groups of {column} in the legend.', { column: label })}`;
}

// Picking appends and unpicking removes, so a list kept this way is in the order it was picked.
// Exported for the tests.
//
// A chart needs that order: its first category is the axis and the second the series. The picker
// used to hand its selection back in table order, so a column added to the table later (a Month
// formula) could never be the axis while an earlier one (Channel) was picked: "Revenue by Month
// and Channel" drew the channels along the axis and one line per month, and the funnel's hint to
// reorder by unpicking and picking again did nothing (found scripting the tutorial, 3.8.4). A
// saved list is never re-sorted, only added to at the end or taken from, so opening and editing
// an existing chart keeps its axis.
export function togglePick(order, id) {
  return order.includes(id) ? order.filter((x) => x !== id) : [...order, id];
}

// A list of column pills; `onToggle` receives the selected ids after every click. They come in
// table order unless `pickOrder` is set, when they come in the order picked (togglePick above).
// Only the chart's categories and values ask for that. A live table draws its columns in table
// order whatever the list says, and an invoice's address lines read best in the order the
// address book lays them out. Exported for the tests.
//
// Each pill repaints itself when clicked. It used to rely on the caller rebuilding the list, and
// the data table editor never did: a click added the column to the block (the preview further
// down changed) while the pill kept its "+", so the reader concluded the column could not be
// chosen. The pill is the control; it must show its own state.
export function columnPicker(columns, selected, onToggle, { pickOrder = false } = {}) {
  const known = (id) => columns.some((x) => x.id === id);
  let order = [...selected];
  const list = el('div', { class: 'ap-collist' });
  for (const c of columns) {
    const on = order.includes(c.id);
    const pill = el('button', { class: 'ap-colpill' + (on ? ' is-on' : ''), type: 'button', dataset: { id: c.id }, 'aria-pressed': on ? 'true' : 'false' }, [
      icon(on ? 'check' : 'plus'),
      el('span', { text: c.label || c.id }),
      el('span', { class: 'ap-coltype', text: shortType(c.type) }),
    ]);
    pill.addEventListener('click', () => {
      // A saved id the table no longer has goes on the first click, as it always did.
      order = togglePick(order.filter(known), c.id);
      const now = order.includes(c.id);
      pill.classList.toggle('is-on', now);
      pill.setAttribute('aria-pressed', now ? 'true' : 'false');
      pill.firstChild.replaceWith(icon(now ? 'check' : 'plus'));
      onToggle(pickOrder ? [...order] : columns.filter((x) => order.includes(x.id)).map((x) => x.id));
    });
    list.append(pill);
  }
  if (!columns.length) list.append(el('div', { class: 'ap-muted', text: tr('No columns in this table.') }));
  return list;
}
const shortType = (t) => /int|numeric|number|currency/i.test(t) ? '#' : /date|time/i.test(t) ? '📅' : 'Abc';

// ---------------- Stat editor ----------------
function openStatEditor(block, ctx) {
  const wb = clone(block); wb.config = wb.config || {};
  const provider = ctx.provider;
  wb.config.table = wb.config.table || provider.defaultTable();
  const previewHost = el('div', { class: 'ap-preview' });

  const refreshPreview = debounce(async () => {
    await ensureRows(provider, wb.config.table);
    previewHost.replaceChildren(renderBlock(clone(wb), { provider, config: { dataTable: wb.config.table } }));
  }, 100);

  // Table-dependent fields, rebuilt whenever the table changes.
  const dynHost = el('div');
  function buildDyn() {
    const cols = provider.columns(wb.config.table);
    if (cols.length && !cols.find((c) => c.id === wb.config.column)) wb.config.column = cols[0].id;
    // Repointing the stat at another table used to leave deltaBy on the OLD table's column, which
    // killed the sparkline with no hint why. Drop it back to automatic instead.
    if (wb.config.deltaBy && !cols.some((c) => c.id === wb.config.deltaBy)) delete wb.config.deltaBy;
    const autoCol = autoDeltaColumn(cols);
    dynHost.replaceChildren(
      rowsFields(wb, provider, refreshPreview),
      field(tr('Value column'),
        selectInput(cols.map((c) => ({ value: c.id, label: c.label + (isMeasure(c) ? '' : tr('  (text)')) })), wb.config.column, (v) => {
          wb.config.column = v;
          const c = cols.find((x) => x.id === v);
          if (c && !isMeasure(c) && !['count', 'countd'].includes(wb.config.agg)) wb.config.agg = 'count';
          buildDyn(); refreshPreview();
        }),
        tr('Sum / Average need a number column. Count and Distinct count work on any column.')),
      field(tr('Summarize by'), selectInput(AGGREGATIONS.map((a) => ({ value: a.id, label: a.label })), wb.config.agg || 'sum', (v) => { wb.config.agg = v; refreshPreview(); })),
      // Tri-state (see resolveDeltaBy in stats/aggregate.js): '__auto' leaves the key unset so a
      // date column is picked for you, '' stores an explicit null meaning "no trend, on purpose",
      // and a column id pins it. The auto label names the column it landed on, so the choice is
      // never a mystery.
      field(tr('Trend & sparkline'),
        selectInput(
          [{ value: '__auto', label: autoCol ? tr('Automatic — {value}', { value: cols.find((c) => c.id === autoCol)?.label || autoCol }) : tr('Automatic — no date column found') },
            { value: '', label: tr('— none —') }].concat(cols.map((c) => ({ value: c.id, label: c.label }))),
          wb.config.deltaBy === undefined ? '__auto' : (wb.config.deltaBy || ''),
          (v) => {
            if (v === '__auto') delete wb.config.deltaBy;
            else wb.config.deltaBy = v || null;
            refreshPreview();
          }),
        tr('The little wave and the "vs prev. period" figure under the number: the later half of the months (or days) shown, against the earlier half. A card kept to a period like "This month" is compared with the period before it. Automatic uses the table\'s date column.')),
      checkboxRow(tr('Lower is better: show a fall in green (open invoices, returns)'), !!wb.config.lowerBetter, (v) => { if (v) wb.config.lowerBetter = true; else delete wb.config.lowerBetter; refreshPreview(); }),
      field(tr('Number shown'),
        selectInput([{ value: '', label: tr('Whole range') }, { value: 'latest', label: tr('Latest period only') }],
          wb.config.value || '', (v) => { if (v) wb.config.value = v; else delete wb.config.value; refreshPreview(); }),
        tr('Latest period only: the number is the last period of the trend column, and "vs prev. period" compares it with the one before. For running totals, where the whole range would hide a drop.')),
      lookbackField(wb, refreshPreview),
      splitFields(wb, provider, () => { buildDyn(); refreshPreview(); }, refreshPreview),
    );
  }

  // These shape the automatic format; a pattern says all of it already.
  const oldFormat = el('div');
  const drawOldFormat = () => oldFormat.replaceChildren(...(validPattern(wb.config.numberFormat) ? [] : [
    checkboxRow(tr('Compact (1.2K, 3.4M)'), wb.config.format?.compact, (v) => { wb.config.format = { ...wb.config.format, compact: v }; refreshPreview(); }),
    field(tr('Currency symbol'), textInput(wb.config.format?.currency || '', (v) => { wb.config.format = { ...wb.config.format, currency: v }; refreshPreview(); }, { placeholder: 'e.g. ' + currencySign() })),
    field(tr('Unit after the number'), textInput(wb.config.format?.suffix || '', (v) => { wb.config.format = { ...wb.config.format, suffix: v }; refreshPreview(); }, { placeholder: tr('e.g. kg') })),
  ]));
  drawOldFormat();

  const body = [
    field(tr('Label'), textInput(wb.config.label || '', (v) => { wb.config.label = v; refreshPreview(); }, { placeholder: tr('e.g. Total samples') })),
    field(tr('Data table'), tablePicker(provider, wb.config.table,
      async (v) => { wb.config.table = v; await ensureRows(provider, v); buildDyn(); refreshPreview(); })),
    editDataRow(() => wb.config.table, ctx, () => openStatEditor(block, ctx)),
    dynHost,
    subhead(tr('Icon')), iconPickerField(ctx.site || {}, wb.config, refreshPreview),
    divider(),
    numberFormatField(wb, () => { drawOldFormat(); refreshPreview(); }),
    oldFormat,
    widthField(wb, ctx, 3),
    subhead(tr('Live preview')), previewHost,
  ];
  buildDyn();
  const footer = [ghostBtn(tr('Cancel'), () => closeDrawer()), primaryBtn(tr('Apply'), 'check', () => { ctx.onApply(wb); closeDrawer(); })];
  openEditor(block.__isNew ? tr('Add stat') : tr('Edit stat'), body, footer, wb, ctx, refreshPreview);
  refreshPreview();
}

// ---------------- Number format ----------------
// A block's own way to write its numbers (config.numberFormat): a ready-made pattern, or one typed.
function numberFormatField(wb, onChange) {
  const presets = patternPresets();
  const names = { percent: tr('Percent'), whole: tr('Whole number'), decimals: tr('Two decimals'), currency: tr('Currency'), thousands: tr('Thousands'), millions: tr('Millions') };
  const samples = { percent: 0.257, whole: 1234.5, decimals: 1234.5, currency: 1234.5, thousands: 12345, millions: 1234567 };
  const own = el('div');
  const set = (v) => { if (v.trim()) wb.config.numberFormat = v; else delete wb.config.numberFormat; onChange(); };
  const drawOwn = () => {
    const note = el('div', { class: 'ap-muted', style: { fontSize: '12px', marginBottom: '14px' }, role: 'status' });
    const say = () => {
      const f = wb.config.numberFormat;
      note.textContent = !f ? '' : validPattern(f)
        ? [0.257, 1234.5, -1234567].map((n) => `${fmtValue(n)} → ${formatPattern(n, f)}`).join('  ·  ')
        : tr('This pattern cannot be read, so the automatic format is used. Decimals take a point, as in 0.00.');
    };
    own.replaceChildren(field(tr('Pattern'), textInput(wb.config.numberFormat || '', (v) => { set(v); say(); }, { placeholder: '#,##0.00 "kg"' }),
      tr('0 is a digit always shown, # one shown when needed. A comma between digits groups thousands, one after them divides by 1,000, and % multiplies by 100. Text goes in quotes. Write it with a point for decimals: your own separators are used on the page.')), note);
    say();
  };
  const known = Object.keys(presets).find((k) => presets[k] === wb.config.numberFormat);
  const pick = selectInput([{ value: '', label: tr('Automatic') },
    ...Object.keys(presets).map((k) => ({ value: k, label: `${names[k]} · ${formatPattern(samples[k], presets[k])}` })),
    { value: 'own', label: tr('Custom pattern') }], known || (wb.config.numberFormat ? 'own' : ''), (v) => {
    if (v === 'own') { drawOwn(); return; }
    own.replaceChildren(); set(presets[v] || '');
  });
  if (wb.config.numberFormat && !known) drawOwn();
  return el('div', {}, [field(tr('Number format'), pick, tr('Automatic follows the column: one shown as a percentage in Grist reads as one here.')), own]);
}

// ---------------- Text editor ----------------
function openTextEditor(block, ctx) {
  const wb = clone(block); wb.config = wb.config || {};
  const body = [
    field(tr('Heading'), textInput(wb.config.heading || '', (v) => { wb.config.heading = v; }, { placeholder: tr('Section heading') })),
    field(tr('Text'), richTextField(wb.config.html, (v) => { wb.config.html = v; }, { columns: columnNames(ctx), placeholder: tr('Write something friendly…') }),
      tr('A column shows its value for the record the page is about: the one a slicer picks, or in a printout with Repeat, each copy\'s row.')),
    widthField(wb, ctx, 12),
  ];
  const footer = [ghostBtn(tr('Cancel'), () => closeDrawer()), primaryBtn(tr('Apply'), 'check', () => { ctx.onApply(wb); closeDrawer(); })];
  openEditor(block.__isNew ? tr('Add text') : tr('Edit text'), body, footer, wb, ctx, null);
}

// What %Column can say in a text, for selectInput: first the tables a slicer of this page picks a record
// of, with what their references lead to, then the others, which a printout with Repeat can be about.
function columnNames({ provider, site, tabId }) {
  const tab = site?.tabs?.find((t) => t.id === tabId), out = [];
  const label = (id) => (provider.tables() || []).find((t) => t.id === id)?.label || id;
  const choices = (cols) => cols.map((c) => ({ value: c.id, label: c.label || c.id }));
  const first = new Map((tab ? slicerRecords(tab, provider) : []).map((x) => [x.table, x.columns]));
  for (const [table, cols] of first) {
    out.push({ label: label(table), options: choices(cols) });
    for (const ref of cols) {
      const there = ref.refTable ? provider.columns(ref.refTable) || [] : [];
      if (there.length) out.push({ label: `${label(table)} › ${ref.label || ref.id}`, options: there.map((c) => ({ value: `${ref.id}.${c.id}`, label: c.label || c.id })) });
    }
  }
  for (const t of provider.tables() || []) if (!first.has(t.id)) out.push({ label: t.label || t.id, options: choices(provider.columns(t.id) || []) });
  return out.filter((g) => g.options.length);
}

// ---------------- Breakdown editor ----------------
function openBreakdownEditor(block, ctx) {
  const wb = clone(block); wb.config = wb.config || {};
  const provider = ctx.provider;
  wb.config.table = wb.config.table || provider.defaultTable();
  const previewHost = el('div', { class: 'ap-preview' });
  const refreshPreview = debounce(async () => {
    await ensureRows(provider, wb.config.table);
    previewHost.replaceChildren(renderBlock(clone(wb), { provider, config: { dataTable: wb.config.table } }));
    mountCharts(previewHost);
  }, 100);

  const dynHost = el('div');
  function buildDyn() {
    const cols = provider.columns(wb.config.table);
    if (cols.length && !cols.find((c) => c.id === wb.config.column)) { const before = [wb.config.column]; wb.config.column = cols[0].id; suggestPeriods(wb, provider, before); }
    dynHost.replaceChildren(...[
      rowsFields(wb, provider, refreshPreview),
      field(tr('Group by column'), selectInput(cols.map((c) => ({ value: c.id, label: c.label })), wb.config.column, (v) => { const before = [wb.config.column]; wb.config.column = v; suggestPeriods(wb, provider, before); buildDyn(); refreshPreview(); })),
      periodField(wb, 'period', cols, provider, () => { buildDyn(); refreshPreview(); }),
      field(tr('Max rows shown'), textInput(String(wb.config.limit || 12), (v) => { wb.config.limit = Math.max(3, Math.min(40, Number(v) || 12)); refreshPreview(); }, { type: 'number' })),
      // A breakdown's own default is largest first; `order` is only written once the author picks.
      groupOrderFields({ config: new Proxy(wb.config, { get: (t, k) => (k === 'order' ? (t.order || (t.period ? 'auto' : 'value')) : t[k]) }) }, cols, wb.config.column, () => { buildDyn(); refreshPreview(); }, refreshPreview),
    ].filter(Boolean));
  }

  const showAs = () => (wb.config.display === 'chart' ? (wb.config.chartType || 'doughnut') : 'list');
  const body = [
    field(tr('Title'), textInput(wb.config.title || '', (v) => { wb.config.title = v; refreshPreview(); }, { placeholder: tr('e.g. Individual Sex') })),
    subtitleField(wb, 'breakdown', refreshPreview, tr('e.g. %groups groups · top: %top')),
    field(tr('Show as'), segmented([
      { value: 'list', label: tr('List') }, { value: 'doughnut', label: tr('Donut') }, { value: 'pie', label: tr('Pie') },
      { value: 'bar', label: tr('Bar') }, { value: 'column', label: tr('Column') },
    ], showAs(), (v) => { if (v === 'list') wb.config.display = 'list'; else { wb.config.display = 'chart'; wb.config.chartType = v; } refreshPreview(); })),
    field(tr('Data table'), tablePicker(provider, wb.config.table,
      async (v) => { wb.config.table = v; await ensureRows(provider, v); buildDyn(); refreshPreview(); })),
    editDataRow(() => wb.config.table, ctx, () => openBreakdownEditor(block, ctx)),
    dynHost,
    widthField(wb, ctx, 4),
    subhead(tr('Live preview')), previewHost,
  ];
  buildDyn();
  const footer = [ghostBtn(tr('Cancel'), () => closeDrawer()), primaryBtn(tr('Apply'), 'check', () => { ctx.onApply(wb); closeDrawer(); })];
  openEditor(block.__isNew ? tr('Add breakdown') : tr('Edit breakdown'), body, footer, wb, ctx, refreshPreview);
  refreshPreview();
  if (block.__isNew) ensureRows(provider, wb.config.table).then(() => { suggestPeriods(wb, provider); buildDyn(); refreshPreview(); });
}

// ---------------- Map editor ----------------
// The columns a map reads, fitted to its table. Exported for the tests.
//
// Latitude and longitude used to be filled only while empty. A new map starts on the page's
// table, and when that table has no coordinates its first two columns stand in (Order, Date);
// switching "Data table" to one with Latitude and Longitude then kept those two, and the map drew
// no points (found scripting the tutorial, 3.8.4). The popup title, colour and tooltip columns
// went stale the same way. So a change of table drops every column the new table lacks and takes
// the coordinates detectLatLon finds there, even over an id both tables happen to have: that one
// was chosen for the old table. Opening the editor changes nothing that is set, so a column since
// renamed in Grist still shows as "not in this document" rather than being swapped behind the
// author's back.
export function fitMapColumns(config, cols, { tableChanged = false } = {}) {
  const has = (id) => cols.some((c) => c.id === id);
  const det = detectLatLon(cols);
  if (tableChanged) {
    config.latColumn = det.lat || (has(config.latColumn) ? config.latColumn : '');
    config.lonColumn = det.lon || (has(config.lonColumn) ? config.lonColumn : '');
    if (config.labelColumn && !has(config.labelColumn)) config.labelColumn = null;
    if (config.colorBy && !has(config.colorBy)) config.colorBy = null;
    if (config.markerColumn && !has(config.markerColumn)) config.markerColumn = null;
    if (Array.isArray(config.popupColumns)) config.popupColumns = config.popupColumns.filter(has);
  }
  if (!config.latColumn) config.latColumn = det.lat || (cols[0]?.id || '');
  if (!config.lonColumn) config.lonColumn = det.lon || (cols[1]?.id || '');
  return config;
}

// What a map point can show in place of its pin: any column but an Attachments one. A cell there
// holds file ids, which the map could only write as "1 file" on every point. Exported for the tests.
export function markerOptions(cols) {
  return [{ value: '', label: tr('— a pin —') }]
    .concat((cols || []).filter((c) => !/^Attachments/i.test(String(c.type || ''))).map((c) => ({ value: c.id, label: c.label })));
}

function openMapEditor(block, ctx) {
  const wb = clone(block); wb.config = wb.config || {};
  const provider = ctx.provider;
  wb.config.table = wb.config.table || provider.defaultTable();
  const previewHost = el('div', { class: 'ap-preview' });
  const refreshPreview = debounce(async () => {
    await ensureRows(provider, wb.config.table);
    previewHost.replaceChildren(renderBlock(clone(wb), { provider, config: { dataTable: wb.config.table } }));
    mountMaps(previewHost);
  }, 200);

  const dynHost = el('div');
  function buildDyn(tableChanged = false) {
    const cols = provider.columns(wb.config.table);
    fitMapColumns(wb.config, cols, { tableChanged });
    const opts = cols.map((c) => ({ value: c.id, label: c.label }));
    const optional = (label) => [{ value: '', label }].concat(opts);
    const pc = wb.config.popupColumns || [];
    const tip = [pc[0] || '', pc[1] || '', pc[2] || '', pc[3] || ''];
    const setTip = (i, v) => { tip[i] = v; wb.config.popupColumns = tip.filter(Boolean); refreshPreview(); };
    const modeField = field(tr('Draw'), segmented([{ value: 'points', label: tr('Points') }, { value: 'areas', label: tr('Areas') }],
      wb.config.mode === 'areas' ? 'areas' : 'points', (v) => { wb.config.mode = v; buildDyn(); refreshPreview(); }),
      tr('Points place each row by latitude and longitude. Areas fill the shapes of a GeoJSON file by a column\'s value.'));
    if (wb.config.mode === 'areas') {
      // The property list comes from the file itself, so nobody has to guess "name" vs "ISO_A3".
      const propHost = el('div');
      const fillProps = () => {
        const url = wb.config.geojsonUrl || '';
        const typed = () => propHost.replaceChildren(field(tr('GeoJSON property holding the key'),
          textInput(wb.config.featureProperty || '', (v) => { wb.config.featureProperty = v.trim(); refreshPreview(); }, { placeholder: tr('e.g. name') })));
        typed();
        if (!/^https:\/\//i.test(url)) return;
        geoProperties(url).then((keys) => {
          if (!keys.length || url !== wb.config.geojsonUrl) return;
          if (!keys.includes(wb.config.featureProperty)) { wb.config.featureProperty = keys[0]; refreshPreview(); }
          propHost.replaceChildren(field(tr('GeoJSON property holding the key'),
            selectInput(keys.map((k) => ({ value: k, label: k })), wb.config.featureProperty, (v) => { wb.config.featureProperty = v; refreshPreview(); })));
        }).catch(typed);
      };
      fillProps();
      dynHost.replaceChildren(
        rowsFields(wb, provider, refreshPreview),
        modeField,
        field(tr('GeoJSON URL'), textInput(wb.config.geojsonUrl || '', debounce((v) => { wb.config.geojsonUrl = v.trim(); fillProps(); refreshPreview(); }, 400),
          { placeholder: 'https://…/world-countries.geojson' }), tr('A public https:// link to a GeoJSON FeatureCollection. It is fetched by the viewer\'s browser, so its server must allow other sites to read it (CORS): GitHub raw files and gists do.')),
        propHost,
        field(tr('Column holding the same key'), selectInput(opts, wb.config.keyColumn || '', (v) => { wb.config.keyColumn = v; refreshPreview(); }),
          tr('Matched as text, ignoring case and leading zeros: 1 matches "01".')),
        field(tr('Value column (optional)'), selectInput(optional(tr('— count rows —')), wb.config.valueColumn || '', (v) => { wb.config.valueColumn = v || null; refreshPreview(); })),
        field(tr('Combine rows of one area with'), selectInput(AGGREGATIONS.map((a) => ({ value: a.id, label: a.label })), wb.config.agg || 'sum', (v) => { wb.config.agg = v; refreshPreview(); })),
        numberFormatField(wb, refreshPreview),
        field(tr('Colors'), segmented([{ value: 'steps', label: tr('Steps') }, { value: 'gradient', label: tr('Gradient') }],
          wb.config.scale === 'gradient' ? 'gradient' : 'steps', (v) => { wb.config.scale = v; buildDyn(); refreshPreview(); }),
          tr('Steps groups areas into a few shades with as many areas in each. Gradient shades each area by where its value sits between the lowest and the highest.')),
        ...(wb.config.scale === 'gradient' ? [] : [field(tr('Number of steps'),
          selectInput([2, 3, 4, 5, 6, 7, 8, 9].map((k) => ({ value: k, label: String(k) })), areaSteps(wb.config), (v) => { wb.config.steps = Number(v); refreshPreview(); }))]),
        field(tr('Range (optional)'), twoUp(
          textInput(wb.config.rangeMin ?? '', (v) => { wb.config.rangeMin = v.trim(); refreshPreview(); }, { type: 'number', placeholder: tr('Min: from the data') }),
          textInput(wb.config.rangeMax ?? '', (v) => { wb.config.rangeMax = v.trim(); refreshPreview(); }, { type: 'number', placeholder: tr('Max: from the data') })),
          tr('Fix the ends of the scale, e.g. 0 and 100 for a rate. Steps then cut that range into equal parts; values outside it take the end colors.')),
        (() => { const d = areaColors(wb.config, currentSeriesColors()[0]); return twoUp(
          field(tr('Color for the lowest'), colorInput(wb.config.colorLow || d.low, (v) => { wb.config.colorLow = v; refreshPreview(); })),
          field(tr('Color for the highest'), colorInput(wb.config.colorHigh || d.high, (v) => { wb.config.colorHigh = v; refreshPreview(); }))); })(),
        checkboxRow(tr('Show the background map'), wb.config.basemap !== false, (v) => { wb.config.basemap = v; refreshPreview(); }),
        field(tr('Tooltip title (optional)'), selectInput(optional(tr('— the key —')), wb.config.labelColumn || '', (v) => { wb.config.labelColumn = v || null; refreshPreview(); })),
      );
      return;
    }
    dynHost.replaceChildren(
      rowsFields(wb, provider, refreshPreview),
      modeField,
      field(tr('Latitude column'), selectInput(opts, wb.config.latColumn, (v) => { wb.config.latColumn = v; refreshPreview(); })),
      field(tr('Longitude column'), selectInput(opts, wb.config.lonColumn, (v) => { wb.config.lonColumn = v; refreshPreview(); })),
      field(tr('Popup title (optional)'), selectInput(optional(tr('— none —')), wb.config.labelColumn || '', (v) => { wb.config.labelColumn = v || null; refreshPreview(); })),
      field(tr('Color points by (optional)'), selectInput(optional(tr('— single color —')), wb.config.colorBy || '', (v) => { wb.config.colorBy = v || null; refreshPreview(); })),
      field(tr('Show on each point (optional)'), selectInput(markerOptions(cols), wb.config.markerColumn || '', (v) => { wb.config.markerColumn = v || null; refreshPreview(); }),
        tr('Each point shows this column\'s value in place of its pin, in the same color. A row with no value keeps its pin. Points close together show as a count until you zoom in.')),
      subhead(tr('Tooltip fields (optional)')),
      field(tr('Tooltip field 1'), selectInput(optional(tr('— none —')), tip[0], (v) => setTip(0, v))),
      field(tr('Tooltip field 2'), selectInput(optional(tr('— none —')), tip[1], (v) => setTip(1, v))),
      field(tr('Tooltip field 3'), selectInput(optional(tr('— none —')), tip[2], (v) => setTip(2, v))),
      field(tr('Tooltip field 4'), selectInput(optional(tr('— none —')), tip[3], (v) => setTip(3, v))),

    );
  }

  const body = [
    field(tr('Title'), textInput(wb.config.title || '', (v) => { wb.config.title = v; refreshPreview(); }, { placeholder: tr('Map') })),
    subtitleField(wb, 'map', refreshPreview, tr('e.g. %count mapped · %missing without coordinates')),
    field(tr('Data table'), tablePicker(provider, wb.config.table,
      async (v) => { wb.config.table = v; await ensureRows(provider, v); buildDyn(true); refreshPreview(); })),
    editDataRow(() => wb.config.table, ctx, () => openMapEditor(block, ctx)),
    dynHost,
    // Street and Terrain ship built in. A satellite layer does not, because no free global aerial
    // imagery permits redistribution without an account — so instead of hotlinking someone else's
    // servers against their terms, the block takes a tile URL from whoever holds the licence.
    subhead(tr('Extra map layer (optional)')),
    el('p', { class: 'ap-muted', style: { margin: '0 0 10px', fontSize: '12px' } }, [
      tr('Street and Terrain are included. To add satellite or any other basemap, paste a tile URL from a provider you have an account with (ArcGIS, MapTiler, Mapbox, Stadia, or your own server) along with the credit line they require.'),
    ]),
    field(tr('Tile URL'), textInput(wb.config.tileUrl || '', (v) => { wb.config.tileUrl = v.trim(); refreshPreview(); },
      { placeholder: 'https://…/{z}/{x}/{y}.png' })),
    twoUp(
      field(tr('Layer name'), textInput(wb.config.tileLabel || '', (v) => { wb.config.tileLabel = v; refreshPreview(); }, { placeholder: tr('Satellite') })),
      field(tr('Max zoom'), textInput(wb.config.tileMaxZoom || '', (v) => { wb.config.tileMaxZoom = v; refreshPreview(); }, { placeholder: '19' })),
    ),
    field(tr('Attribution'), textInput(wb.config.tileAttribution || '', (v) => { wb.config.tileAttribution = v; refreshPreview(); },
      { placeholder: tr('e.g. Tiles © Esri') })),
    widthField(wb, ctx, 12),
    subhead(tr('Live preview')), previewHost,
  ];
  buildDyn();
  const footer = [ghostBtn(tr('Cancel'), () => closeDrawer()), primaryBtn(tr('Apply'), 'check', () => { ctx.onApply(wb); closeDrawer(); })];
  openEditor(block.__isNew ? tr('Add map') : tr('Edit map'), body, footer, wb, ctx, refreshPreview);
  refreshPreview();
}

// Two fields side by side (e.g. Start/End, Prefix/Suffix).
function twoUp(a, b) {
  return el('div', { class: 'ap-row', style: { alignItems: 'flex-start' } }, [
    el('div', { style: { flex: '1' } }, [a]),
    el('div', { style: { flex: '1' } }, [b]),
  ]);
}
function iconBtn(ic, title, on, extra = '') {
  return el('button', { class: 'ap-btn ap-btn--icon ap-btn--sm ' + extra, title, 'aria-label': title, onClick: on }, [icon(ic)]);
}
function colorField(labelText, value, fallback, onChange) {
  return el('div', {}, [el('label', { class: 'ap-label', text: labelText }), colorInput(value || fallback, onChange)]);
}

// ---------------- Spacer editor ----------------
function openSpacerEditor(block, ctx) {
  const wb = clone(block); wb.config = wb.config || {};
  const previewHost = el('div', { class: 'ap-preview' });
  const refreshPreview = () => { previewHost.replaceChildren(renderBlock(clone(wb), { provider: ctx.provider, config: {} })); };
  const body = [
    field(tr('Height (pixels)'), textInput(String(wb.config.height ?? 40), (v) => { wb.config.height = Math.max(4, Math.min(240, Number(v) || 40)); refreshPreview(); }, { type: 'number' }),
      tr('Empty vertical space between other elements.')),
    widthField(wb, ctx, 12),
    subhead(tr('Live preview')), previewHost,
  ];
  const footer = [ghostBtn(tr('Cancel'), () => closeDrawer()), primaryBtn(tr('Apply'), 'check', () => { ctx.onApply(wb); closeDrawer(); })];
  openEditor(block.__isNew ? tr('Add spacer') : tr('Edit spacer'), body, footer, wb, ctx, refreshPreview);
  refreshPreview();
}

// ---------------- Button editor ----------------
function openButtonEditor(block, ctx) {
  const wb = clone(block); wb.config = wb.config || {};
  wb.config.target = wb.config.target || { kind: null, tab: null, url: null, newTab: true };
  const previewHost = el('div', { class: 'ap-preview' });
  const refreshPreview = debounce(() => { previewHost.replaceChildren(renderBlock(clone(wb), { provider: ctx.provider, config: {} })); }, 100);
  const body = [
    field(tr('Label'), textInput(wb.config.label || '', (v) => { wb.config.label = v; refreshPreview(); }, { placeholder: tr('e.g. Get started') })),
    field(tr('Style'), segmented([{ value: 'primary', label: tr('Primary') }, { value: 'soft', label: tr('Soft') }, { value: 'outline', label: tr('Outline') }], wb.config.style || 'primary', (v) => { wb.config.style = v; refreshPreview(); })),
    field(tr('Alignment'), segmented([{ value: 'left', label: tr('Left') }, { value: 'center', label: tr('Center') }, { value: 'right', label: tr('Right') }], wb.config.align || 'left', (v) => { wb.config.align = v; refreshPreview(); })),
    field(tr('Link'), linkTargetField(wb.config.target, ctx.site?.tabs, refreshPreview)),
    widthField(wb, ctx, 3),
    subhead(tr('Live preview')), previewHost,
  ];
  const footer = [ghostBtn(tr('Cancel'), () => closeDrawer()), primaryBtn(tr('Apply'), 'check', () => { ctx.onApply(wb); closeDrawer(); })];
  openEditor(block.__isNew ? tr('Add button') : tr('Edit button'), body, footer, wb, ctx, refreshPreview);
  refreshPreview();
}

// ---------------- Icon editor ----------------
function openIconEditor(block, ctx) {
  const wb = clone(block); wb.config = wb.config || {};
  wb.config.target = wb.config.target || { kind: null, tab: null, url: null, newTab: true };
  const site = ctx.site || {};
  const previewHost = el('div', { class: 'ap-preview' });
  const refreshPreview = debounce(() => { previewHost.replaceChildren(renderBlock(clone(wb), { provider: ctx.provider, config: {} })); }, 100);
  const body = [
    subhead(tr('Icon')), iconPickerField(site, wb.config, refreshPreview),
    field(tr('Size'), segmented([{ value: 's', label: tr('Small') }, { value: 'm', label: tr('Medium') }, { value: 'l', label: tr('Large') }], wb.config.size || 'm', (v) => { wb.config.size = v; refreshPreview(); })),
    twoUp(
      colorField(tr('Icon color'), wb.config.color, '#ffffff', (v) => { wb.config.color = v; refreshPreview(); }),
      colorField(tr('Background'), wb.config.bg, '#6d5efc', (v) => { wb.config.bg = v; refreshPreview(); }),
    ),
    field(tr('Alignment'), segmented([{ value: 'left', label: tr('Left') }, { value: 'center', label: tr('Center') }, { value: 'right', label: tr('Right') }], wb.config.align || 'left', (v) => { wb.config.align = v; refreshPreview(); })),
    field(tr('Link (optional)'), linkTargetField(wb.config.target, site.tabs, refreshPreview)),
    widthField(wb, ctx, 3),
    subhead(tr('Live preview')), previewHost,
  ];
  const footer = [ghostBtn(tr('Cancel'), () => closeDrawer()), primaryBtn(tr('Apply'), 'check', () => { ctx.onApply(wb); closeDrawer(); })];
  openEditor(block.__isNew ? tr('Add icon') : tr('Edit icon'), body, footer, wb, ctx, refreshPreview);
  refreshPreview();
}

// ---------------- Progress bar editor ----------------
function openProgressEditor(block, ctx) {
  const wb = clone(block); wb.config = wb.config || {};
  const provider = ctx.provider;
  wb.config.table = wb.config.table || provider.defaultTable();
  const previewHost = el('div', { class: 'ap-preview' });
  const refreshPreview = debounce(async () => {
    if (wb.config.mode === 'data') await ensureRows(provider, wb.config.table);
    previewHost.replaceChildren(renderBlock(clone(wb), { provider, config: { dataTable: wb.config.table } }));
  }, 100);

  const dynHost = el('div');
  function buildDyn() {
    const goal = () => field(tr('Target (goal)'), textInput(String(wb.config.target ?? 100), (v) => { wb.config.target = Number(v) || 0; refreshPreview(); }, { type: 'number' }));
    if (wb.config.mode === 'data') {
      const cols = provider.columns(wb.config.table);
      if (cols.length && !cols.find((c) => c.id === wb.config.valueColumn)) wb.config.valueColumn = cols[0].id;
      // The target too can come from the data (3.11.0): a column of the same rows, or — when the
      // bar is split by a Reference — a column of the row each copy stands for, so "planned against
      // actual" per ledger is one block, with the budget read from the ledger itself.
      const refCol = cols.find((c) => c.id === wb.config.split?.column && c.refTable);
      const refCols = refCol ? (provider.columns(refCol.refTable) || []) : [];
      if (wb.config.targetMode === 'ref' && !refCol) wb.config.targetMode = 'data';
      const tmode = wb.config.targetMode === 'ref' ? 'ref' : wb.config.targetMode === 'data' ? 'data' : 'manual';
      // A target is a number, so the first number column is the default, not the first column: on
      // the demo that was Month, whose max read as 2,025.
      const firstNumber = (list, not) => (list.find((c) => isMeasure(c) && c.id !== not) || list.find((c) => isMeasure(c)) || list[0])?.id;
      if (tmode === 'data' && cols.length && !cols.find((c) => c.id === wb.config.targetColumn)) wb.config.targetColumn = firstNumber(cols, wb.config.valueColumn);
      if (tmode === 'ref' && refCols.length && !refCols.find((c) => c.id === wb.config.targetColumn)) wb.config.targetColumn = firstNumber(refCols);
      dynHost.replaceChildren(
        field(tr('Data table'), tablePicker(provider, wb.config.table,
          async (v) => { wb.config.table = v; await ensureRows(provider, v); buildDyn(); refreshPreview(); })),
        editDataRow(() => wb.config.table, ctx, () => openProgressEditor(block, ctx)),
        rowsFields(wb, provider, refreshPreview),
        field(tr('Value column'), selectInput(cols.map((c) => ({ value: c.id, label: c.label })), wb.config.valueColumn, (v) => { wb.config.valueColumn = v; refreshPreview(); })),
        field(tr('Summarize by'), selectInput(AGGREGATIONS.map((a) => ({ value: a.id, label: a.label })), wb.config.agg || 'sum', (v) => { wb.config.agg = v; refreshPreview(); })),
        field(tr('Target comes from'), segmented([
          { value: 'manual', label: tr('Type a number') }, { value: 'data', label: tr('A column') },
          ...(refCol ? [{ value: 'ref', label: tr('The {refTable} row', { refTable: refCol.refTable }) }] : []),
        ], tmode, (v) => { wb.config.targetMode = v; buildDyn(); refreshPreview(); }),
        refCol ? null : tr('Split the bar by a Reference column below and the target can also come from the row each copy stands for.')),
        tmode === 'manual' ? goal()
          : tmode === 'data' ? twoUp(
            field(tr('Target column'), selectInput(cols.map((c) => ({ value: c.id, label: c.label })), wb.config.targetColumn, (v) => { wb.config.targetColumn = v; refreshPreview(); })),
            field(tr('Summarize by'), selectInput(AGGREGATIONS.map((a) => ({ value: a.id, label: a.label })), wb.config.targetAgg || 'max', (v) => { wb.config.targetAgg = v; refreshPreview(); })))
          : field(tr('Target column'), selectInput(refCols.map((c) => ({ value: c.id, label: c.label })), wb.config.targetColumn, (v) => { wb.config.targetColumn = v; refreshPreview(); }),
            tr('Each copy reads this column of its own {refTable} row — a ledger\'s Budget against what its invoices add up to.', { refTable: refCol.refTable })),
        splitFields(wb, provider, () => { buildDyn(); refreshPreview(); }, refreshPreview),
      );
    } else {
      dynHost.replaceChildren(
        field(tr('Current value'), textInput(String(wb.config.value ?? 0), (v) => { wb.config.value = Number(v) || 0; refreshPreview(); }, { type: 'number' })),
        goal(),
      );
    }
  }

  const body = [
    field(tr('Title'), textInput(wb.config.title || '', (v) => { wb.config.title = v; refreshPreview(); }, { placeholder: tr('e.g. Fundraising goal') })),
    field(tr('Value comes from'), segmented([{ value: 'manual', label: tr('Type a number') }, { value: 'data', label: tr('From my data') }], wb.config.mode || 'manual', (v) => { wb.config.mode = v; buildDyn(); refreshPreview(); })),
    dynHost,
    // Two fields, not one: a currency symbol has to lead the number and a unit has to follow it.
    field(tr('Prefix (optional)'), textInput(wb.config.prefix || '', (v) => { wb.config.prefix = v; refreshPreview(); }, { placeholder: tr('e.g. $, £ — goes before the number') })),
    field(tr('Suffix (optional)'), textInput(wb.config.suffix || '', (v) => { wb.config.suffix = v; refreshPreview(); }, { placeholder: tr('e.g. signups, hrs — goes after') })),
    colorField(tr('Bar color'), wb.config.color, '#6d5efc', (v) => { wb.config.color = v; refreshPreview(); }),
    widthField(wb, ctx, 4),
    subhead(tr('Live preview')), previewHost,
  ];
  buildDyn();
  const footer = [ghostBtn(tr('Cancel'), () => closeDrawer()), primaryBtn(tr('Apply'), 'check', () => { ctx.onApply(wb); closeDrawer(); })];
  openEditor(block.__isNew ? tr('Add progress bar') : tr('Edit progress bar'), body, footer, wb, ctx, refreshPreview);
  refreshPreview();
}

// ---------------- Counter editor ----------------
function openCounterEditor(block, ctx) {
  const wb = clone(block); wb.config = wb.config || {};
  const previewHost = el('div', { class: 'ap-preview' });
  const refreshPreview = debounce(() => {
    previewHost.replaceChildren(renderBlock(clone(wb), { provider: ctx.provider, config: {} }));
    mountCounters(previewHost);
  }, 150);
  const body = [
    field(tr('Label'), textInput(wb.config.label || '', (v) => { wb.config.label = v; refreshPreview(); }, { placeholder: tr('e.g. Happy customers') })),
    twoUp(
      field(tr('Start number'), textInput(String(wb.config.start ?? 0), (v) => { wb.config.start = Number(v) || 0; refreshPreview(); }, { type: 'number' })),
      field(tr('End number'), textInput(String(wb.config.end ?? 100), (v) => { wb.config.end = Number(v) || 0; refreshPreview(); }, { type: 'number' })),
    ),
    twoUp(
      field(tr('Prefix'), textInput(wb.config.prefix || '', (v) => { wb.config.prefix = v; refreshPreview(); }, { placeholder: 'e.g. ' + currencySign() })),
      field(tr('Suffix'), textInput(wb.config.suffix || '', (v) => { wb.config.suffix = v; refreshPreview(); }, { placeholder: 'e.g. +, %' })),
    ),
    field(tr('Decimal places'), textInput(String(wb.config.decimals ?? 0), (v) => { wb.config.decimals = Math.max(0, Math.min(4, Number(v) || 0)); refreshPreview(); }, { type: 'number' })),
    field(tr('Animation length (ms)'), textInput(String(wb.config.duration ?? 1400), (v) => { wb.config.duration = Math.max(200, Number(v) || 1400); refreshPreview(); }, { type: 'number' }),
      tr('How long the count-up takes once it scrolls into view.')),
    subhead(tr('Icon (optional)')), iconPickerField(ctx.site || {}, wb.config, refreshPreview),
    widthField(wb, ctx, 3),
    subhead(tr('Live preview')), previewHost,
  ];
  const footer = [ghostBtn(tr('Cancel'), () => closeDrawer()), primaryBtn(tr('Apply'), 'check', () => { ctx.onApply(wb); closeDrawer(); })];
  openEditor(block.__isNew ? tr('Add counter') : tr('Edit counter'), body, footer, wb, ctx, refreshPreview);
  refreshPreview();
}

// ---------------- Accordion editor ----------------
function openAccordionEditor(block, ctx) {
  const wb = clone(block); wb.config = wb.config || {};
  wb.config.items = wb.config.items?.length ? wb.config.items : [{ q: tr('Question one'), a: tr('Answer goes here.') }];
  const previewHost = el('div', { class: 'ap-preview' });
  const refreshPreview = debounce(() => { previewHost.replaceChildren(renderBlock(clone(wb), { provider: ctx.provider, config: {} })); }, 100);

  const itemsHost = el('div');
  function renderItems() {
    itemsHost.replaceChildren(subhead(tr('Questions & answers')));
    wb.config.items.forEach((it, i) => {
      const row = el('div', { class: 'ap-tabedit', style: { alignItems: 'flex-start', gap: '10px' } }, [
        el('div', { style: { flex: '1', display: 'flex', flexDirection: 'column', gap: '6px' } }, [
          textInput(it.q || '', (v) => { it.q = v; refreshPreview(); }, { placeholder: tr('Question') }),
          textInput(it.a || '', (v) => { it.a = v; refreshPreview(); }, { textarea: true, placeholder: tr('Answer') }),
        ]),
        el('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px' } }, [
          i > 0 ? iconBtn('arrowUp', tr('Move up'), () => swap(i, i - 1)) : null,
          i < wb.config.items.length - 1 ? iconBtn('arrowDown', tr('Move down'), () => swap(i, i + 1)) : null,
          wb.config.items.length > 1 ? iconBtn('trash', tr('Remove'), () => { wb.config.items.splice(i, 1); renderItems(); refreshPreview(); }, 'ap-btn--danger') : null,
        ]),
      ]);
      itemsHost.append(row);
    });
    itemsHost.append(el('button', { class: 'ap-btn ap-btn--soft', onClick: addItem }, [icon('plus'), tr('Add question')]));
  }
  function swap(a, b) { const it = wb.config.items; [it[a], it[b]] = [it[b], it[a]]; renderItems(); refreshPreview(); }
  function addItem() { wb.config.items.push({ q: '', a: '' }); renderItems(); refreshPreview(); }
  renderItems();

  const body = [
    field(tr('Title (optional)'), textInput(wb.config.title || '', (v) => { wb.config.title = v; refreshPreview(); }, { placeholder: tr('e.g. Frequently asked questions') })),
    checkboxRow(tr('First question open by default'), wb.config.openFirst !== false, (v) => { wb.config.openFirst = v; refreshPreview(); }),
    divider(), itemsHost,
    widthField(wb, ctx, 12),
    subhead(tr('Live preview')), previewHost,
  ];
  const footer = [ghostBtn(tr('Cancel'), () => closeDrawer()), primaryBtn(tr('Apply'), 'check', () => { ctx.onApply(wb); closeDrawer(); })];
  openEditor(block.__isNew ? tr('Add accordion') : tr('Edit accordion'), body, footer, wb, ctx, refreshPreview);
  refreshPreview();
}

// ---------------- Image editor ----------------
function openImageEditor(block, ctx) {
  const wb = clone(block); wb.config = wb.config || {};
  wb.config.mode = wb.config.mode || 'upload';
  wb.config.ref = wb.config.ref || { table: null, column: null, row: null };
  wb.config.link = wb.config.link || { kind: null, tab: null, url: null, newTab: true };
  const provider = ctx.provider;
  const previewHost = el('div', { class: 'ap-preview' });
  const refreshPreview = debounce(async () => {
    if (wb.config.mode === 'attachment' && wb.config.ref.table) await ensureRows(provider, wb.config.ref.table);
    previewHost.replaceChildren(renderBlock(clone(wb), { provider, config: {} }));
    mountAttachmentImages(previewHost);
  }, 150);

  const dynHost = el('div');
  function buildDyn() {
    if (wb.config.mode === 'upload') {
      dynHost.replaceChildren(
        el('div', { class: 'ap-row' }, [
          el('button', { class: 'ap-btn ap-btn--soft', onClick: () => pickImage(async (f) => {
            const picture = await pictureOf(f, 1600);
            if (picture) { wb.config.imageData = picture; buildDyn(); refreshPreview(); }
          }) }, [icon('image'), wb.config.imageData ? tr('Replace image') : tr('Upload image')]),
          wb.config.imageData ? el('button', { class: 'ap-btn ap-btn--ghost ap-btn--danger', onClick: () => { wb.config.imageData = null; buildDyn(); refreshPreview(); } }, [icon('trash'), tr('Remove')]) : null,
        ]),
      );
      return;
    }
    // Attachment mode — table/column/row all need to be picked; only tables with a real Grist
    // Attachments column are usable (see bridge.js's resolveAttachmentCell for the cell shape).
    const tables = provider.tables();
    if (!wb.config.ref.table) wb.config.ref.table = tables[0]?.id || null;
    const cols = provider.columns(wb.config.ref.table).filter((c) => /attach/i.test(c.type));
    if (cols.length && !cols.find((c) => c.id === wb.config.ref.column)) wb.config.ref.column = cols[0].id;
    const rows = provider.records(wb.config.ref.table);
    if (cols.length && rows.length && wb.config.ref.row == null) wb.config.ref.row = rows[0].id;
    dynHost.replaceChildren(
      field(tr('Data table'), tablePicker(provider, wb.config.ref.table,
        async (v) => { wb.config.ref.table = v; wb.config.ref.column = null; wb.config.ref.row = null; await ensureRows(provider, v); buildDyn(); refreshPreview(); })),
      editDataRow(() => wb.config.ref.table, ctx, () => openImageEditor(block, ctx)),
      !cols.length
        ? el('div', { class: 'ap-muted', style: { fontSize: '12px' }, text: tr('This table has no Attachments column. Add one in Grist, or switch to "Upload my own image".') })
        : el('div', {}, [
            field(tr('Attachment column'), selectInput(cols.map((c) => ({ value: c.id, label: c.label })), wb.config.ref.column, (v) => { wb.config.ref.column = v; refreshPreview(); })),
            field(tr('Row'), selectInput(rows.map((r) => ({ value: String(r.id), label: rowLabel(r, provider.columns(wb.config.ref.table)) })), String(wb.config.ref.row ?? ''), (v) => { wb.config.ref.row = Number(v); refreshPreview(); })),
          ]),
    );
  }

  const body = [
    field(tr('Image source'), segmented([{ value: 'upload', label: tr('Upload my own') }, { value: 'attachment', label: tr('From my Grist data') }], wb.config.mode, (v) => { wb.config.mode = v; buildDyn(); refreshPreview(); })),
    dynHost,
    field(tr('Alt text (accessibility)'), textInput(wb.config.alt || '', (v) => { wb.config.alt = v; }, { placeholder: tr('Describe the image') })),
    field(tr('Image size'), segmented(IMAGE_SIZES.map((n) => ({ value: n, label: n === 100 ? tr('Full width') : `${n}%` })), wb.config.size || 100,
      (v) => { if (v === 100) delete wb.config.size; else wb.config.size = v; refreshPreview(); }), tr('How much of the block\'s width the picture takes, on the page and in print.')),
    field(tr('Fit'), segmented([{ value: 'cover', label: tr('Fill & crop') }, { value: 'contain', label: tr('Show whole image') }, { value: 'natural', label: tr('Original shape') }], wb.config.fit || 'cover', (v) => { wb.config.fit = v; refreshPreview(); }),
      tr('The first two use a 16:10 frame. Original shape has no frame, so a tall picture makes a tall block.')),
    field(tr('Caption (optional)'), textInput(wb.config.caption || '', (v) => { wb.config.caption = v; refreshPreview(); }, { placeholder: tr('A short caption under the image') })),
    field(tr('Link (optional)'), linkTargetField(wb.config.link, ctx.site?.tabs, refreshPreview)),
    widthField(wb, ctx, 6),
    subhead(tr('Live preview')), previewHost,
  ];
  const footer = [ghostBtn(tr('Cancel'), () => closeDrawer()), primaryBtn(tr('Apply'), 'check', () => { ctx.onApply(wb); closeDrawer(); })];
  openEditor(block.__isNew ? tr('Add image') : tr('Edit image'), body, footer, wb, ctx, refreshPreview);
  // Row records aren't guaranteed pre-loaded (unlike columns, which GristProvider.init() always
  // pre-fetches) — prime them before the first build so an existing attachment-mode image's row
  // picker isn't briefly empty.
  (async () => {
    if (wb.config.mode === 'attachment' && wb.config.ref.table) await ensureRows(provider, wb.config.ref.table);
    buildDyn();
    refreshPreview();
  })();
}

// ---------------- Testimonials editor ----------------
function openTestimonialsEditor(block, ctx) {
  const wb = clone(block); wb.config = wb.config || {};
  wb.config.mode = wb.config.mode || 'manual';
  wb.config.entries = wb.config.entries?.length ? wb.config.entries : [{ name: '', quote: '', rating: 5, photoData: null }];
  const provider = ctx.provider;
  const previewHost = el('div', { class: 'ap-preview' });
  const refreshPreview = debounce(async () => {
    if (wb.config.mode === 'data' && wb.config.table) await ensureRows(provider, wb.config.table);
    previewHost.replaceChildren(renderBlock(clone(wb), { provider, config: {} }));
    mountAttachmentImages(previewHost);
  }, 150);

  const dynHost = el('div');
  function buildDyn() {
    if (wb.config.mode === 'manual') { dynHost.replaceChildren(manualEntriesEditor()); return; }
    const tables = provider.tables();
    if (!wb.config.table) wb.config.table = tables[0]?.id || null;
    const cols = provider.columns(wb.config.table);
    const attCols = cols.filter((c) => /attach/i.test(c.type));
    if (cols.length && !cols.find((c) => c.id === wb.config.nameColumn)) wb.config.nameColumn = cols[0].id;
    const optional = (label) => [{ value: '', label }].concat(cols.map((c) => ({ value: c.id, label: c.label })));
    dynHost.replaceChildren(
      field(tr('Data table'), tablePicker(provider, wb.config.table,
        async (v) => { wb.config.table = v; wb.config.nameColumn = null; wb.config.quoteColumn = null; wb.config.ratingColumn = null; wb.config.photoColumn = null; await ensureRows(provider, v); buildDyn(); refreshPreview(); })),
      editDataRow(() => wb.config.table, ctx, () => openTestimonialsEditor(block, ctx)),
      field(tr('Name column'), selectInput(cols.map((c) => ({ value: c.id, label: c.label })), wb.config.nameColumn, (v) => { wb.config.nameColumn = v; refreshPreview(); })),
      field(tr('Quote column'), selectInput(optional(tr('— none —')), wb.config.quoteColumn || '', (v) => { wb.config.quoteColumn = v || null; refreshPreview(); })),
      field(tr('Rating column (optional, 1–5)'), selectInput(optional(tr('— none —')), wb.config.ratingColumn || '', (v) => { wb.config.ratingColumn = v || null; refreshPreview(); })),
      attCols.length
        ? field(tr('Photo column (optional)'), selectInput([{ value: '', label: tr('— none —') }].concat(attCols.map((c) => ({ value: c.id, label: c.label }))), wb.config.photoColumn || '', (v) => { wb.config.photoColumn = v || null; refreshPreview(); }))
        : el('div', { class: 'ap-muted', style: { fontSize: '12px' }, text: tr('No Attachments column in this table — photos will show as an initial instead.') }),
      field(tr('Max testimonials shown'), textInput(String(wb.config.limit || 6), (v) => { wb.config.limit = Math.max(1, Math.min(24, Number(v) || 6)); refreshPreview(); }, { type: 'number' })),
    );
  }

  function manualEntriesEditor() {
    const host = el('div', {}, [subhead(tr('Testimonials'))]);
    wb.config.entries.forEach((e, i) => {
      const avatarPreview = el('div', { style: { marginBottom: '6px' } }, [avatarThumb(e)]);
      const row = el('div', { class: 'ap-tabedit', style: { alignItems: 'flex-start', gap: '10px' } }, [
        el('div', { style: { flex: '1', display: 'flex', flexDirection: 'column', gap: '6px' } }, [
          textInput(e.name || '', (v) => { e.name = v; refreshPreview(); }, { placeholder: tr('Name') }),
          textInput(e.quote || '', (v) => { e.quote = v; refreshPreview(); }, { textarea: true, placeholder: tr('What they said…') }),
          ratingPicker(e),
          avatarPreview,
          el('div', { class: 'ap-row' }, [
            el('button', { class: 'ap-btn ap-btn--soft ap-btn--sm', onClick: () => pickImage(async (f) => {
              const picture = await pictureOf(f, 200);
              if (picture) { e.photoData = picture; avatarPreview.replaceChildren(avatarThumb(e)); refreshPreview(); }
            }) }, [icon('image'), e.photoData ? tr('Replace photo') : tr('Add photo')]),
            e.photoData ? el('button', { class: 'ap-btn ap-btn--ghost ap-btn--sm ap-btn--danger', onClick: () => { e.photoData = null; avatarPreview.replaceChildren(avatarThumb(e)); refreshPreview(); } }, [icon('trash'), tr('Remove')]) : null,
          ]),
        ]),
        el('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px' } }, [
          i > 0 ? iconBtn('arrowUp', tr('Move up'), () => swapEntry(i, i - 1)) : null,
          i < wb.config.entries.length - 1 ? iconBtn('arrowDown', tr('Move down'), () => swapEntry(i, i + 1)) : null,
          wb.config.entries.length > 1 ? iconBtn('trash', tr('Remove'), () => { wb.config.entries.splice(i, 1); buildDyn(); refreshPreview(); }, 'ap-btn--danger') : null,
        ]),
      ]);
      host.append(row);
    });
    host.append(el('button', { class: 'ap-btn ap-btn--soft', onClick: () => { wb.config.entries.push({ name: '', quote: '', rating: 5, photoData: null }); buildDyn(); refreshPreview(); } }, [icon('plus'), tr('Add testimonial')]));
    return host;
  }
  function avatarThumb(e) {
    return e.photoData
      ? el('img', { src: e.photoData, alt: '', style: { width: '36px', height: '36px', borderRadius: '50%', objectFit: 'cover' } })
      : el('div', { class: 'ap-muted', style: { fontSize: '12px' }, text: tr('No photo (shows initial)') });
  }
  function ratingPicker(e) {
    const wrap = el('div', { class: 'ap-row', style: { gap: '3px' } });
    const rebuild = () => {
      wrap.replaceChildren();
      for (let i = 1; i <= 5; i++) {
        const b = el('button', { class: 'ap-btn ap-btn--icon ap-btn--sm', title: trn('{count} star', '{count} stars', i), style: { color: i <= (e.rating || 0) ? '#f5a524' : 'var(--ap-text-mute)' } }, [icon('star')]);
        b.addEventListener('click', () => { e.rating = i; rebuild(); refreshPreview(); });
        wrap.append(b);
      }
      const clear = el('button', { class: 'ap-btn ap-btn--ghost ap-btn--sm', text: tr('No rating') });
      clear.addEventListener('click', () => { e.rating = null; rebuild(); refreshPreview(); });
      wrap.append(clear);
    };
    rebuild();
    return wrap;
  }
  function swapEntry(a, b) { const arr = wb.config.entries; [arr[a], arr[b]] = [arr[b], arr[a]]; buildDyn(); refreshPreview(); }

  const body = [
    field(tr('Section title (optional)'), textInput(wb.config.title || '', (v) => { wb.config.title = v; refreshPreview(); }, { placeholder: tr('e.g. What people are saying') })),
    field(tr('Content comes from'), segmented([{ value: 'manual', label: tr('Type them in') }, { value: 'data', label: tr('From my data') }], wb.config.mode, (v) => { wb.config.mode = v; buildDyn(); refreshPreview(); })),
    dynHost,
    widthField(wb, ctx, 12),
    subhead(tr('Live preview')), previewHost,
  ];
  const footer = [ghostBtn(tr('Cancel'), () => closeDrawer()), primaryBtn(tr('Apply'), 'check', () => { ctx.onApply(wb); closeDrawer(); })];
  openEditor(block.__isNew ? tr('Add testimonials') : tr('Edit testimonials'), body, footer, wb, ctx, refreshPreview);
  (async () => {
    if (wb.config.mode === 'data' && wb.config.table) await ensureRows(provider, wb.config.table);
    buildDyn();
    refreshPreview();
  })();
}

// ---------------- Live data table editor ----------------
// Highlight ranges use spreadsheet A1 notation: column letter = position among the columns
// currently shown (A = leftmost shown column, regardless of the underlying table's real column
// order), row number = the row's position in the table as loaded (1 = first row) — stable even
// if a viewer later sorts or searches, since that only changes what's *visible*, not row identity.
function highlightsEditor(wb, refreshPreview) {
  wb.config.highlights = wb.config.highlights?.length ? wb.config.highlights : [];
  const host = el('div');
  function render() {
    host.replaceChildren(subhead(tr('Highlighted cells (optional)')));
    wb.config.highlights.forEach((h, i) => {
      const row = el('div', { class: 'ap-tabedit', style: { alignItems: 'flex-start', gap: '10px' } }, [
        el('div', { style: { flex: '1', display: 'flex', flexDirection: 'column', gap: '6px' } }, [
          textInput(h.ranges || '', (v) => { h.ranges = v; refreshPreview(); }, { placeholder: 'e.g. A1:A9, B3, B4:B7, C1' }),
          colorField(tr('Highlight color'), h.color, '#fff3b0', (v) => { h.color = v; refreshPreview(); }),
        ]),
        iconBtn('trash', tr('Remove'), () => { wb.config.highlights.splice(i, 1); render(); refreshPreview(); }, 'ap-btn--danger'),
      ]);
      host.append(row);
    });
    host.append(el('button', { class: 'ap-btn ap-btn--soft', onClick: () => { wb.config.highlights.push({ ranges: '', color: '#fff3b0' }); render(); refreshPreview(); } }, [icon('plus'), tr('Add highlight')]));
  }
  render();
  return field(null, host, tr('A = the first column shown, B = the second, and so on. Rows count from 1 in the order the table loads them, not the current sort.'));
}

function openLiveTableEditor(block, ctx) {
  const wb = clone(block); wb.config = wb.config || {};
  const provider = ctx.provider;
  wb.config.table = wb.config.table || provider.defaultTable();
  const previewHost = el('div', { class: 'ap-preview' });
  const refreshPreview = debounce(async () => {
    await ensureRows(provider, wb.config.table);
    previewHost.replaceChildren(renderBlock(clone(wb), { provider, config: {} }));
  }, 150);

  const dynHost = el('div'), widthHost = el('div'), groupHost = el('div'), colorHost = el('div');
  function buildDyn() {
    const cols = provider.columns(wb.config.table);
    if (!wb.config.columns?.length) wb.config.columns = cols.slice(0, 5).map((c) => c.id);
    // All three follow the columns picked: a width and a total need their column, and a colour says when its
    // column is not shown.
    const buildWidths = () => widthHost.replaceChildren(...widthFields(wb, cols, buildWidths, refreshPreview));
    const buildGroups = () => groupHost.replaceChildren(...groupFields(wb, provider, cols, buildGroups, refreshPreview));
    const buildColors = () => colorHost.replaceChildren(...colorRulesEditor(wb, provider, cols, refreshPreview));
    dynHost.replaceChildren(
      rowsFields(wb, provider, refreshPreview),
      subhead(tr('Columns to show')),
      columnPicker(cols, wb.config.columns, (ids) => { wb.config.columns = ids; buildWidths(); buildGroups(); buildColors(); refreshPreview(); }, { pickOrder: true }),
      widthHost,
      field(tr('Sorted when the page opens'), sortField(cols, wb, refreshPreview), tr('Ascending puts A, the earliest date or the smallest number first. Readers can still sort by any column.')),
    );
    buildWidths(); buildGroups(); buildColors();
  }

  const body = [
    field(tr('Title (optional)'), textInput(wb.config.title || '', (v) => { wb.config.title = v; refreshPreview(); }, { placeholder: tr('e.g. All submissions') })),
    field(tr('Data table'), tablePicker(provider, wb.config.table,
      async (v) => { wb.config.table = v; wb.config.columns = null; wb.config.defaultSort = null; for (const k of ['group', 'totals', 'rules', 'widths']) delete wb.config[k]; await ensureRows(provider, v); buildDyn(); refreshPreview(); })),
    editDataRow(() => wb.config.table, ctx, () => openLiveTableEditor(block, ctx)),
    dynHost, groupHost,
    divider(),
    colorHost,
    divider(),
    highlightsEditor(wb, refreshPreview),
    divider(),
    field(tr('Rows per page'), textInput(String(wb.config.pageSize || 10), (v) => { wb.config.pageSize = Math.max(3, Math.min(100, Number(v) || 10)); refreshPreview(); }, { type: 'number' })),
    checkboxRow(tr('Let viewers search'), wb.config.searchable !== false, (v) => { wb.config.searchable = v; refreshPreview(); }),
    checkboxRow(tr('Let viewers sort by clicking column headers'), wb.config.sortable !== false, (v) => { wb.config.sortable = v; refreshPreview(); }),
    widthField(wb, ctx, 12),
    subhead(tr('Live preview')), previewHost,
  ];
  const footer = [ghostBtn(tr('Cancel'), () => closeDrawer()), primaryBtn(tr('Apply'), 'check', () => { ctx.onApply(wb); closeDrawer(); })];
  openEditor(block.__isNew ? tr('Add data table') : tr('Edit data table'), body, footer, wb, ctx, refreshPreview);
  (async () => { await ensureRows(provider, wb.config.table); buildDyn(); refreshPreview(); })();
}

// What happens to a text longer than its column, and how wide the columns are (3.28.0, asked for by a reader of
// anupress.com). `redraw` rebuilds the fields, for the choice that shows the widths.
function widthFields(wb, cols, redraw, refresh) {
  const shown = (wb.config.columns || []).map((id) => cols.find((c) => c.id === id)).filter(Boolean);
  const on = !!wb.config.widths;
  const out = [
    field(tr('Long text'), selectInput([{ value: '', label: tr('One line, cut off with …') }, { value: 'wrap', label: tr('In full, on more lines') }], wb.config.longText || '',
      (v) => { if (v) wb.config.longText = v; else delete wb.config.longText; refresh(); }), tr('On paper it is always shown in full.')),
    checkboxRow(tr('Set the width of the columns'), on, (v) => { if (v) wb.config.widths = {}; else delete wb.config.widths; redraw(); refresh(); }),
  ];
  if (on) out.push(el('div', { class: 'ap-totalsfield' }, [
    ...shown.map((c) => {
      const input = textInput(wb.config.widths[c.id] ?? '', (v) => {
        const n = Math.round(Number(v));
        if (n > 0) wb.config.widths[c.id] = Math.min(200, n); else delete wb.config.widths[c.id];
        refresh();
      }, { type: 'number', placeholder: tr('automatic') });
      input.min = 1; input.max = 200;
      input.addEventListener('change', () => { input.value = wb.config.widths?.[c.id] ?? ''; });   // the width that counts, not "0" or "500"
      input.setAttribute('aria-label', tr('Width of {column}, in characters', { column: c.label || c.id }));
      return el('div', { class: 'ap-totalsfield__one' }, [el('span', { text: c.label || c.id }), input]);
    }),
    el('div', { class: 'ap-muted ap-totalsfield__note', text: tr('In characters, roughly. Numbers and dates are never cut off, so their columns can get wider.') }),
  ]));
  return out;
}

// Groups, subtotals and a total row (3.27.0). `redraw` rebuilds the fields around it, for a choice that
// shows or hides others.
function groupFields(wb, provider, cols, redraw, refresh) {
  const rows = provider.records(wb.config.table) || [], group = wb.config.group;
  const col = cols.find((c) => c.id === group?.column) || null;
  const shown = (wb.config.columns || []).map((id) => cols.find((c) => c.id === id)).filter((c) => c && holdsNumbers(c, rows));
  const set = (key, v) => { if (v) group[key] = v; else delete group[key]; };
  const orderHost = el('div');
  let drawOrder = () => {};
  const out = [
    subhead(tr('Groups and totals')),
    field(tr('Group the rows by'), selectInput([{ value: '', label: tr('— no groups —') }, ...cols.map((c) => ({ value: c.id, label: c.label || c.id }))], group?.column || '', (v) => {
      if (!v) delete wb.config.group;
      else {
        wb.config.group = { ...(group || {}), column: v };
        delete wb.config.group.period;
        const period = holdsDays(cols.find((c) => c.id === v), rows) ? fittingPeriod(rows, v, 24) : null;
        if (period) wb.config.group.period = period;
      }
      redraw(); refresh();
    }), group ? null : tr('One heading for each value, with its rows below. A date can be grouped by week, month, quarter or year.')),
  ];
  if (col) {
    if (holdsDays(col, rows)) out.push(field(tr('Group {column} by', { column: col.label || col.id }), selectInput(periodChoices(), group.period || '', (v) => { set('period', v); refresh(); })));
    // Follows the totals below: each of them can put the groups in order.
    drawOrder = () => {
      const sums = shown.filter((c) => wb.config.totals?.[c.id]);
      if (/^by:/.test(group.order || '') && !sums.some((c) => 'by:' + c.id === group.order)) delete group.order;
      orderHost.replaceChildren(field(tr('Order of groups'), selectInput([
        { value: '', label: tr('A to Z, or first to last') }, { value: 'desc', label: tr('Z to A, or last to first') },
        ...sums.map((c) => ({ value: 'by:' + c.id, label: tr('Largest {column} first', { column: c.label || c.id }) })),
        { value: 'rows', label: tr('Most rows first') },
      ], group.order || '', (v) => { set('order', v); refresh(); }), tr('Dates go by time, numbers by size, and a Choice column by its list in Grist.')));
    };
    drawOrder();
    out.push(
      orderHost,
      field(tr('When the page opens'), selectInput([
        { value: '', label: tr('Groups open') }, { value: 'folded', label: tr('Groups folded') }, { value: 'totals', label: tr('Only the groups, without their rows') },
      ], group.show || '', (v) => { set('show', v); refresh(); }),
      tr('Readers fold and unfold a group with a click on its name. On paper every group is open.')),
    );
  }
  if (shown.length) {
    const on = !!wb.config.totals;
    out.push(checkboxRow(col ? tr('Totals for each group and at the end') : tr('Totals at the end'), on, (v) => {
      if (v) wb.config.totals = Object.fromEntries(shown.map((c) => [c.id, firstTotal(c)]).filter(([, agg]) => agg));
      else delete wb.config.totals;
      redraw(); refresh();
    }));
    if (on) out.push(el('div', { class: 'ap-totalsfield' }, shown.map((c) => {
      const select = selectInput([{ value: '', label: tr('No total') }, ...AGGREGATIONS.filter((a) => a.id !== 'count').map((a) => ({ value: a.id, label: a.label }))], wb.config.totals[c.id] || '',
        (v) => { if (v) wb.config.totals[c.id] = v; else delete wb.config.totals[c.id]; drawOrder(); refresh(); });
      select.setAttribute('aria-label', c.label || c.id);
      return el('div', { class: 'ap-totalsfield__one' }, [el('span', { text: c.label || c.id }), select]);
    })));
  }
  return out;
}

// Colours by value (3.27.0): each rule is a condition like those of "Rows to use" and a colour.
const RULE_COLORS = ['#ffd6d6', '#fff3b0', '#d3f9d8', '#d6e8ff'];
function colorRulesEditor(wb, provider, cols, refresh) {
  const host = el('div', { class: 'ap-rulefields' });
  const table = wb.config.table;
  const draw = () => {
    const list = wb.config.rules || [];
    host.replaceChildren(...list.map((rule, i) => {
      const color = colorInput(rule.color, (v) => { rule.color = v; refresh(); });
      color.setAttribute('aria-label', tr('Color'));
      const hidden = rule.column && !(wb.config.columns || []).includes(rule.column);
      return el('div', { class: 'ap-rulefield' }, [
        el('div', { class: 'ap-rulefield__head' }, [
          color, el('span', { class: 'ap-rulefield__name', text: tr('Color {n}', { n: i + 1 }) }),
          iconBtn('trash', tr('Remove this color'), () => { list.splice(i, 1); if (!list.length) delete wb.config.rules; draw(); refresh(); }),
        ]),
        ...conditionFields(rule, { cols, provider, table, redraw: () => { draw(); refresh(); }, onValues: refresh,
          words: { column: tr('Look at'), which: tr('Color these'), dates: tr('Dates'), numbers: tr('Numbers'), values: tr('Values'), period: 'past' } }),
        hidden ? el('div', { class: 'ap-muted ap-rulefield__note', text: tr('This column is not in the table, so the whole row gets the color.') })
          : rule.column ? checkboxRow(tr('Color the whole row'), !!rule.row, (v) => { if (v) rule.row = true; else delete rule.row; refresh(); }) : null,
      ]);
    }), el('button', { class: 'ap-btn ap-btn--soft ap-btn--sm', type: 'button', onClick: () => {
      (wb.config.rules ||= []).push({ column: '', is: 'one', values: [], color: RULE_COLORS[list.length % RULE_COLORS.length] }); draw();
    } }, [icon('plus'), el('span', { text: tr('Add a color') })]));
  };
  draw();
  return [subhead(tr('Colors by value')),
    el('div', { class: 'ap-muted ap-rulefield__note', text: tr('Late payments red, low stock yellow. The color goes with the value, however the rows are sorted. Where two apply, the lower one wins.') }),
    host,
    ...(cols.some(hasChoiceColors) ? [checkboxRow(tr('Show choices in their colors from Grist'), !!wb.config.choiceColors, (v) => { if (v) wb.config.choiceColors = true; else delete wb.config.choiceColors; refresh(); })] : [])];
}

// The order a data table opens in. The renderer has always honoured defaultSort (templates set it),
// but nothing in the editor could, so a table of customers "quiet ones first" needed a hand-edited
// config (found building the Glutbohne case study, 3.10.6). Any column of the table, shown or not.
function sortField(cols, wb, refresh) {
  const ds = () => wb.config.defaultSort;
  const dirHost = el('div');
  const drawDir = () => dirHost.replaceChildren(...(ds()?.column
    ? [segmented([{ value: 'asc', label: tr('Ascending') }, { value: 'desc', label: tr('Descending') }], ds().dir || 'asc', (v) => { wb.config.defaultSort = { ...ds(), dir: v }; refresh(); })]
    : []));
  const known = cols.some((c) => c.id === ds()?.column);
  const sel = selectInput([{ value: '', label: tr('As in the table') }].concat(cols.map((c) => ({ value: c.id, label: c.label || c.id }))), known ? ds().column : '', (v) => {
    wb.config.defaultSort = v ? { column: v, dir: ds()?.dir || 'asc' } : null; drawDir(); refresh();
  });
  drawDir();
  return el('div', { style: { display: 'grid', gap: '8px' } }, [sel, dirHost]);
}

// ---------------- Shared: what a nested widget reads ----------------
// The table a nested widget reads (a Widget block, or an embed with Grist access) and the mapping
// for the columns it asks for. The columns come from the widget itself: when the live preview
// loads it, it tells the host which columns it wants — grist.ready({ columns }) — the host raises
// ap:nested-configure, and this section repaints with a picker per column. The request is kept on
// the block so the pickers are there next time without waiting for the widget to load.
function nestedDataSection(wb, ctx, refresh) {
  const provider = ctx.provider;
  const mapHost = el('div');
  const columnsFor = () => {
    const table = wb.config.table || linkedTableId() || provider.defaultTable();
    return table ? (provider.columns(table) || []) : [];
  };
  const paint = () => {
    const raw = wb.config.requested?.columns;
    const specs = Array.isArray(raw) ? raw.map((c) => (typeof c === 'string' ? { name: c } : c)).filter((c) => c && c.name) : [];
    if (!specs.length) {
      mapHost.replaceChildren(el('div', { class: 'ap-muted', style: { fontSize: '12px', marginBottom: '14px' },
        text: wb.config.requested ? tr('This widget does not ask for particular columns; it reads the table as it is.') : tr('Once the widget loads in the preview below, the columns it asks for appear here, each with a picker.') }));
      return;
    }
    const columns = columnsFor();
    const parts = [subhead(tr('Columns the widget asks for'))];
    for (const spec of specs) {
      const label = (spec.title || spec.name) + (spec.optional ? tr(' (optional)') : '');
      const cur = wb.config.mappings?.[spec.name];
      let control;
      if (spec.allowMultiple) {
        control = columnPicker(columns, Array.isArray(cur) ? cur : (cur ? [cur] : []), (ids) => { (wb.config.mappings ||= {})[spec.name] = ids; refresh(); });
      } else {
        control = selectInput([{ value: '', label: tr('Not mapped') }, ...columns.map((c) => ({ value: c.id, label: `${c.label || c.id} · ${c.type}` }))],
          Array.isArray(cur) ? (cur[0] || '') : (cur || ''), (v) => { (wb.config.mappings ||= {})[spec.name] = v || null; refresh(); });
      }
      parts.push(field(label, control, spec.description || (spec.type ? tr('The widget expects {type}.', { type: spec.type }) : null)));
    }
    mapHost.replaceChildren(...parts);
  };
  const onConfigure = (e) => {
    if (!mapHost.isConnected) { document.removeEventListener('ap:nested-configure', onConfigure); return; }
    if (e.detail?.blockId !== wb.id) return;
    const s = e.detail.settings || {};
    wb.config.requested = { columns: Array.isArray(s.columns) ? s.columns : null, requiredAccess: s.requiredAccess || null };
    paint();
  };
  document.addEventListener('ap:nested-configure', onConfigure);
  const tableField = field(tr('Table it reads'),
    tablePicker(provider, wb.config.table || '', (v) => { wb.config.table = v || null; paint(); refresh(); }, { blank: tr('The table this dashboard is linked to in Grist') }),
    tr('Pick a table and the widget reads that one. Leave it blank and it follows the table chosen for this dashboard in Grist, changes included.'));
  const forget = ghostBtn(tr('Forget the widget\'s saved settings'), async () => {
    await clearNestedOptions(wb.id);
    toast(tr('Cleared. The widget starts fresh the next time it loads.'), 'ok');
    refresh();
  });
  forget.classList.add('ap-btn--sm');
  paint();
  return [tableField, mapHost, el('div', { style: { margin: '0 0 14px' } }, [forget,
    el('div', { class: 'ap-muted', style: { fontSize: '11.5px', marginTop: '4px' }, text: tr('A widget keeps its own settings (a note, a chosen view) with this page. This clears them.') })])];
}

// ---------------- Widget editor ----------------
function openWidgetEditor(block, ctx) {
  const wb = clone(block); wb.config = wb.config || {};
  const previewHost = el('div', { class: 'ap-preview' });
  // Loading a whole widget on every keystroke of the URL would be a lot of loading.
  const refreshPreview = debounce(() => { previewHost.replaceChildren(renderBlock(clone(wb), { provider: ctx.provider, config: {} })); mountWidgets(previewHost); }, 600);
  const body = [
    el('div', { class: 'ap-trust ap-trust--warn' }, [
      icon('shield'),
      el('div', {}, [
        el('strong', { text: tr('Read-only: it sees the table chosen below and nothing else.') }),
        el('div', { class: 'ap-muted', text: tr('Writing to the document and reading other tables are blocked, so a widget that edits data (a kanban, a form…) will not save. It still receives that table\'s data: add only widgets you trust, from an address you know.') }),
      ]),
    ]),
    field(tr('Widget URL'), textInput(wb.config.url || '', (v) => { wb.config.url = v.trim(); refreshPreview(); }, { placeholder: 'https://…' }),
      tr('The same address you would paste into Grist\'s custom widget settings.')),
    ...nestedDataSection(wb, ctx, refreshPreview),
    field(tr('Height (pixels)'), textInput(String(wb.config.height ?? 420), (v) => { wb.config.height = widgetHeight(v); refreshPreview(); }, { type: 'number' }),
      tr('Up to {WIDGET_MAX_HEIGHT}. Give it the room it needs so it scrolls with the page, not inside its own frame.', { WIDGET_MAX_HEIGHT: WIDGET_MAX_HEIGHT })),
    widthField(wb, ctx, 12),
    subhead(tr('Live preview')), previewHost,
  ];
  const footer = [ghostBtn(tr('Cancel'), () => closeDrawer()), primaryBtn(tr('Apply'), 'check', () => { ctx.onApply(wb); closeDrawer(); })];
  openEditor(block.__isNew ? tr('Add widget') : tr('Edit widget'), body, footer, wb, ctx, refreshPreview);
  refreshPreview();
}

// ---------------- Embed editor ----------------
function openEmbedEditor(block, ctx) {
  const wb = clone(block); wb.config = wb.config || {};
  const previewHost = el('div', { class: 'ap-preview' });
  // Re-composing srcdoc reloads the whole iframe from scratch — a longer debounce than other
  // editors keeps that from firing on every keystroke.
  const refreshPreview = debounce(() => { previewHost.replaceChildren(renderBlock(clone(wb), { provider: ctx.provider, config: {} })); }, 500);

  // The trust note and the data section follow the access switch: sandboxed code gets neither a
  // table nor a mapping, because it cannot reach them.
  const trustHost = el('div');
  const dataHost = el('div');
  const paintAccess = () => {
    const on = wb.config.access === 'grist';
    trustHost.replaceChildren(el('div', { class: 'ap-trust' + (on ? ' ap-trust--warn' : '') }, [
      icon(on ? 'shield' : 'code'),
      el('div', {}, [
        el('strong', { text: on ? tr('Runs as a custom widget, read-only.') : tr('Runs in a sandboxed frame.') }),
        el('div', { class: 'ap-muted', html: on
          ? tr('The Grist plugin API is loaded ahead of your code, so it works as in a widget of your own: call <code>grist.ready({ columns: [&hellip;] })</code>, then <code>grist.onRecords(&hellip;)</code>. Your code can read the table you pick for it. Writing to the document and reading other tables are blocked. You\'re responsible for whatever you put here.')
          : tr('Your HTML, CSS and JavaScript run isolated from this widget and your Grist data — they can\'t read your tables, this widget\'s settings, or the page around them. You\'re responsible for whatever you put here.') }),
      ]),
    ]));
    dataHost.replaceChildren(...(on ? nestedDataSection(wb, ctx, refreshPreview) : []));
  };
  paintAccess();

  const body = [
    trustHost,
    field(tr('Access to your document'), segmented([{ value: 'none', label: tr('None (sandboxed)') }, { value: 'grist', label: tr('Grist plugin API') }], wb.config.access || 'none', (v) => { wb.config.access = v; paintAccess(); refreshPreview(); }),
      tr('With the plugin API, this block is a custom widget written in place.')),
    dataHost,
    field('HTML', textInput(wb.config.html || '', (v) => { wb.config.html = v; refreshPreview(); }, { textarea: true, placeholder: '<div>Hello world</div>' })),
    field('CSS', textInput(wb.config.css || '', (v) => { wb.config.css = v; refreshPreview(); }, { textarea: true, placeholder: 'div { color: teal; }' })),
    field('JavaScript', textInput(wb.config.js || '', (v) => { wb.config.js = v; refreshPreview(); }, { textarea: true, placeholder: 'console.log("hello")' })),
    field(tr('Height (pixels)'), textInput(String(wb.config.height ?? 300), (v) => { wb.config.height = Math.max(80, Math.min(4000, Number(v) || 300)); refreshPreview(); }, { type: 'number' }),
      tr('Up to 4000. Give an embedded form or page its full height so it scrolls with the dashboard, not inside its own frame.')),
    widthField(wb, ctx, 12),
    subhead(tr('Live preview')), previewHost,
  ];
  const footer = [ghostBtn(tr('Cancel'), () => closeDrawer()), primaryBtn(tr('Apply'), 'check', () => { ctx.onApply(wb); closeDrawer(); })];
  openEditor(block.__isNew ? tr('Add embed') : tr('Edit embed'), body, footer, wb, ctx, refreshPreview);
  refreshPreview();
}

// ---------------- QR code editor ----------------
/**
 * Barcode editor.
 *
 * Everything here is in millimetres, not pixels, and the panel says so — the module width IS the
 * scannability of the result, and someone who thinks they are choosing a display size will pick a
 * number that cannot be read by a scanner.
 */

// ---------------- Slicer editor ----------------
// A new slicer's label is its column's name (new-block.js). Exported for the tests.
//
// Changing the column, or the table, left that name behind: a slicer set to Year still said
// "Channel" above the years (found scripting the tutorial, 3.8.4). A label that still reads as
// the previous column's name was written by us, not the author, so it follows the new column. A
// label the author typed stays, and so does one they emptied: a slicer with no label already
// shows its column's name (render/slicer.js).
export function followColumnLabel(label, before, after) {
  return (label || '') === (before || '') ? (after || '') : label;
}

/**
 * Slicer editor.
 *
 * The one question an author has about a slicer is "what will it filter?", and the answer used to
 * be something they found out by trying it. The panel answers it live: as the table and column
 * change, the list of blocks the automatic rules would reach updates underneath. Naming the blocks
 * explicitly is there for when the rules are not what was meant — a chart that should stay whole
 * as context, say, while everything around it narrows.
 */
function openSlicerEditor(block, ctx) {
  const wb = clone(block); wb.config = wb.config || {};
  const site = ctx.site || {};
  const tab = (site.tabs || []).find((t) => t.id === ctx.tabId)
    || (site.tabs || []).find((t) => flattenBlocks(t.blocks).some((b) => b.id === block.id))
    || { blocks: [] };
  if (!wb.config.table) wb.config.table = ctx.provider.defaultTable();
  const previewHost = el('div', { class: 'ap-preview' });
  const reach = el('div', { class: 'ap-muted', style: { fontSize: '12px', marginTop: '6px' } });
  // A barcode or QR code has no title: by its name in the chooser and its caption ("Barcode: %Product × %Quantity"), not "barcode"
  const blockName = (b) => { const kind = blockCatalogEntry(b.type)?.title || b.type; return b.config?.title || b.config?.label || b.config?.heading || (b.config?.caption ? kind + ': ' + b.config.caption : kind); };
  // Blocks inside a Grid block are candidates too; the grid itself holds no data and is not.
  const siblings = flattenBlocks(tab.blocks).filter((b) => b.id !== block.id && b.type !== 'slicer' && b.type !== 'grid');

  const refreshPreview = debounce(() => {
    previewHost.replaceChildren(renderBlock(clone(wb), { provider: ctx.provider, config: site }));
    if (Array.isArray(wb.config.targets)) {
      const n = wb.config.targets.length;
      reach.textContent = n ? trn('Filters {count} chosen block on this page.', 'Filters {count} chosen blocks on this page.', n) : tr('Filters nothing until you choose some blocks below.');
      return;
    }
    const hit = affectedBlocks(wb, tab, ctx.provider);
    reach.textContent = hit.length
      ? trn('Filters {count} block on this page: {blocks}.', 'Filters {count} blocks on this page: {blocks}.', hit.length, { blocks: hit.map(blockName).join(', ') })
      : (wb.config.table && wb.config.column ? tr('Reaches no other block on this page yet — none shares this column or references this table.') : '');
  }, 150);

  // The name a column goes by, as new-block.js writes it into a new slicer's label.
  const columnName = (table, id) => {
    const c = (ctx.provider.columns(table) || []).find((x) => x.id === id);
    return c ? (c.label || c.id) : (id || '');
  };
  const labelInput = textInput(wb.config.label || '', (v) => { wb.config.label = v; refreshPreview(); }, { placeholder: tr('Shown above the choices') });
  const followColumn = (before, after) => {
    const next = followColumnLabel(wb.config.label, before, after);
    if (next !== wb.config.label) { wb.config.label = next; labelInput.value = next; }
  };

  const columnField = () => {
    const cols = (ctx.provider.columns(wb.config.table) || []).map((c) => ({ value: c.id, label: c.label || c.id }));
    return selectInput([{ value: '', label: tr('Choose a column…') }, ...cols], wb.config.column || '', (v) => {
      followColumn(columnName(wb.config.table, wb.config.column), columnName(wb.config.table, v));
      wb.config.column = v; delete wb.config.defaults; drawChoices(); drawDefaults(); refreshPreview();
    });
  };
  const columnHost = el('div', {}, [columnField()]);

  // Asked for on the community forum: a master list of every applicant is right for the yearly
  // review and wrong for the daily page, which should open already narrowed to this year's
  // cohort. The author ticks the choices here; the reader can still widen or clear them.
  const defaultsHost = el('div');
  const column = () => (ctx.provider.columns(wb.config.table) || []).find((c) => c.id === wb.config.column) || null;
  const drawDefaults = () => {
    defaultsHost.replaceChildren();
    if (!wb.config.table || !wb.config.column) return;
    if (wb.config.range) {
      const inputs = rangeInputs(parseRange(wb.config.defaults?.[0]), (from, to) => {
        const k = rangeKey(from, to);
        if (k) wb.config.defaults = [k]; else delete wb.config.defaults;
        refreshPreview();
      }, { col: column(), label: tr('Start with this range') });
      defaultsHost.append(field(tr('Start with this range'), inputs, tr('Both ends are included. Leave one empty for no limit on that side. Readers can change or clear them.')));
      return;
    }
    const picked = new Set((wb.config.defaults || []).map(String));
    // A default the data no longer has (last year's cohort) is still listed, so it can be unticked.
    const options = slicerOptions(ctx.provider.baseProvider || ctx.provider, wb.config.table, wb.config.column, { limit: 60, keep: picked });
    const gone = options.filter((o) => o.missing && picked.has(o.key)).length;
    const row = el('div', { class: 'ap-slicer__chips' }, options.map((o) => el('button', {
      type: 'button', class: 'ap-chip ap-slicer__chip' + (picked.has(o.key) ? ' is-active' : '') + (o.missing ? ' is-missing' : ''), 'aria-pressed': picked.has(o.key) ? 'true' : 'false',
      title: o.missing ? tr('No rows have this value now') : null,
      onClick: () => {
        if (picked.has(o.key)) picked.delete(o.key); else if (wb.config.multi === false) { picked.clear(); picked.add(o.key); } else picked.add(o.key);
        wb.config.defaults = [...picked];
        if (!wb.config.defaults.length) delete wb.config.defaults;
        drawDefaults(); refreshPreview();
      },
    }, [el('span', { text: o.label })])));
    defaultsHost.append(field(tr('Start with these picked'), row, picked.size
      ? trn('Opens narrowed to {count} choice. Readers can change or clear it.', 'Opens narrowed to {count} choices. Readers can change or clear it.', picked.size)
        + (gone ? ' ' + trn('One of them is not in the data now (dashed), so it matches no rows.', '{count} of them are not in the data now (dashed), so they match no rows.', gone) : '')
      : tr('Nothing picked: the page opens showing every row.')));
  };
  // How the reader picks: from the column's values or, on a date or number column, with two ends.
  const choicesHost = el('div');
  const drawChoices = () => {
    const ends = rangeOf(column());
    const isDate = ends?.type === 'date';
    if (!ends) delete wb.config.range;
    choicesHost.replaceChildren(...[
      ends ? field(tr('Filter by'), segmented([{ value: 'values', label: tr('Values in the column') }, { value: 'range', label: isDate ? tr('Start and end date') : tr('Minimum and maximum') }],
        wb.config.range ? 'range' : 'values', (v) => {
          if (v === 'range') { wb.config.range = true; delete wb.config.required; } else delete wb.config.range;
          delete wb.config.defaults; drawChoices(); drawDefaults(); refreshPreview();
        })) : null,
      ...(wb.config.range ? [
        checkboxRow(tr('Show how many rows are in the range'), wb.config.showCounts !== false, (v) => { wb.config.showCounts = v; refreshPreview(); }),
      ] : [
        twoUp(
          field(tr('Show as'), segmented([{ value: 'auto', label: tr('Auto') }, { value: 'chips', label: tr('Chips') }, { value: 'dropdown', label: tr('Menu') }],
            wb.config.style || 'auto', (v) => { wb.config.style = v; refreshPreview(); }), tr('Auto uses chips up to twelve choices, then a menu.')),
          field(tr('Selection'), segmented([{ value: 'multi', label: tr('Several') }, { value: 'single', label: tr('One') }],
            wb.config.multi === false ? 'single' : 'multi', (v) => { wb.config.multi = v !== 'single'; refreshPreview(); })),
        ),
        checkboxRow(tr('Show how many rows each choice has'), wb.config.showCounts !== false, (v) => { wb.config.showCounts = v; refreshPreview(); }),
        checkboxRow(tr('Always keep one value'), !!wb.config.required, (v) => { if (v) wb.config.required = true; else delete wb.config.required; refreshPreview(); }),
        checkboxRow(tr('Only offer choices that fit the other slicers'), !!wb.config.cascade, (v) => { if (v) wb.config.cascade = true; else delete wb.config.cascade; refreshPreview(); }),
      ]),
    ].filter(Boolean));
  };
  // The choices are in the rows, and a dashboard only loads the tables its blocks read.
  const loadChoices = () => {
    const table = wb.config.table;
    if (!table || (ctx.provider.records(table) || []).length) return;
    ensureRows(ctx.provider, table).then((rows) => { if (rows?.length && wb.config.table === table) { drawDefaults(); refreshPreview(); } });
  };
  drawChoices(); drawDefaults(); loadChoices();

  const targetsHost = el('div', { class: 'ap-slicer-targets' });
  const drawTargets = () => {
    targetsHost.replaceChildren();
    if (!Array.isArray(wb.config.targets)) return;
    if (!siblings.length) { targetsHost.append(el('div', { class: 'ap-muted', text: tr('No other blocks on this page yet.') })); return; }
    for (const b of siblings) {
      targetsHost.append(checkboxRow(blockName(b), wb.config.targets.includes(b.id), (on) => {
        const set = new Set(wb.config.targets);
        if (on) set.add(b.id); else set.delete(b.id);
        wb.config.targets = [...set];
        refreshPreview();
      }));
    }
    // joinChosenSlicers (data/slicer.js): said here so nobody wonders why a new chart is ticked
    targetsHost.append(el('div', { class: 'ap-muted', style: { fontSize: '12px', marginTop: '4px' }, text: tr('A block you add later is ticked here when this slicer can reach it. Untick it to leave it out.') }));
  };

  const body = [
    field(tr('Table'), tablePicker(ctx.provider, wb.config.table, (v) => {
      // No column is picked on the new table yet, so a following label empties (the slicer then
      // says "Filter") and takes the name of whichever column is picked next.
      followColumn(columnName(wb.config.table, wb.config.column), '');
      wb.config.table = v; wb.config.column = ''; delete wb.config.defaults;
      columnHost.replaceChildren(columnField());
      drawChoices(); drawDefaults(); refreshPreview(); loadChoices();
    })),
    field(tr('Column'), columnHost, tr('The values in this column become the choices. A Choice, Reference or Text column works best.')),
    field(tr('Label (optional)'), labelInput),
    choicesHost,
    checkboxRow(tr('Same choice on every page with this slicer'), !!wb.config.shared, (v) => { if (v) wb.config.shared = true; else delete wb.config.shared; refreshPreview(); }),
    subhead(tr('When the page opens')),
    defaultsHost,
    checkboxRow(tr('Remember each reader\'s last choice on their device'), !!wb.config.remember, (v) => { wb.config.remember = v; refreshPreview(); }),
    checkboxRow(tr('Follow the row selected in Grist'), !!wb.config.follow, (v) => { if (v) wb.config.follow = true; else delete wb.config.follow; refreshPreview(); }),
    el('div', { class: 'ap-muted', style: { fontSize: '12px', margin: '-4px 0 8px' }, text: tr('When a row is selected in the table this widget is on, the slicer picks that row\'s value, or the row itself if its column refers to that table. Use “Select by” in Grist to link the widget to the table.') }),
    subhead(tr('What it filters')),
    field(tr('Blocks'), segmented([{ value: 'auto', label: tr('Automatic') }, { value: 'custom', label: tr('Choose') }],
      Array.isArray(wb.config.targets) ? 'custom' : 'auto', (v) => {
        if (v === 'custom') wb.config.targets = affectedBlocks(wb, tab, ctx.provider).map((b) => b.id);
        else delete wb.config.targets;
        drawTargets(); refreshPreview();
      }),
      tr('Automatic reaches any block whose table shares this column, and follows reference columns both ways.')),
    targetsHost,
    reach,
    widthField(wb, ctx, 12),
    subhead(tr('Live preview')), previewHost,
  ];
  const footer = [ghostBtn(tr('Cancel'), () => closeDrawer()), primaryBtn(tr('Apply'), 'check', () => { ctx.onApply(wb); closeDrawer(); })];
  openEditor(block.__isNew ? tr('Add slicer') : tr('Edit slicer'), body, footer, wb, ctx, refreshPreview);
  drawTargets();
  refreshPreview();
}

// ---------------- Grid editor ----------------
// The grid's own settings are its shape. Its blocks are added from the page — every empty cell has
// an Add button, and a block in a cell is edited and deleted like any other — so this panel is the
// one place to change how many cells there are, and it says what a smaller shape would cost.
function openGridEditor(block, ctx) {
  const wb = clone(block); wb.config = normalizeGrid(wb.config);
  const previewHost = el('div', { class: 'ap-preview' });
  const warn = el('div', { class: 'ap-muted', style: { fontSize: '12px', marginTop: '6px' } });
  const count = el('div', { class: 'ap-muted', style: { fontSize: '12px' } });
  const refreshPreview = debounce(() => {
    previewHost.replaceChildren(renderBlock(clone(wb), { provider: ctx.provider, config: ctx.site || {} }));
    mountCharts(previewHost); mountCounters(previewHost);
    const total = wb.config.cols * wb.config.rows, filled = total - laidOutCells(wb.config).filter((x) => !x.block).length;
    count.textContent = trn('{filled} of {count} cell hold a block. Fill the rest from the page: each empty cell has an Add button.', '{filled} of {count} cells hold a block. Fill the rest from the page: each empty cell has an Add button.', total, { filled });
  }, 150);
  // Always from the section as it was opened, so that trying a smaller size and going back to a larger
  // one keeps the blocks that did not fit in between.
  const { cols: oldCols, rows: oldRows } = wb.config, oldCells = cellsFrom(seenIn(wb.config), oldCols, oldRows);
  const resize = (cols, rows) => {
    const { cells, dropped } = resizeCells(oldCells, oldCols, oldRows, cols, rows);
    wb.config.cols = cols; wb.config.rows = rows; wb.config.cells = cells;
    warn.textContent = dropped.length
      ? trn('{count} block no longer fits at this size and will be removed when you apply. Cancel keeps it.', '{count} blocks no longer fit at this size and will be removed when you apply. Cancel keeps them.', dropped.length)
      : '';
    refreshPreview();
  };
  const dims = [];
  for (let n = GRID_MIN; n <= GRID_MAX; n++) dims.push({ value: n, label: String(n) });
  const body = [
    field(tr('Title (optional)'), textInput(wb.config.title || '', (v) => { wb.config.title = v; refreshPreview(); }, { placeholder: tr('Shown above the cells') }),
      tr('With a title the grid draws as a panel. Without one it is invisible and only its blocks show.')),
    twoUp(
      field(tr('Columns'), segmented(dims, wb.config.cols, (v) => resize(v, wb.config.rows))),
      field(tr('Rows'), segmented(dims, wb.config.rows, (v) => resize(wb.config.cols, v))),
    ),
    warn,
    field(tr('Gap between cells'), segmented([{ value: 'compact', label: tr('Compact') }, { value: 'normal', label: tr('Normal') }, { value: 'roomy', label: tr('Roomy') }],
      wb.config.gap, (v) => { wb.config.gap = v; refreshPreview(); })),
    count,
    widthField(wb, ctx, 12),
    subhead(tr('Live preview')), previewHost,
  ];
  const footer = [ghostBtn(tr('Cancel'), () => closeDrawer()), primaryBtn(tr('Apply'), 'check', () => { ctx.onApply(wb); closeDrawer(); })];
  openEditor(block.__isNew ? tr('Add grid') : tr('Edit grid'), body, footer, wb, ctx, refreshPreview);
  refreshPreview();
}

function openBarcodeEditor(block, ctx) {
  const wb = clone(block); wb.config = wb.config || {};
  const previewHost = el('div', { class: 'ap-preview' });
  const hint = el('div', { class: 'ap-muted', style: { fontSize: '12px', marginTop: '6px' } });
  const refreshPreview = debounce(() => {
    previewHost.replaceChildren(renderBlock(clone(wb), { provider: ctx.provider, config: {} }));
    const sym = SYMBOLOGIES[wb.config.symbology] || SYMBOLOGIES.code128;
    const svg = previewHost.querySelector('svg');
    hint.textContent = svg
      ? tr('{label} · prints {value} wide by {value2} tall', { label: sym.label, value: svg.getAttribute('width'), value2: svg.getAttribute('height') })
      : sym.hint;
  }, 150);
  const body = [
    field(tr('Symbology'), segmented(Object.values(SYMBOLOGIES).map((s) => ({ value: s.id, label: s.label })),
      wb.config.symbology || 'code128', (v) => { wb.config.symbology = v; refreshPreview(); }),
      tr('Code 128 carries any text and suits asset tags and internal references. EAN and UPC take the digits printed on retail packaging.')),
    field(tr('Value'), textInput(wb.config.value || '', (v) => { wb.config.value = v; refreshPreview(); }, { placeholder: tr('e.g. AC-0007 or 5901234123457') }),
      tr('For EAN and UPC the check digit is worked out for you, so paste the number with or without it. In a printout that repeats per record, %ColumnName is replaced by that row\'s value.')),
    twoUp(
      field(tr('Bar width'), textInput(String(wb.config.moduleMm ?? DEFAULT_MODULE_MM), (v) => {
        wb.config.moduleMm = Math.max(MIN_MODULE_MM, Math.min(MAX_MODULE_MM, Number(v) || DEFAULT_MODULE_MM)); refreshPreview();
      }), tr('Millimetres, for the narrowest bar. Below about 0.25 many printers and hand scanners start to struggle.')),
      field(tr('Height'), textInput(String(wb.config.heightMm ?? DEFAULT_HEIGHT_MM), (v) => {
        wb.config.heightMm = Math.max(5, Math.min(120, Number(v) || DEFAULT_HEIGHT_MM)); refreshPreview();
      }), tr('Millimetres.')),
    ),
    checkboxRow(tr('Show the number underneath'), wb.config.showText !== false, (v) => { wb.config.showText = v; refreshPreview(); }),
    twoUp(
      colorField(tr('Bars'), wb.config.fg, '#000000', (v) => { wb.config.fg = v; refreshPreview(); }),
      colorField(tr('Background'), wb.config.bg, '#ffffff', (v) => { wb.config.bg = v; refreshPreview(); }),
    ),
    field(tr('Caption (optional)'), textInput(wb.config.caption || '', (v) => { wb.config.caption = v; refreshPreview(); }, { placeholder: tr('e.g. Asset tag') })),
    widthField(wb, ctx, 3),
    subhead(tr('Live preview')), previewHost, hint,
  ];
  const footer = [ghostBtn(tr('Cancel'), () => closeDrawer()), primaryBtn(tr('Apply'), 'check', () => { ctx.onApply(wb); closeDrawer(); })];
  openEditor(block.__isNew ? tr('Add barcode') : tr('Edit barcode'), body, footer, wb, ctx, refreshPreview);
  refreshPreview();
}

// ---------------- Label or form editor ----------------
// Which table, which rows and in what order. What stands on the page is the designer's (free-designer.js).
function openFreeEditor(block, ctx) {
  const wb = clone(block); wb.config = wb.config || {};
  const provider = ctx.provider;
  // A new block starts with the first columns of its table; another table picked before anything was
  // changed starts over with its own.
  let starter = block.__isNew ? JSON.stringify(wb.config.items || []) : null;
  const previewHost = el('div', { class: 'ap-preview' }), summary = el('div', { class: 'ap-muted', style: { fontSize: '12px', margin: '6px 0 14px' } });
  const load = async () => { if (wb.config.table) await ensureRows(provider, wb.config.table); };
  const refreshPreview = debounce(async () => {
    await load();
    summary.textContent = describeFree(wb.config);
    previewHost.replaceChildren(renderBlock(clone(wb), { provider, config: {} }));
    mountFree(previewHost); mountAttachmentImages(previewHost);
  }, 150);
  const design = el('button', { class: 'ap-btn ap-btn--primary', type: 'button', style: { width: '100%', justifyContent: 'center' } }, [icon('ruler'), el('span', { text: tr('Open the designer') })]);
  design.addEventListener('click', async () => {
    await load();
    const child = (wb.config.items || []).map((i) => i?.kind === 'table' && i.table).filter(Boolean);
    if (child.length) { try { await provider.prime?.(child); } catch { /* the designer says what is missing */ } }
    openFreeDesigner({ config: wb.config, provider: ownRows(wb, provider), onDone: (made) => { Object.assign(wb.config, made); starter = null; drawData(); refreshPreview(); } });
  });
  const dataHost = el('div');
  const drawData = async () => {
    await load();
    const cols = wb.config.table ? provider.columns(wb.config.table) || [] : [], options = cols.map((c) => ({ value: c.id, label: c.label || c.id }));
    const keep = (key) => (v) => { if (v) wb.config[key] = v; else delete wb.config[key]; refreshPreview(); };
    dataHost.replaceChildren(...[
      field(tr('Data table'), tablePicker(provider, wb.config.table || '', (v) => {
        wb.config.table = v || null;
        for (const key of ['only', 'sortColumn', 'sortDesc', 'copiesColumn']) delete wb.config[key];
        if (starter !== null && JSON.stringify(wb.config.items || []) === starter) {
          wb.config.items = starterItems(v ? provider.columns(v) || [] : [], wb.config).map(slimItem); starter = JSON.stringify(wb.config.items);
        }
        drawData(); refreshPreview();
      }, { blank: tr('— no table: one page —') }), tr('Every row becomes one page, or one label.')),
      editDataRow(() => wb.config.table, ctx, () => openFreeEditor(wb, ctx)),
      ...(cols.length ? [
        twoUp(field(tr('Order of the rows'), selectInput([{ value: '', label: tr('As in the table') }, ...options], wb.config.sortColumn || '', keep('sortColumn'))),
          field(tr('Copies of each'), selectInput([{ value: '', label: tr('One') }, ...cols.filter((c) => /^(Int|Numeric)/.test(c.type || '')).map((c) => ({ value: c.id, label: c.label || c.id }))], wb.config.copiesColumn || '', keep('copiesColumn')), tr('A number column says how many. 0 prints none.'))),
        checkboxRow(tr('Largest or latest first'), wb.config.sortDesc, keep('sortDesc')),
        rowsFields(wb, provider, refreshPreview)] : []),
    ].filter(Boolean));
  };
  const body = [
    design, summary,
    field(tr('Title (optional)'), textInput(wb.config.title || '', (v) => { wb.config.title = v; refreshPreview(); }), tr('Shown above it on the page, never on the paper.')),
    dataHost, widthField(wb, ctx, 6),
    subhead(tr('Live preview')), previewHost,
  ];
  const footer = [ghostBtn(tr('Cancel'), () => closeDrawer()), primaryBtn(tr('Apply'), 'check', () => { ctx.onApply(wb); closeDrawer(); })];
  openEditor(block.__isNew ? tr('Add label or form') : tr('Edit label or form'), body, footer, wb, ctx, refreshPreview);
  drawData(); refreshPreview();
}

function openQRCodeEditor(block, ctx) {
  const wb = clone(block); wb.config = wb.config || {};
  const previewHost = el('div', { class: 'ap-preview' });
  const provider = ctx.provider;
  const refreshPreview = debounce(async () => {
    if (wb.config.mode === 'data') await ensureRows(provider, wb.config.table);
    previewHost.replaceChildren(renderBlock(clone(wb), { provider, config: {} }));
  }, 150);

  // Where the codes come from: one text, or a column with one code per row.
  const sourceHost = el('div'), widthHost = el('div'), levelHost = el('div');
  const drawLevel = () => levelHost.replaceChildren(wb.config.code === 'dm' ? '' : field(tr('Error correction'), segmented([
    { value: 'L', label: tr('Low') }, { value: 'M', label: tr('Medium') }, { value: 'Q', label: tr('Quartile') }, { value: 'H', label: tr('High') },
  ], wb.config.level || 'M', (v) => { wb.config.level = v; refreshPreview(); }),
  tr('Higher levels stay scannable even if the code gets partly damaged or covered, but hold less text at a given size.')));
  async function drawSource() {
    widthHost.replaceChildren(widthField(wb, ctx, 3));
    if (wb.config.mode !== 'data') {
      sourceHost.replaceChildren(field(tr('Link or text'), textInput(wb.config.text || '', (v) => { wb.config.text = v; refreshPreview(); }, { textarea: true, placeholder: 'https://example.com' }),
        tr('Anything works — a URL, a phone number, plain text. Generated entirely in the browser; nothing is sent anywhere.')));
      return;
    }
    const table = wb.config.table;
    const rows = await ensureRows(provider, table);
    if (wb.config.mode !== 'data' || wb.config.table !== table) return;   // changed again while the rows loaded
    const cols = provider.columns(table) || [];
    if (!wb.config.column) Object.assign(wb.config, guessQrColumns(cols, rows));
    const options = cols.map((c) => ({ value: c.id, label: c.label }));
    const colorColumn = (label, key) => field(label, selectInput([{ value: '', label: tr('— same for all codes —') }, ...options], wb.config[key] || '', (v) => { if (v) wb.config[key] = v; else delete wb.config[key]; refreshPreview(); }));
    sourceHost.replaceChildren(...[
      field(tr('Data table'), tablePicker(provider, table, (v) => { wb.config.table = v; wb.config.column = null; wb.config.labelColumn = null; delete wb.config.fgColumn; delete wb.config.bgColumn; drawSource(); })),
      editDataRow(() => wb.config.table, ctx, () => openQRCodeEditor(wb, ctx)),
      twoUp(
        field(tr('Link or text column'), selectInput(options, wb.config.column, (v) => { wb.config.column = v; refreshPreview(); })),
        field(tr('Name under each code'), selectInput([{ value: '', label: tr('— the link itself —') }, ...options], wb.config.labelColumn || '', (v) => { wb.config.labelColumn = v || null; refreshPreview(); })),
      ),
      twoUp(colorColumn(tr('Code color column'), 'fgColumn'), colorColumn(tr('Background column'), 'bgColumn')),
      el('div', { class: 'ap-muted', style: { fontSize: '12px', margin: '-4px 0 12px' }, text: tr('A hex code per row, such as #000091. An empty cell, or two colors too close to scan, keeps the colors chosen below. Phones read a dark code on a light background best.') }),
      field(tr('Show at most'), textInput(String(wb.config.limit ?? QR_LIMIT), (v) => { wb.config.limit = clamp(Number(v) || QR_LIMIT, 1, QR_MAX); refreshPreview(); }, { type: 'number' }),
        tr('One code per row, skipping empty cells. The page\'s slicers decide which rows show. A link too long for the chosen error correction uses a lower one.')),
    ].filter(Boolean));
    refreshPreview();
  }
  const setMode = (v) => {
    if (v === 'data') {
      wb.config.mode = 'data'; wb.config.table = wb.config.table || provider.defaultTable();
      if ((wb.span || 3) === 3) wb.span = 12;   // a sheet of codes needs the room one code does not
    } else for (const k of ['mode', 'table', 'column', 'labelColumn', 'fgColumn', 'bgColumn', 'limit']) delete wb.config[k];   // a leftover table would put this block in a slicer's reach
    drawSource(); refreshPreview();
  };
  const body = [
    field(tr('Type'), segmented([{ value: 'qr', label: tr('QR code') }, { value: 'dm', label: 'DataMatrix' }], wb.config.code || 'qr', (v) => { if (v === 'dm') wb.config.code = v; else delete wb.config.code; drawLevel(); refreshPreview(); }),
      tr('DataMatrix is the small square code on parts and medicine packs. Scanners read it, a phone often needs a scanner app for it.')),
    field(tr('Codes from'), segmented([{ value: 'text', label: tr('A link or text') }, { value: 'data', label: tr('A data column') }], wb.config.mode === 'data' ? 'data' : 'text', setMode)),
    sourceHost,
    levelHost,
    twoUp(
      colorField(tr('Code color'), wb.config.fg, '#000000', (v) => { wb.config.fg = v; refreshPreview(); }),
      colorField(tr('Background'), wb.config.bg, '#ffffff', (v) => { wb.config.bg = v; refreshPreview(); }),
    ),
    field(tr('Size (pixels)'), textInput(String(wb.config.size ?? 200), (v) => { wb.config.size = Math.max(80, Math.min(600, Number(v) || 200)); refreshPreview(); }, { type: 'number' })),
    field(tr('Caption (optional)'), textInput(wb.config.caption || '', (v) => { wb.config.caption = v; refreshPreview(); }, { placeholder: tr('e.g. Scan to donate') })),
    widthHost,
    subhead(tr('Live preview')), previewHost,
  ];
  const footer = [ghostBtn(tr('Cancel'), () => closeDrawer()), primaryBtn(tr('Apply'), 'check', () => { ctx.onApply(wb); closeDrawer(); })];
  openEditor(block.__isNew ? tr('Add QR code') : tr('Edit QR code'), body, footer, wb, ctx, refreshPreview);
  drawSource(); drawLevel(); refreshPreview();
}

// ---------------- Countdown editor ----------------
function openCountdownEditor(block, ctx) {
  const wb = clone(block); wb.config = wb.config || {};
  wb.config.targetDate = wb.config.targetDate || new Date(Date.now() + 7 * 86400000).toISOString();
  const previewHost = el('div', { class: 'ap-preview' });
  const refreshPreview = debounce(() => {
    previewHost.replaceChildren(renderBlock(clone(wb), { provider: ctx.provider, config: {} }));
    mountCountdowns(previewHost);
  }, 200);

  // datetime-local wants a timezone-free "local" string; shifting by the local offset before
  // calling toISOString() is the standard trick to populate one from a UTC-based Date.
  const dt = new Date(wb.config.targetDate);
  const localStr = new Date(dt.getTime() - dt.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

  const body = [
    field(tr('Title (optional)'), textInput(wb.config.title || '', (v) => { wb.config.title = v; refreshPreview(); }, { placeholder: tr('e.g. Early-bird pricing ends') })),
    field(tr('Counts down to'), textInput(localStr, (v) => { if (v) { wb.config.targetDate = new Date(v).toISOString(); refreshPreview(); } }, { type: 'datetime-local' })),
    field(tr('Message once it ends'), textInput(wb.config.expiredText || '', (v) => { wb.config.expiredText = v; refreshPreview(); }, { placeholder: tr('e.g. This offer has ended.') })),
    colorField(tr('Number color'), wb.config.color, '#6d5efc', (v) => { wb.config.color = v; refreshPreview(); }),
    widthField(wb, ctx, 4),
    subhead(tr('Live preview')), previewHost,
  ];
  const footer = [ghostBtn(tr('Cancel'), () => closeDrawer()), primaryBtn(tr('Apply'), 'check', () => { ctx.onApply(wb); closeDrawer(); })];
  openEditor(block.__isNew ? tr('Add countdown') : tr('Edit countdown'), body, footer, wb, ctx, refreshPreview);
  refreshPreview();
}

// ---------------- Timeline editor ----------------
function openTimelineEditor(block, ctx) {
  const wb = clone(block); wb.config = wb.config || {};
  wb.config.items = wb.config.items?.length ? wb.config.items : [{ date: '', title: '', description: '' }];
  const previewHost = el('div', { class: 'ap-preview' });
  const refreshPreview = debounce(() => { previewHost.replaceChildren(renderBlock(clone(wb), { provider: ctx.provider, config: {} })); }, 100);

  const itemsHost = el('div');
  function renderItems() {
    itemsHost.replaceChildren(subhead(tr('Milestones')));
    wb.config.items.forEach((it, i) => {
      const row = el('div', { class: 'ap-tabedit', style: { alignItems: 'flex-start', gap: '10px' } }, [
        el('div', { style: { flex: '1', display: 'flex', flexDirection: 'column', gap: '6px' } }, [
          textInput(it.date || '', (v) => { it.date = v; refreshPreview(); }, { placeholder: tr('e.g. 2020, or March 2024') }),
          textInput(it.title || '', (v) => { it.title = v; refreshPreview(); }, { placeholder: tr('Milestone title') }),
          textInput(it.description || '', (v) => { it.description = v; refreshPreview(); }, { textarea: true, placeholder: tr('A short description (optional)') }),
        ]),
        el('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px' } }, [
          i > 0 ? iconBtn('arrowUp', tr('Move up'), () => swap(i, i - 1)) : null,
          i < wb.config.items.length - 1 ? iconBtn('arrowDown', tr('Move down'), () => swap(i, i + 1)) : null,
          wb.config.items.length > 1 ? iconBtn('trash', tr('Remove'), () => { wb.config.items.splice(i, 1); renderItems(); refreshPreview(); }, 'ap-btn--danger') : null,
        ]),
      ]);
      itemsHost.append(row);
    });
    itemsHost.append(el('button', { class: 'ap-btn ap-btn--soft', onClick: () => { wb.config.items.push({ date: '', title: '', description: '' }); renderItems(); refreshPreview(); } }, [icon('plus'), tr('Add milestone')]));
  }
  function swap(a, b) { const arr = wb.config.items; [arr[a], arr[b]] = [arr[b], arr[a]]; renderItems(); refreshPreview(); }
  renderItems();

  const body = [
    field(tr('Title (optional)'), textInput(wb.config.title || '', (v) => { wb.config.title = v; refreshPreview(); }, { placeholder: tr('e.g. Our history') })),
    divider(), itemsHost,
    widthField(wb, ctx, 12),
    subhead(tr('Live preview')), previewHost,
  ];
  const footer = [ghostBtn(tr('Cancel'), () => closeDrawer()), primaryBtn(tr('Apply'), 'check', () => { ctx.onApply(wb); closeDrawer(); })];
  openEditor(block.__isNew ? tr('Add timeline') : tr('Edit timeline'), body, footer, wb, ctx, refreshPreview);
  refreshPreview();
}

// ---------------- Divider editor ----------------
function openDividerEditor(block, ctx) {
  const wb = clone(block); wb.config = wb.config || {};
  const previewHost = el('div', { class: 'ap-preview' });
  const refreshPreview = () => { previewHost.replaceChildren(renderBlock(clone(wb), { provider: ctx.provider, config: {} })); };
  const body = [
    field(tr('Style'), segmented([{ value: 'solid', label: tr('Solid') }, { value: 'dashed', label: tr('Dashed') }, { value: 'dotted', label: tr('Dotted') }], wb.config.style || 'solid', (v) => { wb.config.style = v; refreshPreview(); })),
    field(tr('Thickness (pixels)'), textInput(String(wb.config.thickness ?? 1), (v) => { wb.config.thickness = Math.max(1, Math.min(10, Number(v) || 1)); refreshPreview(); }, { type: 'number' })),
    colorField(tr('Color'), wb.config.color, '#d0d5dd', (v) => { wb.config.color = v; refreshPreview(); }),
    widthField(wb, ctx, 12),
    subhead(tr('Live preview')), previewHost,
  ];
  const footer = [ghostBtn(tr('Cancel'), () => closeDrawer()), primaryBtn(tr('Apply'), 'check', () => { ctx.onApply(wb); closeDrawer(); })];
  openEditor(block.__isNew ? tr('Add divider') : tr('Edit divider'), body, footer, wb, ctx, refreshPreview);
  refreshPreview();
}

// ---------------- Page break ----------------
// Nothing to set: the editor says what it does, and Apply puts it on the page.
function openPageBreakEditor(block, ctx) {
  const wb = clone(block); wb.config = wb.config || {};
  const body = [el('p', { class: 'ap-muted', text: tr('A new sheet of paper starts after this line when the page, or a printout that includes it, is printed.') })];
  const footer = [ghostBtn(tr('Cancel'), () => closeDrawer()), primaryBtn(tr('Apply'), 'check', () => { ctx.onApply(wb); closeDrawer(); })];
  openEditor(block.__isNew ? tr('Add page break') : tr('Edit page break'), body, footer, wb, ctx, null);
}

// ---------------- Pricing table editor ----------------
function defaultPlan() {
  return { name: tr('Plan'), price: '$0', period: tr('/mo'), features: [tr('Feature one')], highlighted: false, buttonLabel: tr('Choose'), buttonTarget: { kind: null, tab: null, url: null, newTab: true } };
}
function openPricingEditor(block, ctx) {
  const wb = clone(block); wb.config = wb.config || {};
  wb.config.plans = wb.config.plans?.length ? wb.config.plans : [defaultPlan()];
  const previewHost = el('div', { class: 'ap-preview' });
  const refreshPreview = debounce(() => { previewHost.replaceChildren(renderBlock(clone(wb), { provider: ctx.provider, config: {} })); }, 150);

  const plansHost = el('div');
  function renderPlans() {
    plansHost.replaceChildren(subhead(tr('Plans')));
    wb.config.plans.forEach((p, i) => {
      p.buttonTarget = p.buttonTarget || { kind: null, tab: null, url: null, newTab: true };
      const featuresHost = el('div');
      function renderFeatures() {
        featuresHost.replaceChildren();
        (p.features ||= []).forEach((f, fi) => {
          featuresHost.append(el('div', { class: 'ap-row' }, [
            textInput(f, (v) => { p.features[fi] = v; refreshPreview(); }, { placeholder: tr('e.g. Unlimited projects') }),
            iconBtn('trash', tr('Remove feature'), () => { p.features.splice(fi, 1); renderFeatures(); refreshPreview(); }, 'ap-btn--danger'),
          ]));
        });
        featuresHost.append(el('button', { class: 'ap-btn ap-btn--ghost ap-btn--sm', onClick: () => { p.features.push(''); renderFeatures(); refreshPreview(); } }, [icon('plus'), tr('Add feature')]));
      }
      renderFeatures();

      const planBody = el('div', { style: { flex: '1', display: 'flex', flexDirection: 'column', gap: '8px' } }, [
        textInput(p.name || '', (v) => { p.name = v; refreshPreview(); }, { placeholder: tr('Plan name') }),
        twoUp(
          textInput(p.price || '', (v) => { p.price = v; refreshPreview(); }, { placeholder: 'e.g. $29' }),
          textInput(p.period || '', (v) => { p.period = v; refreshPreview(); }, { placeholder: tr('e.g. /month') }),
        ),
        checkboxRow(tr('Highlight this plan'), !!p.highlighted, (v) => { p.highlighted = v; refreshPreview(); }),
        subhead(tr('Features')), featuresHost,
        subhead(tr('Button')),
        textInput(p.buttonLabel || '', (v) => { p.buttonLabel = v; refreshPreview(); }, { placeholder: tr('Button label') }),
        linkTargetField(p.buttonTarget, ctx.site?.tabs, refreshPreview),
      ]);
      const row = el('div', { class: 'ap-tabedit', style: { alignItems: 'flex-start', gap: '10px' } }, [
        planBody,
        el('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px' } }, [
          i > 0 ? iconBtn('arrowUp', tr('Move up'), () => swapPlan(i, i - 1)) : null,
          i < wb.config.plans.length - 1 ? iconBtn('arrowDown', tr('Move down'), () => swapPlan(i, i + 1)) : null,
          wb.config.plans.length > 1 ? iconBtn('trash', tr('Remove plan'), () => { wb.config.plans.splice(i, 1); renderPlans(); refreshPreview(); }, 'ap-btn--danger') : null,
        ]),
      ]);
      plansHost.append(row, divider());
    });
    plansHost.append(el('button', { class: 'ap-btn ap-btn--soft', onClick: () => { wb.config.plans.push(defaultPlan()); renderPlans(); refreshPreview(); } }, [icon('plus'), tr('Add plan')]));
  }
  function swapPlan(a, b) { const arr = wb.config.plans; [arr[a], arr[b]] = [arr[b], arr[a]]; renderPlans(); refreshPreview(); }
  renderPlans();

  const body = [
    field(tr('Section title (optional)'), textInput(wb.config.title || '', (v) => { wb.config.title = v; refreshPreview(); }, { placeholder: tr('e.g. Choose your plan') })),
    plansHost,
    widthField(wb, ctx, 12),
    subhead(tr('Live preview')), previewHost,
  ];
  const footer = [ghostBtn(tr('Cancel'), () => closeDrawer()), primaryBtn(tr('Apply'), 'check', () => { ctx.onApply(wb); closeDrawer(); })];
  openEditor(block.__isNew ? tr('Add pricing table') : tr('Edit pricing table'), body, footer, wb, ctx, refreshPreview);
  refreshPreview();
}

// ---------------- Calendar editor ----------------
function openCalendarEditor(block, ctx) {
  const wb = clone(block); wb.config = wb.config || {};
  const provider = ctx.provider;
  wb.config.table = wb.config.table || provider.defaultTable();
  const previewHost = el('div', { class: 'ap-preview' });
  // No mountCalendars() call here on purpose: drag-to-reschedule and polling only ever activate
  // on a genuinely live page (ctx.edit === null, see render/calendar.js) — this preview always
  // passes edit:undefined, so there's nothing for it to mount.
  const refreshPreview = debounce(async () => {
    await ensureRows(provider, wb.config.table);
    previewHost.replaceChildren(renderBlock(clone(wb), { provider, config: {} }));
  }, 150);

  // Migrate any pre-existing single detailColumn onto the new detailColumns array so old configs
  // keep their detail field when reopened here.
  if (!wb.config.detailColumns) wb.config.detailColumns = wb.config.detailColumn ? [wb.config.detailColumn] : [];
  delete wb.config.detailColumn;

  const dynHost = el('div');
  function buildDyn() {
    const cols = provider.columns(wb.config.table);
    if (cols.length && !cols.find((c) => c.id === wb.config.dateColumn)) wb.config.dateColumn = (cols.find((c) => /date/i.test(c.type)) || cols[0])?.id;
    if (cols.length && !cols.find((c) => c.id === wb.config.titleColumn)) wb.config.titleColumn = cols[0]?.id;
    const optional = (label) => [{ value: '', label }].concat(cols.map((c) => ({ value: c.id, label: c.label })));
    // Up to four detail fields shown in the click popover, same pattern as the map's tooltip fields.
    const dc = wb.config.detailColumns || [];
    const detail = [dc[0] || '', dc[1] || '', dc[2] || '', dc[3] || ''];
    const setDetail = (i, v) => { detail[i] = v; wb.config.detailColumns = detail.filter(Boolean); refreshPreview(); };
    dynHost.replaceChildren(
      rowsFields(wb, provider, refreshPreview),
      field(tr('Date column'), selectInput(cols.map((c) => ({ value: c.id, label: c.label })), wb.config.dateColumn, (v) => { wb.config.dateColumn = v; refreshPreview(); }),
        tr('Dragging an event to a new day on the live page writes the new date back to this column.')),
      field(tr('Event title column'), selectInput(cols.map((c) => ({ value: c.id, label: c.label })), wb.config.titleColumn, (v) => { wb.config.titleColumn = v; refreshPreview(); })),
      field(tr('Color events by (optional)'), selectInput(optional(tr('— single color —')), wb.config.colorBy || '', (v) => { wb.config.colorBy = v || null; refreshPreview(); })),
      subhead(tr('Details shown on click (optional)')),
      field(tr('Detail field 1'), selectInput(optional(tr('— none —')), detail[0], (v) => setDetail(0, v))),
      field(tr('Detail field 2'), selectInput(optional(tr('— none —')), detail[1], (v) => setDetail(1, v))),
      field(tr('Detail field 3'), selectInput(optional(tr('— none —')), detail[2], (v) => setDetail(2, v))),
      field(tr('Detail field 4'), selectInput(optional(tr('— none —')), detail[3], (v) => setDetail(3, v))),
    );
  }

  const body = [
    field(tr('Title'), textInput(wb.config.title || '', (v) => { wb.config.title = v; refreshPreview(); }, { placeholder: tr('e.g. Task calendar') })),
    field(tr('Data table'), tablePicker(provider, wb.config.table,
      async (v) => { wb.config.table = v; wb.config.dateColumn = null; wb.config.titleColumn = null; await ensureRows(provider, v); buildDyn(); refreshPreview(); })),
    editDataRow(() => wb.config.table, ctx, () => openCalendarEditor(block, ctx)),
    dynHost,
    checkboxRow(tr('Let viewers drag events to reschedule'), wb.config.draggable !== false, (v) => { wb.config.draggable = v; refreshPreview(); }),
    widthField(wb, ctx, 12),
    subhead(tr('Live preview')),
    el('div', { class: 'ap-muted', style: { fontSize: '12px', marginBottom: '6px' }, text: tr('Dragging only works on the real published page, not in this preview — and picks up direct Grist edits on its own every ~15s while open.') }),
    previewHost,
  ];
  const footer = [ghostBtn(tr('Cancel'), () => closeDrawer()), primaryBtn(tr('Apply'), 'check', () => { ctx.onApply(wb); closeDrawer(); })];
  openEditor(block.__isNew ? tr('Add calendar') : tr('Edit calendar'), body, footer, wb, ctx, refreshPreview);
  (async () => { await ensureRows(provider, wb.config.table); buildDyn(); refreshPreview(); })();
}

// ---------------- Invoice ----------------
// The most configuration of any block, because an invoice is the one place where guessing wrong is
// not cosmetic — the wrong column in the "amount" slot is a wrong bill. So every mapping is a
// visible dropdown with a sensible guess pre-selected, grouped by the question it answers: where
// the invoices are, who they are for, what is on them, who is sending them, and the money.
function openInvoiceEditor(block, ctx) {
  const wb = clone(block); wb.config = wb.config || {};
  const provider = ctx.provider;
  const c = wb.config;
  c.table = c.table || provider.defaultTable();
  c.from = c.from || { name: '', address: '', email: '', phone: '', taxId: '', logoData: null };

  const previewHost = el('div', { class: 'ap-preview' });
  const refreshPreview = debounce(async () => {
    await ensureRows(provider, c.table);
    if (c.itemsTable) await ensureRows(provider, c.itemsTable);
    if (c.clientTable) await ensureRows(provider, c.clientTable);
    previewHost.replaceChildren(renderBlock(clone(wb), { provider, config: { dataTable: c.table } }));
  }, 200);

  const colOpts = (table, allowNone = true, noneLabel = tr('— none —')) => {
    const opts = (provider.columns(table) || []).map((x) => ({ value: x.id, label: x.label }));
    return allowNone ? [{ value: '', label: noneLabel }].concat(opts) : opts;
  };
  const set = (key) => (v) => { c[key] = v || null; refreshPreview(); };
  const setFrom = (key) => (v) => { c.from[key] = v; refreshPreview(); };
  const hint = (text) => el('div', { class: 'ap-muted', style: { fontSize: '11.5px', margin: '-6px 0 10px' }, text });

  // Rebuilt whenever the invoice table changes, since every column dropdown below depends on it.
  const mapHost = el('div');
  function buildMap() {
    mapHost.replaceChildren(
      field(tr('Invoice number'), selectInput(colOpts(c.table), c.numberColumn || '', set('numberColumn'))),
      field(tr('Client'), selectInput(colOpts(c.table), c.clientColumn || '', set('clientColumn'))),
      twoUp(
        field(tr('Issue date'), selectInput(colOpts(c.table), c.dateColumn || '', set('dateColumn'))),
        field(tr('Due date'), selectInput(colOpts(c.table), c.dueColumn || '', set('dueColumn'))),
      ),
      twoUp(
        field(tr('Amount'), selectInput(colOpts(c.table), c.amountColumn || '', set('amountColumn'))),
        field(tr('Status'), selectInput(colOpts(c.table), c.statusColumn || '', set('statusColumn'))),
      ),
      field(tr('Note on the invoice'), selectInput(colOpts(c.table), c.noteColumn || '', set('noteColumn'))),
      twoUp(
        field(tr('Their reference / PO'), selectInput(colOpts(c.table), c.referenceColumn || '', set('referenceColumn'))),
        field(tr('Reference label'), textInput(c.referenceLabel || '', (v) => { c.referenceLabel = v; refreshPreview(); }, { placeholder: tr('Your reference') })),
      ),
      hint(tr('Accounts payable match on their own reference, not on your number. An invoice without it can sit unpaid with nobody doing anything wrong.')),
    );
  }

  // Line items are optional on purpose: without them the block bills the Amount column as a single
  // line, which is all most invoice tables can support today.
  const itemsHost = el('div');
  function buildItems() {
    const t = c.itemsTable;
    itemsHost.replaceChildren(
      field(tr('Line items table'), tablePicker(provider, t || '',
        async (v) => { c.itemsTable = v || null; if (v) { await ensureRows(provider, v); Object.assign(c, guessInvoiceItems(provider.columns(v) || [], c.table)); } buildItems(); refreshPreview(); },
        { blank: tr('— no line items, bill the amount —') })),
      t ? field(tr('Links back to the invoice by'), selectInput(colOpts(t), c.itemsLinkColumn || '', set('itemsLinkColumn'))) : null,
      t ? field(tr('Description'), selectInput(colOpts(t), c.itemDescColumn || '', set('itemDescColumn'))) : null,
      t ? twoUp(
        field(tr('Quantity'), selectInput(colOpts(t), c.itemQtyColumn || '', set('itemQtyColumn'))),
        field(tr('Unit price'), selectInput(colOpts(t), c.itemPriceColumn || '', set('itemPriceColumn'))),
      ) : null,
      t ? field(tr('Line total (optional)'), selectInput(colOpts(t), c.itemTotalColumn || '', set('itemTotalColumn'))) : null,
      t ? hint(tr('Leave the line total blank and it is quantity x unit price. Point it at a column to use a stored total instead, which matters when a formula rounds or applies a discount.')) : null,
      !t ? field(tr('Single-line description'), textInput(c.singleLineLabel || '', (v) => { c.singleLineLabel = v; refreshPreview(); }, { placeholder: tr('Services rendered') })) : null,
    );
  }

  const clientHost = el('div');
  function buildClient() {
    const t = c.clientTable;
    clientHost.replaceChildren(
      field(tr('Client address book'), tablePicker(provider, t || '',
        async (v) => { c.clientTable = v || null; if (v) await ensureRows(provider, v); buildClient(); refreshPreview(); },
        { blank: tr('— just use the name on the invoice —') })),
      t ? field(tr('Name column'), selectInput(colOpts(t, false), c.clientNameColumn || '', set('clientNameColumn'))) : null,
      // columnPicker reports the whole selection, in table order. This handler once expected
      // (id, on) and so never changed anything: an address line could not be added or removed.
      t ? field(tr('Address lines'), columnPicker(provider.columns(t) || [], c.clientAddressColumns || [], (ids) => {
        c.clientAddressColumns = ids;
        refreshPreview();
      })) : null,
      t ? hint(tr('Matched by name, or followed directly when the invoice column is a Grist reference.')) : null,
    );
  }

  const body = [
    field(tr('Block title'), textInput(c.title || '', (v) => { c.title = v; refreshPreview(); }, { placeholder: tr('Invoice') })),
    field(tr('Word on the document'), textInput(c.documentTitle || '', (v) => { c.documentTitle = v; refreshPreview(); }, { placeholder: tr('Invoice') })),

    field(tr('Style'), segmented(STYLES.map((v) => ({ value: v, label: STYLE_LABELS[v] })), c.style || 'classic',
      (v) => { c.style = v; refreshPreview(); })),
    hint(tr('Four mastheads over the same document. Banded suits a strong logo, Letterhead reads like printed stationery, Minimal drops the colour entirely.')),

    subhead(tr('Where the invoices are')),
    field(tr('Invoice table'), tablePicker(provider, c.table, async (v) => {
      c.table = v; await ensureRows(provider, v);
      Object.assign(c, guessInvoiceConfig(provider.columns(v) || [], provider.tables()));
      buildMap(); buildClient(); refreshPreview();
    })),
    mapHost,

    subhead(tr('Who it is for')),
    clientHost,

    subhead(tr('What is on it')),
    itemsHost,

    subhead(tr('Your details')),
    hint(tr('The same on every invoice, so they live with the design rather than in a table.')),
    hint(tr('Leave the name or logo blank and the invoice uses the ones from your site header, so it is branded without being configured twice.')),
    field(tr('Business name'), textInput(c.from.name || '', setFrom('name'), { placeholder: tr('From your site header') })),
    field(tr('Address'), textInput(c.from.address || '', setFrom('address'), { textarea: true, rows: 3, placeholder: tr('1 Example Street\nCity, Postcode') })),
    twoUp(
      field(tr('Email'), textInput(c.from.email || '', setFrom('email'), { placeholder: 'billing@example.com' })),
      field(tr('Phone'), textInput(c.from.phone || '', setFrom('phone'), { placeholder: '+1 (212) 555-0100' })),
    ),
    twoUp(
      field(tr('Tax ID label'), textInput(c.taxIdLabel || '', (v) => { c.taxIdLabel = v; refreshPreview(); }, { placeholder: tr('VAT no.') })),
      field(tr('Tax ID'), textInput(c.from.taxId || '', setFrom('taxId'), { placeholder: '' })),
    ),
    invoiceLogoField(c, refreshPreview),

    subhead(tr('Money')),
    twoUp(
      field(tr('Currency symbol'), textInput(c.currency || '', (v) => { c.currency = v; refreshPreview(); }, { placeholder: currencySign() })),
      field(tr('Accent colour'), colorInput(c.accent || '', (v) => { c.accent = v || null; refreshPreview(); })),
    ),
    twoUp(
      field(tr('Tax label'), textInput(c.taxLabel || '', (v) => { c.taxLabel = v; refreshPreview(); }, { placeholder: tr('VAT') })),
      field(tr('Tax rate %'), textInput(String(c.taxRate ?? 0), (v) => { c.taxRate = v; refreshPreview(); }, { placeholder: '0' })),
    ),
    field(tr('Closing line'), textInput(c.footerText != null ? c.footerText : '', (v) => { c.footerText = v; refreshPreview(); },
      { placeholder: tr('From your site footer') })),
    hint(tr('Printed in a band at the foot of the document. Left blank it uses your site footer text; type a single space to leave it off entirely.')),
    field(tr('Payment terms'), textInput(c.terms || '', (v) => { c.terms = v; refreshPreview(); }, { textarea: true, rows: 2, placeholder: tr('Payment due within 30 days.') })),

    subhead(tr('Supporting text')),
    hint(tr('Every one of these is optional and prints only when filled in. Basic formatting is allowed, so an account number can be bold or a payment link can be a link.')),
    twoUp(
      field(tr('Payment details label'), textInput(c.paymentDetailsLabel || '', (v) => { c.paymentDetailsLabel = v; refreshPreview(); }, { placeholder: tr('Payment details') })),
      field(tr('Total label'), textInput(c.totalLabel || '', (v) => { c.totalLabel = v; refreshPreview(); }, { placeholder: tr('Amount due') })),
    ),
    field(tr('Payment details'), textInput(c.paymentDetails || '', (v) => { c.paymentDetails = v; refreshPreview(); },
      { textarea: true, rows: 3, placeholder: tr('Bank: Example Bank\nAccount: 12345678  Sort code: 00-00-00') })),
    field(tr('Prepared by'), textInput(c.preparedBy || '', (v) => { c.preparedBy = v; refreshPreview(); },
      { textarea: true, rows: 2, placeholder: tr('A. Name, Accounts') })),
    field(tr('Closing message'), textInput(c.thanksText || '', (v) => { c.thanksText = v; refreshPreview(); },
      { textarea: true, rows: 2, placeholder: tr('Thank you for your business.') })),

    widthField(wb, ctx, 12),
    subhead(tr('Live preview')), previewHost,
  ];

  buildMap(); buildClient(); buildItems();
  const footer = [ghostBtn(tr('Cancel'), () => closeDrawer()), primaryBtn(tr('Apply'), 'check', () => { ctx.onApply(wb); closeDrawer(); })];
  openEditor(block.__isNew ? tr('Add invoice') : tr('Edit invoice'), body, footer, wb, ctx, refreshPreview);
  refreshPreview();
}

// The sender's logo, on the same upload path as the header logo and hero slides.
function invoiceLogoField(c, refresh) {
  const preview = el('div', { class: 'ap-logofield__preview' },
    c.from.logoData ? [el('img', { src: c.from.logoData, alt: '' })] : [el('span', { class: 'ap-muted', text: tr('No logo') })]);
  const pick = el('input', { type: 'file', accept: 'image/*', style: { display: 'none' } });
  const row = el('div', { class: 'ap-row' }, [
    el('button', { class: 'ap-btn ap-btn--soft ap-btn--sm', type: 'button', text: tr('Upload logo'), onClick: () => pick.click() }),
    el('button', { class: 'ap-btn ap-btn--ghost ap-btn--sm', type: 'button', text: tr('Remove'),
      onClick: () => { c.from.logoData = null; preview.replaceChildren(el('span', { class: 'ap-muted', text: tr('No logo') })); refresh(); } }),
    pick,
  ]);
  pick.addEventListener('change', async () => {
    const f = pick.files && pick.files[0]; if (!f) return;
    const picture = await pictureOf(f, 260);
    pick.value = '';   // the same file can be chosen again
    if (!picture) return;
    c.from.logoData = picture;
    preview.replaceChildren(el('img', { src: picture, alt: '' }));
    refresh();
  });
  return field(tr('Logo'), el('div', { class: 'ap-logofield' }, [preview, row]));
}
