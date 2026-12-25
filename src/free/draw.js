// One page of a label or form, drawn for one row. Places are in millimetres and type in points, so
// the paper shows what the screen shows. The block, the printer and the designer all draw through
// here (free/model.js has the arithmetic).
//
// Outlines are SVG and not CSS borders: a browser rounds a border to whole pixels, so 0.1 mm and
// 0.3 mm would both print as 0.26 mm.

import { el, interpolate, docLocale, showCell } from '../util.js';
import { icon } from '../assets/icons.js';
import { squareCode } from '../qr/codes.js';
import { encodeLinear } from '../barcode/linear.js';
import { pictureOk } from '../security/sanitize.js';
import { markAttachmentImg } from '../render/media-mount.js';
import { displayRow, forCodes, linkedCells, linkPredicate, words } from '../data/record.js';
import { PX_PER_MM, BAR_MIN, DOT_MIN, namesIn, textParts, dropEmptyLines, strayTokens, holds } from './model.js';

import { tr, trn } from '../i18n.js';

const NS = 'http://www.w3.org/2000/svg';
function svg(tag, attrs = {}, kids = []) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, String(v));
  n.append(...kids.filter(Boolean));
  return n;
}
const short = (n) => +n.toFixed(3);
const oneDigit = (n) => n.toLocaleString(docLocale(), { maximumFractionDigits: 2 });

// ---- what the page knows about its row -----------------------------------------------------------

/**
 * The %Column values of one page: the page's own (`base`, from a slicer or a printout), over them
 * the row's, and a few words every page knows. `say` is for reading, `code` for QR codes and
 * barcodes, where a number is written bare and an empty value is nothing at all. `items` are the
 * layout's, for what they read through a reference. Without a table every page is a copy of the one.
 */
export function pageValues(row, columns, { base = {}, n = 0, total = 1, copy = n + 1, copies = total, provider = null, items = [] } = {}) {
  const today = new Date().toLocaleDateString(docLocale(), { dateStyle: 'medium' });
  const all = { today, number: String(n + 1), total: String(total), copy: String(copy), copies: String(copies), ...base,
    ...(row ? displayRow(row, columns, provider, new Set(namesIn(items))) : {}) };
  return { say: words(all), code: forCodes(all) };
}

/** Where a name leads: "Photo" to the page's own row, "Product.Photo" to the row its Product points at. */
function cellAt({ provider, columns, row, table }, name) {
  const col = columns.find((c) => c.id === name);
  const there = !col && String(name).includes('.') ? linkedCells(row, columns, provider, new Set([name]))[0] : null;
  if (!there) return { table, col, rows: row ? [row] : [], id: name };
  return { table: there.table, col: there.col, rows: there.rows, id: there.col.id };
}

/** Does the page's row meet a condition, on a column of its own or of a row it points at? */
function meets(when, page) {
  if (!String(when?.column).includes('.')) return holds(when, page.row, page.say);
  const { rows, id } = cellAt(page, when.column), cells = rows.map((r) => r[id]).filter((v) => v != null && v !== '' && v !== false && v !== 0);
  return holds(when, { [when.column]: rows.length > 1 ? ['L', ...cells] : rows[0]?.[id] }, page.say);
}

// ---- outlines ------------------------------------------------------------------------------------

const dashes = (i) => (i.dash === 'dashed' ? `${short(i.stroke * 4)} ${short(i.stroke * 2.5)}` : i.dash === 'dotted' ? `0 ${short(i.stroke * 2.2)}` : null);
const pen = (i) => ({ stroke: i.stroke ? i.strokeColor : 'none', 'stroke-width': i.stroke || null, 'stroke-dasharray': dashes(i), 'stroke-linecap': i.dash === 'dotted' ? 'round' : null });

function outline(i) {
  const s = i.stroke || 0, w = Math.max(0, i.w - s), h = Math.max(0, i.h - s);
  const at = i.kind === 'ellipse'
    ? svg('ellipse', { cx: i.w / 2, cy: i.h / 2, rx: w / 2, ry: h / 2, fill: i.bg || 'none', ...pen(i) })
    : svg('rect', { x: s / 2, y: s / 2, width: w, height: h, rx: Math.min(i.radius || 0, w / 2, h / 2) || null, fill: i.bg || 'none', ...pen(i) });
  return svg('svg', { class: 'ap-fi__shape', viewBox: `0 0 ${i.w} ${i.h}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' }, [at]);
}

// A line follows the longer side of its box, so pulling the box tall stands it up.
function lineOf(i) {
  const flat = i.w >= i.h, inset = i.dash === 'dotted' ? i.stroke / 2 : 0;
  const at = flat ? { x1: inset, y1: i.h / 2, x2: i.w - inset, y2: i.h / 2 } : { x1: i.w / 2, y1: inset, x2: i.w / 2, y2: i.h - inset };
  return svg('svg', { class: 'ap-fi__shape', viewBox: `0 0 ${i.w} ${i.h}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' }, [svg('line', { ...at, ...pen(i) })]);
}

// ---- the elements --------------------------------------------------------------------------------

const V = { top: 'flex-start', middle: 'center', bottom: 'flex-end' };
const note = (text) => el('div', { class: 'ap-fi__note' }, [el('span', { text })]);
function stray({ table, columns, row }, template, vars) {
  if (!table) return null;
  // Without a row to draw, in a table still empty, a column is known by its name alone.
  const known = row ? vars : { ...vars, ...Object.fromEntries(columns.map((c) => [c.id, ''])) };
  const names = strayTokens(template, known, row ? columns.filter((c) => c.refTable).map((c) => c.id) : []);
  return names.length ? tr('“%{name}” is not a column here.', { name: names[0] }) : null;
}

/** Where an element lies. The designer calls this again while one is pulled about. */
export function placeItem(node, i) {
  Object.assign(node.style, { left: i.x + 'mm', top: i.y + 'mm', width: i.w + 'mm', height: i.h + 'mm', transform: i.rot ? `rotate(${i.rot}deg)` : '' });
}

function drawText(i, page) {
  const { say } = page, parts = textParts(i.tight ? dropEmptyLines(i.text, say) : i.text, say, { stars: i.stars });
  const under = [i.underline && 'underline', i.strike && 'line-through'].filter(Boolean).join(' ');
  return {
    style: { fontSize: i.size + 'pt', lineHeight: String(i.line), letterSpacing: i.spacing ? i.spacing + 'pt' : null, fontFamily: i.font || null,
      fontWeight: i.bold ? '700' : '400', fontStyle: i.italic ? 'italic' : null, color: i.color, textAlign: i.align, justifyContent: V[i.valign], padding: i.pad ? i.pad + 'mm' : null },
    kids: [i.bg || i.stroke ? outline(i) : null,
      el('div', { class: 'ap-fi__words', style: { textDecoration: under || null } }, parts.map((p) => (p.bold ? el('b', { text: p.text }) : p.text)))],
    empty: !parts.length && !i.bg && !i.stroke, problem: stray(page, i.text, say),
  };
}

function drawImage(i, page) {
  const img = el('img', { class: 'ap-fi__img', alt: '', decoding: 'sync', draggable: false,
    style: { objectFit: i.fit, objectPosition: `${i.align} ${i.valign === 'middle' ? 'center' : i.valign}`, borderRadius: i.radius ? i.radius + 'mm' : null } });
  let src = i.from === 'column' ? '' : i.src;
  if (i.from === 'column') {
    const { table, col, rows, id } = cellAt(page, i.column);
    if (/^Attachments/.test(col?.type || '')) {
      const with_ = rows.find((r) => (Array.isArray(r[id]) ? r[id].some((x) => typeof x === 'number' || x?.url) : r[id]));
      if (!with_) return { kids: [], empty: true };
      const { provider } = page;
      markAttachmentImg(img, { provider: table === page.table ? provider : provider.baseProvider || provider, table, column: id, row: with_.id });
      return { kids: [img] };
    }
    src = String(page.say[i.column] ?? '').trim().split(/\s+/).pop();   // a Grist link cell reads "My picture https://..."
  }
  if (!src || !pictureOk(src)) return { kids: [], empty: true };
  img.src = src;
  return { kids: [img] };
}

function drawQr(i, page) {
  const { code } = page, text = interpolate(i.value, code).trim();
  if (!text) return { kids: [], empty: true };
  let q;
  try { q = squareCode(text, i.code, i.level); } catch (e) { return { kids: [note(e.message)], problem: e.message }; }
  const quiet = i.margin ? q.quiet : 0, total = q.size + quiet * 2, side = Math.min(i.w, i.h), dot = side / total;
  let path = '';
  q.modules.forEach((line, r) => {
    for (let c = 0; c < q.size; c++) {
      if (!line[c]) continue;
      const from = c;
      while (c + 1 < q.size && line[c + 1]) c++;
      path += `M${from + quiet},${r + quiet}h${c - from + 1}v1h-${c - from + 1}z`;
    }
  });
  return {
    kids: [svg('svg', { class: 'ap-fi__code', viewBox: `0 0 ${total} ${total}`, 'shape-rendering': 'crispEdges', role: 'img', 'aria-label': i.code === 'dm' ? tr('DataMatrix code for {text}', { text }) : tr('QR code for {text}', { text }) }, [
      i.bg ? svg('rect', { width: total, height: total, fill: i.bg }) : null, svg('path', { d: path, fill: i.color })])],
    problem: stray(page, i.value, code) || (dot < DOT_MIN - 0.005 ? tr('The dots of this code are {size} mm wide. Below {min} mm many phones cannot read it: make it larger, or the text shorter.', { size: oneDigit(dot), min: oneDigit(DOT_MIN) }) : null),
  };
}

const GROUPS = { ean13: [1, 7], ean8: [4], upca: [1, 6, 11] };   // where the printed digits have their gaps

function drawBarcode(i, page) {
  const { code } = page, text = interpolate(i.value, code).trim();
  if (!text) return { kids: [], empty: true };
  let b;
  try { b = encodeLinear(text, i.type); } catch (e) { return { kids: [note(e.message)], problem: e.message }; }
  const total = b.modules.length + b.quietZone * 2, bar = i.w / total;
  let path = '', run = 0;
  for (let n = 0; n <= b.modules.length; n++) {
    if (b.modules[n] === 1) { run++; continue; }
    if (run) { path += `M${b.quietZone + n - run},0h${run}v1h-${run}z`; run = 0; }
  }
  const cuts = [0, ...(GROUPS[i.type] || []), b.displayText.length];
  const digits = cuts.slice(1).map((to, n) => b.displayText.slice(cuts[n], to)).join(' ');
  return {
    style: { background: i.bg, color: i.color },
    kids: [svg('svg', { class: 'ap-fi__bars', viewBox: `0 0 ${total} 1`, preserveAspectRatio: 'none', 'shape-rendering': 'crispEdges', role: 'img', 'aria-label': b.displayText }, [svg('path', { d: path, fill: i.color })]),
      i.digits ? el('div', { class: 'ap-fi__digits', style: { fontSize: i.size + 'pt' }, text: digits }) : null],
    problem: stray(page, i.value, code) || (b.mended ? tr('The last digit of {number} does not fit the others, so {printed} is printed instead. Look for a typing mistake.', { number: b.mended, printed: b.displayText }) : null) || (bar < BAR_MIN - 0.005 ? tr('The thinnest bar is {size} mm wide. Below {min} mm many scanners cannot read it: make it wider, or the code shorter.', { size: oneDigit(bar), min: oneDigit(BAR_MIN) }) : null),
  };
}

function drawCheck(i, page) {
  const s = Math.min(i.w, i.h), t = i.stroke, on = !!i.on && meets(i.on, page);
  const mark = !on ? null : i.mark === 'fill' ? svg('rect', { x: s * 0.22, y: s * 0.22, width: s * 0.56, height: s * 0.56, fill: i.color })
    : svg('path', { d: i.mark === 'cross' ? `M${s * 0.24},${s * 0.24}L${s * 0.76},${s * 0.76}M${s * 0.76},${s * 0.24}L${s * 0.24},${s * 0.76}` : `M${s * 0.2},${s * 0.54}L${s * 0.42},${s * 0.75}L${s * 0.8},${s * 0.27}`,
      fill: 'none', stroke: i.color, 'stroke-width': short(s * 0.12), 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  return { kids: [svg('svg', { class: 'ap-fi__code', viewBox: `0 0 ${s} ${s}`, role: 'img', 'aria-label': on ? tr('Ticked') : tr('Not ticked') }, [
    t ? svg('rect', { x: t / 2, y: t / 2, width: s - t, height: s - t, fill: 'none', stroke: i.strokeColor, 'stroke-width': t }) : null, mark])] };
}

/** The rows of another table that belong to this page's row, or null when the two are not linked. */
export function linkedRows(provider, table, row, child) {
  const rows = provider.records(child) || [];
  if (!table || !row) return rows;
  const keep = linkPredicate(provider.baseProvider || provider, table, row, child);
  return keep ? rows.filter(keep) : null;
}

function drawTable(i, { provider, table, row }) {
  if (!i.table) return { kids: [], empty: true };
  const cols = provider.columns(i.table) || [], rows = linkedRows(provider, table, row, i.table);
  if (!cols.length || !rows) {
    const say = cols.length ? tr('“{table}” is not linked to this table by a reference column.', { table: i.table }) : tr('This document has no table “{table}”.', { table: i.table });
    return { kids: [note(say)], problem: say };
  }
  const shown = (i.columns.length ? i.columns.map((id) => cols.find((c) => c.id === id)).filter(Boolean) : cols.filter((c) => c.refTable !== table).slice(0, 4));
  const right = (c) => (/^(Int|Numeric)/.test(c.type || '') ? 'is-num' : null);
  // Without lines at the sides or a coloured header, the first and last column stand flush with the texts around the table.
  const flush = i.lines !== 'all' && !i.headBg, side = Math.max(i.pad, 1) + 'mm';
  const pad = (n) => ({ padding: `${i.pad}mm ${flush && n === shown.length - 1 ? 0 : side} ${i.pad}mm ${flush && !n ? 0 : side}` });
  const cell = (tag, c, text, n) => el(tag, { class: right(c), style: { ...pad(n), background: tag === 'th' ? i.headBg : null }, text });
  return {
    style: { fontSize: i.size + 'pt', fontFamily: i.font || null, color: i.color, '--ap-fi-line': i.strokeColor },
    kids: [el('table', { class: `ap-fi__table is-${i.lines}` }, [
      i.head ? el('thead', {}, [el('tr', {}, shown.map((c, n) => cell('th', c, c.label || c.id, n)))]) : null,
      el('tbody', {}, [...rows.map((r) => el('tr', {}, shown.map((c, n) => cell('td', c, showCell(r[c.id], c), n)))),
        el('tr', { class: 'ap-fi__more', hidden: true }, [el('td', { colSpan: shown.length || 1, style: pad(0) })])]),
    ])],
  };
}

const DRAW = { text: drawText, image: drawImage, qr: drawQr, barcode: drawBarcode, check: drawCheck, table: drawTable,
  line: (i) => ({ kids: [lineOf(i)] }), rect: (i) => ({ kids: [outline(i)] }), ellipse: (i) => ({ kids: [outline(i)] }) };

/**
 * One element. `design` keeps what this row leaves out: an empty picture or a hidden element is
 * drawn as a pale stand-in, so it can still be found and moved. Null when there is nothing to draw.
 */
export function drawItem(i, page) {
  const off = i.when && !meets(i.when, page);
  if (off && !page.design) return null;
  const d = DRAW[i.kind](i, page);
  if (d.empty && !page.design) return null;
  const node = el('div', { class: `ap-fi ap-fi--${i.kind}${off ? ' is-off' : ''}${d.empty ? ' is-empty' : ''}`, dataset: { id: i.id }, style: d.style || {} }, d.kids);
  if (d.empty) node.append(icon(i.kind === 'qr' ? 'qrcode' : i.kind === 'barcode' ? 'barcode' : i.kind === 'image' ? 'image' : i.kind === 'table' ? 'spreadsheet' : 'type'));
  placeItem(node, i);
  node._apItem = i;
  node._apProblem = (!off && d.problem) || null;
  return node;
}

/** The page for one row. `free` is a layout as normalizeFree returns it, `values` what pageValues returns. */
export function drawPage(free, { provider, columns = [], row = null, values, design = false }) {
  const page = { provider, columns, row, table: free.table, design, ...values };
  return el('div', { class: 'ap-free__page', style: { width: free.w + 'mm', height: free.h + 'mm' } }, [
    free.back && pictureOk(free.back.src) ? el('img', { class: 'ap-free__back' + (free.back.print ? '' : ' is-screenonly'), alt: '', decoding: 'sync', draggable: false, src: free.back.src }) : null,
    ...free.items.map((i) => drawItem(i, page)),
  ]);
}

// ---- fitting ---------------------------------------------------------------------------------------
// Needs the page laid out: in the document and shown. A page scaled down on screen measures the same
// as one on paper, because a transform does not change how text wraps.

const SMALLEST = 4;   // points; below that nobody reads it, and a printer blurs it
/** How small a table's type gets before it is cut: as its element says, else three fifths of its size and never under 5. */
export const tableLeast = (i) => i.least ?? Math.max(5, i.size * 0.6);
export const textLeast = (i) => i.least ?? SMALLEST;

function fitText(node) {
  const i = node._apItem, inner = node.querySelector('.ap-fi__words'), least = textLeast(i);
  if (!inner) return;
  const room = node.clientHeight - 2 * i.pad * PX_PER_MM;
  const set = (pt, cut) => { node.style.fontSize = pt + 'pt'; inner.style.overflowWrap = cut ? 'anywhere' : 'normal'; };
  const fits = () => inner.offsetHeight <= room + 0.5 && inner.scrollWidth <= inner.clientWidth + 0.5;
  const say = (cut) => { node.classList.toggle('is-cut', cut); node._apFit = cut ? tr('Some of the text does not fit in its box.') : null; };
  set(i.size, false);
  if (fits()) return say(false);
  // First smaller with whole words, then smaller with long words broken.
  if (i.shrink) for (const broken of [false, true]) {
    const low = Math.min(i.size, broken ? least : Math.max(least, i.size * 0.45));
    set(low, broken);
    if (!fits()) continue;
    let lo = low, hi = i.size;
    for (let k = 0; k < 7; k++) { const mid = (lo + hi) / 2; set(mid, broken); if (fits()) lo = mid; else hi = mid; }
    set(Math.max(low, Math.floor(lo * 10) / 10), broken);
    return say(false);
  }
  set(i.shrink ? Math.min(i.size, least) : i.size, true);
  say(!fits());
}

function fitTable(node) {
  const i = node._apItem, table = node.querySelector('table');
  if (!table) return;
  const more = table.querySelector('.ap-fi__more'), rows = [...table.tBodies[0].rows].filter((r) => r !== more);
  more.hidden = true;
  for (const r of rows) r.hidden = false;
  const down = () => table.offsetHeight <= node.clientHeight + 0.5, across = () => table.offsetWidth <= node.clientWidth + 0.5;
  const fits = () => down() && across();
  const set = (pt) => { node.style.fontSize = pt + 'pt'; };
  const low = i.shrink ? Math.min(i.size, tableLeast(i)) : i.size;
  // Words and prices stay whole. They are broken only when the table is still too wide in the smallest type.
  table.classList.remove('is-tight');
  set(low);
  table.classList.toggle('is-tight', !across());
  set(i.size);
  if (!fits() && i.shrink) {
    set(low);
    if (fits()) {
      let lo = low, hi = i.size;
      for (let k = 0; k < 6; k++) { const mid = (lo + hi) / 2; set(mid); if (fits()) lo = mid; else hi = mid; }
      set(Math.max(low, Math.floor(lo * 10) / 10));
    }
  }
  let left = 0;
  if (!down()) {
    // The paper says how many rows are missing: a list that just stops looks complete.
    more.hidden = false;
    more.firstElementChild.textContent = '…';
    while (left < rows.length && !down()) rows[rows.length - 1 - left++].hidden = true;
    more.firstElementChild.textContent = trn('and {count} more row', 'and {count} more rows', left);
  }
  const cut = !fits();
  node.classList.toggle('is-cut', cut);
  node._apFit = left ? trn('{count} row does not fit in the table.', '{count} rows do not fit in the table.', left) : cut ? tr('Some of the text does not fit in its box.') : null;
}

/** Makes texts and tables fit their boxes, for every page under `scope` that is laid out. */
export function fitPages(scope) {
  for (const node of scope.matches?.('.ap-fi') ? [scope] : scope.querySelectorAll('.ap-fi--text, .ap-fi--table')) {
    if (!node.clientWidth) continue;
    if (node._apItem?.kind === 'text') fitText(node); else if (node._apItem?.kind === 'table') fitTable(node);
  }
}

/** What is wrong on a drawn page, once it is fitted and its pictures are there: [{ id, say }]. */
export function problemsOn(page) {
  return [...page.querySelectorAll('.ap-fi:not(.is-off)')].map((node) => {
    const img = node.querySelector('img');
    const say = node._apProblem || node._apFit || (img?.getAttribute('src') && img.complete && !img.naturalWidth ? tr('The picture could not be loaded.') : null);
    return say ? { id: node.dataset.id, say } : null;
  }).filter(Boolean);
}
