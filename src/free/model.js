// Label or form: a page measured in millimetres, every element at an exact place, one page per row.
//
// Asked for on the Grist community forum (December 2026) by someone who prints product manuals and
// labels: on a page the grid decides where a block goes, and on a 58 x 40 mm label that is not
// enough. This file is the arithmetic: page sizes, sheets of labels, moving, snapping and turning,
// and what a text says for one row. It touches no DOM. Drawing is free/draw.js, the designer is
// builder/free-designer.js.
//
//   config = {
//     table, w, h,                          the page, in millimetres
//     items: [{ id, kind, x, y, w, h, rot, when, ... }],
//     sheet: null | { w, h, cols, rows, gapX, gapY, shiftX, shiftY, outline },
//     copiesColumn, sortColumn, sortDesc, back: null | { src, print },
//   }

import { interpolate, toggleWord } from '../util.js';

export const PX_PER_MM = 96 / 25.4;
export const PT_PER_MM = 72 / 25.4;
export const PAGE_MIN = 8, PAGE_MAX = 1200;
export const ITEM_MIN = 0.5;
/** One careless click should not send ten thousand labels to a printer. */
export const PRINT_MAX = 1000;
/** Thinnest bar and smallest QR dot, in mm, that scanners and phones still read without trouble. */
export const BAR_MIN = 0.25, DOT_MIN = 0.33;

export const KINDS = ['text', 'image', 'qr', 'barcode', 'line', 'rect', 'ellipse', 'check', 'table'];

const round = (n, to = 100) => Math.round(n * to) / to;
/** A length as it is kept: hundredths of a millimetre. */
export const mm = (n) => round(n);

/** A number out of a saved design or a typed field, else `dflt`. */
export function num(v, dflt, lo = -Infinity, hi = Infinity) {
  if (v === '' || v == null || typeof v === 'boolean') return dflt;
  const n = typeof v === 'string' ? Number(v.trim().replace(',', '.')) : Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
}

// ---- sizes ---------------------------------------------------------------------------------------

/** Page sizes to start from: [width, height] in mm, and the paper's name where it has one. */
export const SIZES = [
  { id: 'a4', name: 'A4', w: 210, h: 297 },
  { id: 'letter', name: 'Letter', w: 215.9, h: 279.4 },
  { id: 'a5', name: 'A5', w: 148, h: 210 },
  { id: 'a6', name: 'A6', w: 105, h: 148 },
  { id: 'parcel', name: '', w: 100, h: 150 },
  { id: 'card', name: '', w: 85, h: 55 },
  { id: 'address', name: '', w: 89, h: 36 },
  { id: 'l58x40', name: '', w: 58, h: 40 },
  { id: 'l57x32', name: '', w: 57, h: 32 },
];

/** Sheets of labels as they are sold, by what is on them. Margins follow from the numbers. */
export const SHEETS = [
  { id: 'a4-3x8', paper: 'A4', lw: 70, lh: 37, cols: 3, rows: 8, gapX: 0, gapY: 0 },
  { id: 'a4-3x7', paper: 'A4', lw: 63.5, lh: 38.1, cols: 3, rows: 7, gapX: 2.5, gapY: 0 },
  { id: 'a4-2x7', paper: 'A4', lw: 99.1, lh: 38.1, cols: 2, rows: 7, gapX: 2.5, gapY: 0 },
  { id: 'a4-2x4', paper: 'A4', lw: 99.1, lh: 67.7, cols: 2, rows: 4, gapX: 2.5, gapY: 0 },
  { id: 'a4-5x13', paper: 'A4', lw: 38.1, lh: 21.2, cols: 5, rows: 13, gapX: 2.5, gapY: 0 },
  { id: 'us-3x10', paper: 'Letter', lw: 66.68, lh: 25.4, cols: 3, rows: 10, gapX: 3.17, gapY: 0 },
  { id: 'us-2x5', paper: 'Letter', lw: 101.6, lh: 50.8, cols: 2, rows: 5, gapX: 4.76, gapY: 0 },
];
export const PAPER = { A4: { w: 210, h: 297 }, Letter: { w: 215.9, h: 279.4 } };

/** The paper of a sheet by its size, 'A4', 'Letter' or ''. */
export const paperName = (s) => Object.keys(PAPER).find((k) => s && Math.abs(PAPER[k].w - s.w) < 0.6 && Math.abs(PAPER[k].h - s.h) < 0.6) || '';

export function normalizeSheet(s) {
  if (!s || typeof s !== 'object') return null;
  return {
    w: num(s.w, 210, PAGE_MIN, PAGE_MAX), h: num(s.h, 297, PAGE_MIN, PAGE_MAX),
    cols: Math.round(num(s.cols, 1, 1, 40)), rows: Math.round(num(s.rows, 1, 1, 80)),
    gapX: num(s.gapX, 0, 0, 200), gapY: num(s.gapY, 0, 0, 200),
    shiftX: num(s.shiftX, 0, -50, 50), shiftY: num(s.shiftY, 0, -50, 50),
    outline: !!s.outline,
  };
}

/** Where the labels of a sheet lie: the block of them centred on the paper, then moved by the printer's shift. */
export function sheetPlan(w, h, sheet) {
  const s = normalizeSheet(sheet);
  if (!s) return null;
  const wide = s.cols * w + (s.cols - 1) * s.gapX, high = s.rows * h + (s.rows - 1) * s.gapY;
  const left = (s.w - wide) / 2 + s.shiftX, top = (s.h - high) / 2 + s.shiftY;
  const spots = [];
  for (let r = 0; r < s.rows; r++) for (let c = 0; c < s.cols; c++) spots.push({ x: mm(left + c * (w + s.gapX)), y: mm(top + r * (h + s.gapY)) });
  return { ...s, spots, per: spots.length, fits: wide <= s.w + 0.2 && high <= s.h + 0.2 };
}

// ---- elements ------------------------------------------------------------------------------------

const ALIGN = ['left', 'center', 'right', 'justify'], VALIGN = ['top', 'middle', 'bottom'];
const oneOf = (v, list, dflt = list[0]) => (list.includes(v) ? v : dflt);
const LINES = ['solid', 'dashed', 'dotted'];
const HEX = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
/** A colour out of a saved design: a hex code, or `dflt`. */
const hex = (v, dflt) => (HEX.test(String(v ?? '').trim()) ? String(v).trim() : dflt);
const INK = '#000000';

const LOOK = {
  text: (i) => ({
    text: String(i.text ?? ''), size: num(i.size, 11, 2, 400), font: String(i.font || ''),
    bold: !!i.bold, italic: !!i.italic, underline: !!i.underline, strike: !!i.strike,
    align: oneOf(i.align, ALIGN), valign: oneOf(i.valign, VALIGN), line: num(i.line, 1.2, 0.6, 4), spacing: num(i.spacing, 0, -5, 40),
    color: hex(i.color, INK), bg: hex(i.bg, null), stroke: num(i.stroke, 0, 0, 20), strokeColor: hex(i.strokeColor, INK),
    dash: oneOf(i.dash, LINES), radius: num(i.radius, 0, 0, 200), pad: num(i.pad, 0, 0, 50),
    shrink: i.shrink !== false, least: num(i.least, null, 2, 400), tight: i.tight !== false, stars: !!i.stars,
  }),
  image: (i) => ({ from: oneOf(i.from, ['file', 'column', 'url']), src: String(i.src || ''), column: i.column || null,
    fit: oneOf(i.fit, ['contain', 'cover', 'fill']), align: oneOf(i.align, ALIGN.slice(0, 3), 'center'), valign: oneOf(i.valign, VALIGN, 'middle'), radius: num(i.radius, 0, 0, 200) }),
  qr: (i) => ({ value: String(i.value ?? ''), code: oneOf(i.code, ['qr', 'dm']), level: oneOf(i.level, ['L', 'M', 'Q', 'H'], 'M'), color: hex(i.color, INK), bg: hex(i.bg, null), margin: i.margin !== false }),
  barcode: (i) => ({ value: String(i.value ?? ''), type: oneOf(i.type, ['code128', 'ean13', 'ean8', 'upca']), digits: i.digits !== false, size: num(i.size, 8, 3, 60), color: hex(i.color, INK), bg: hex(i.bg, null) }),
  line: (i) => ({ stroke: num(i.stroke, 0.3, 0.05, 20), strokeColor: hex(i.strokeColor, INK), dash: oneOf(i.dash, LINES) }),
  rect: (i) => ({ bg: hex(i.bg, null), stroke: num(i.stroke, 0.3, 0, 20), strokeColor: hex(i.strokeColor, INK), dash: oneOf(i.dash, LINES), radius: num(i.radius, 0, 0, 200) }),
  ellipse: (i) => ({ bg: hex(i.bg, null), stroke: num(i.stroke, 0.3, 0, 20), strokeColor: hex(i.strokeColor, INK), dash: oneOf(i.dash, LINES) }),
  check: (i) => ({ on: normalizeWhen(i.on), mark: oneOf(i.mark, ['tick', 'cross', 'fill']), stroke: num(i.stroke, 0.3, 0, 20), strokeColor: hex(i.strokeColor, INK), color: hex(i.color, INK) }),
  table: (i) => ({ table: i.table || null, columns: (Array.isArray(i.columns) ? i.columns : []).map(String), head: i.head !== false, size: num(i.size, 9, 2, 60), font: String(i.font || ''),
    pad: num(i.pad, 0.8, 0, 20), lines: oneOf(i.lines, ['rows', 'all', 'none']), strokeColor: hex(i.strokeColor, '#9aa0ad'), color: hex(i.color, INK), headBg: hex(i.headBg, null), shrink: i.shrink !== false, least: num(i.least, null, 2, 60) }),
};

/** An angle between -180 and 180. */
export const turn = (deg) => { const d = ((num(deg, 0) % 360) + 360) % 360; return round(d > 180 ? d - 360 : d, 10); };

export function normalizeItem(i) {
  const kind = oneOf(i?.kind, KINDS);
  return {
    id: String(i?.id || ''), kind,
    x: mm(num(i?.x, 0, -PAGE_MAX, PAGE_MAX)), y: mm(num(i?.y, 0, -PAGE_MAX, PAGE_MAX)),
    w: mm(num(i?.w, 20, ITEM_MIN, PAGE_MAX)), h: mm(num(i?.h, 6, ITEM_MIN, PAGE_MAX)),
    rot: turn(i?.rot), when: normalizeWhen(i?.when), ...LOOK[kind](i || {}),
  };
}

/** A saved layout with every value in range and every default filled in. */
export function normalizeFree(config) {
  const c = config || {};
  const seen = new Set();
  const items = (Array.isArray(c.items) ? c.items : []).filter((i) => i && typeof i === 'object').map((i, n) => {
    const it = normalizeItem(i);
    if (!it.id || seen.has(it.id)) it.id = 'f' + n + '-' + seen.size;
    seen.add(it.id);
    return it;
  });
  return {
    title: c.title || '', table: c.table || null, w: mm(num(c.w, 100, PAGE_MIN, PAGE_MAX)), h: mm(num(c.h, 62, PAGE_MIN, PAGE_MAX)), items,
    sheet: normalizeSheet(c.sheet), copiesColumn: c.copiesColumn || null, sortColumn: c.sortColumn || null, sortDesc: !!c.sortDesc,
    back: c.back?.src ? { src: String(c.back.src), print: c.back.print !== false } : null,
  };
}

// What a new element measures. A page smaller than that gets an element that still fits on it.
const FIRST = { text: [60, 6], image: [30, 20], qr: [20, 20], barcode: [45, 15], line: [40, 2], rect: [40, 20], ellipse: [20, 20], check: [5, 5], table: [90, 30] };

export function newItem(kind, page, over = {}) {
  let [w, h] = FIRST[kind];
  const most = Math.min(1, (page.w * 0.8) / w, (page.h * 0.6) / h);
  if (kind === 'qr' || kind === 'check' || kind === 'image' || kind === 'ellipse' || kind === 'barcode') { w *= most; h *= most; }
  else { w = Math.min(w, page.w * 0.8); h = Math.min(h, page.h * 0.6); }
  return normalizeItem({ kind, w: round(over.w ?? w, 2), h: round(over.h ?? h, 2), ...over });
}

/** An element as it is saved: its place, and what differs from a new one. So the defaults in LOOK must stay as they are. */
export function slimItem(i) {
  const fresh = normalizeItem({ kind: i.kind }), out = { id: i.id, kind: i.kind, x: i.x, y: i.y, w: i.w, h: i.h };
  for (const [key, v] of Object.entries(i)) if (!(key in out) && JSON.stringify(v) !== JSON.stringify(fresh[key])) out[key] = v;
  return out;
}

/** Where a new element goes: under what is there, else the first gap it fits in, else a step beside the others. */
export function nextSpot(items, w, h, page) {
  const m = Math.min(5, round(Math.min(page.w, page.h) * 0.08, 2));
  const bottom = items.length ? Math.max(...items.map((i) => { const b = bounds(i); return b.y + b.h; })) + 1.5 : m;
  if (bottom + h <= page.h - m / 2) return { x: m, y: round(bottom, 2) };
  const taken = items.map(bounds), free = (x, y) => taken.every((b) => x >= b.x + b.w + 1 || x + w + 1 <= b.x || y >= b.y + b.h + 1 || y + h + 1 <= b.y);
  for (let y = m; y + h <= page.h - m / 2; y++) for (let x = m; x + w <= page.w - m / 2; x++) if (free(x, y)) return { x: round(x, 2), y: round(y, 2) };
  const k = (items.length % 6) + 1;
  return { x: Math.max(0, round(Math.min(m + k * 2, page.w - w), 2)), y: Math.max(0, round(Math.min(m + k * 2, page.h - h), 2)) };
}

/** A first layout from a table: its first text large, the next columns under it, so a new label is not a blank one. */
export function starterItems(columns, page) {
  const plain = (columns || []).filter((c) => !/^(Attachments|Bool|Ref|ManualSortPos)/i.test(c.type || ''));
  const lead = plain.find((c) => /^(Text|Any|Choice)$/i.test(c.type || '')) || plain[0];
  if (!lead) return [];
  const m = Math.min(5, round(Math.min(page.w, page.h) * 0.08, 2));
  const w = round(page.w - 2 * m, 2), big = Math.min(22, Math.max(9, Math.round(page.h * 0.24)));
  const items = [normalizeItem({ id: 'f1', kind: 'text', x: m, y: m, w, h: round((big / PT_PER_MM) * 1.3, 2), size: big, bold: true, text: '%' + lead.id })];
  const rest = plain.filter((c) => c !== lead).slice(0, 3);
  const size = Math.min(12, Math.max(6, Math.round(big * 0.6)));
  const y = round(items[0].y + items[0].h + 1.5, 2), h = round((size / PT_PER_MM) * 1.3 * rest.length, 2);
  if (rest.length && y + h <= page.h - m / 2) {
    items.push(normalizeItem({ id: 'f2', kind: 'text', x: m, y, w, h, size, text: rest.map((c) => `${c.label || c.id}: %${c.id}`).join('\n') }));
  }
  return items;
}

// ---- moving, turning, sizing ---------------------------------------------------------------------

const rad = (deg) => (deg * Math.PI) / 180;

/** The upright box around an element, which is larger than the element once it is turned. */
export function bounds(i) {
  const a = rad(i.rot || 0), c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  const w = i.w * c + i.h * s, h = i.w * s + i.h * c;
  return { x: i.x + (i.w - w) / 2, y: i.y + (i.h - h) / 2, w, h };
}

export function boundsOf(items) {
  const b = items.map(bounds);
  const x = Math.min(...b.map((o) => o.x)), y = Math.min(...b.map((o) => o.y));
  return { x, y, w: Math.max(...b.map((o) => o.x + o.w)) - x, h: Math.max(...b.map((o) => o.y + o.h)) - y };
}

/**
 * An element pulled by one of its handles ('n', 'se', ...) by dx, dy. The opposite side stays where
 * it is, on a turned element too. `keep` holds the proportions, for a corner.
 */
export function resizeBox(i, handle, dx, dy, keep = false) {
  const a = rad(i.rot || 0), cos = Math.cos(a), sin = Math.sin(a);
  const lx = dx * cos + dy * sin, ly = dy * cos - dx * sin;
  const sx = handle.includes('w') ? -1 : handle.includes('e') ? 1 : 0, sy = handle.includes('n') ? -1 : handle.includes('s') ? 1 : 0;
  let w = Math.max(ITEM_MIN, i.w + sx * lx), h = Math.max(ITEM_MIN, i.h + sy * ly);
  if (keep && sx && sy) {
    const k = Math.max(w / i.w, h / i.h);
    w = Math.max(ITEM_MIN, i.w * k); h = Math.max(ITEM_MIN, i.h * k);
  }
  const mx = (sx * (w - i.w)) / 2, my = (sy * (h - i.h)) / 2;
  const cx = i.x + i.w / 2 + mx * cos - my * sin, cy = i.y + i.h / 2 + mx * sin + my * cos;
  return { x: mm(cx - w / 2), y: mm(cy - h / 2), w: mm(w), h: mm(h) };
}

/** What a moving box can settle on: the page's edges and middle, and the others' edges and middles. */
function marks(others, page, axis) {
  const size = axis === 'x' ? page.w : page.h, len = axis === 'x' ? 'w' : 'h';
  return [0, size / 2, size, ...others.map(bounds).flatMap((b) => [b[axis], b[axis] + b[len] / 2, b[axis] + b[len]])];
}

/**
 * How far to nudge a box so that one of its edges or its middle meets a mark within `reach` mm:
 * { dx, dy, guides: [{ axis, at }] }. `edges` limits which of its lines count, for a pulled side.
 */
export function snap(box, others, page, reach, edges = { x: [0, 0.5, 1], y: [0, 0.5, 1] }) {
  const out = { dx: 0, dy: 0, guides: [] };
  for (const axis of ['x', 'y']) {
    const len = axis === 'x' ? 'w' : 'h';
    let best = null;
    for (const at of marks(others, page, axis)) for (const e of edges[axis] || []) {
      const d = at - (box[axis] + box[len] * e);
      if (Math.abs(d) <= reach && (!best || Math.abs(d) < Math.abs(best.d) - 1e-9)) best = { d, at };
    }
    if (best) { out[axis === 'x' ? 'dx' : 'dy'] = best.d; out.guides.push({ axis, at: best.at }); }
  }
  return out;
}

/** New places for the elements `ids`: lined up with each other, or with the page when it is one alone. */
export function alignItems(items, ids, how, page) {
  const mine = items.filter((i) => ids.has(i.id));
  if (!mine.length) return new Map();
  const frame = mine.length > 1 ? boundsOf(mine) : { x: 0, y: 0, w: page.w, h: page.h };
  return new Map(mine.map((i) => {
    const b = bounds(i);
    let dx = 0, dy = 0;
    if (how === 'left') dx = frame.x - b.x;
    if (how === 'center') dx = frame.x + frame.w / 2 - (b.x + b.w / 2);
    if (how === 'right') dx = frame.x + frame.w - (b.x + b.w);
    if (how === 'top') dy = frame.y - b.y;
    if (how === 'middle') dy = frame.y + frame.h / 2 - (b.y + b.h / 2);
    if (how === 'bottom') dy = frame.y + frame.h - (b.y + b.h);
    return [i.id, { x: mm(i.x + dx), y: mm(i.y + dy) }];
  }));
}

/** The same gap between each of three or more elements; the first and the last stay. */
export function spreadItems(items, ids, axis) {
  const len = axis === 'x' ? 'w' : 'h';
  const mine = items.filter((i) => ids.has(i.id)).map((i) => ({ i, b: bounds(i) })).sort((p, q) => p.b[axis] - q.b[axis]);
  const out = new Map();
  if (mine.length < 3) return out;
  const first = mine[0].b, last = mine.at(-1).b;
  const gap = (last[axis] + last[len] - first[axis] - mine.reduce((s, m) => s + m.b[len], 0)) / (mine.length - 1);
  let at = first[axis];
  for (const { i, b } of mine) {
    out.set(i.id, { x: i.x, y: i.y, [axis]: mm(i[axis] + at - b[axis]) });
    at += b[len] + gap;
  }
  return out;
}

/** The elements in their new drawing order: the later one lies on top. */
export function restack(items, ids, where) {
  const mine = items.filter((i) => ids.has(i.id)), rest = items.filter((i) => !ids.has(i.id));
  if (where === 'front') return [...rest, ...mine];
  if (where === 'back') return [...mine, ...rest];
  const out = [...items], step = where === 'up' ? 1 : -1;
  const order = out.map((i, n) => n).filter((n) => ids.has(out[n].id));
  if (step > 0) order.reverse();
  for (const n of order) {
    const to = n + step;
    if (to < 0 || to >= out.length || ids.has(out[to].id)) continue;
    [out[n], out[to]] = [out[to], out[n]];
  }
  return out;
}

// ---- what an element says for a row --------------------------------------------------------------

// "%Name", or "%Customer.Street": the Street of the customer this row points at (data/record.js).
const TOKEN = /%(\w+)(?:\.(\w+))?/g;
const OWN = ['today', 'number', 'total', 'copy', 'copies'];   // what every page knows by itself
const blank = (v) => v == null || String(v).trim() === '';

/** The names a layout uses, in its texts and codes, as a picture, a tick or a condition: "Name", "Customer.Street", "copy". */
export function namesIn(items) {
  const out = new Set();
  for (const i of Array.isArray(items) ? items : []) {
    for (const [, name, on] of `${i?.text ?? ''} ${i?.value ?? ''}`.matchAll(TOKEN)) out.add(on ? `${name}.${on}` : name);
    for (const c of [i?.column, i?.on?.column, i?.when?.column]) if (c) out.add(String(c));
  }
  return [...out];
}

/** The columns of its table a layout names. */
export const usedColumns = (items) => [...new Set(namesIn(items).map((n) => n.split('.')[0]).filter((n) => !OWN.includes(n) && !/^\d/.test(n)))];

/**
 * Words that look like a column but name none: a column renamed in Grist, or a typing slip. After one of
 * `refs`, the reference columns, ".Street" has to be a column of the other table; after any other it is text.
 */
export function strayTokens(template, vars, refs = []) {
  const out = new Set();
  for (const [, name, on] of String(template ?? '').matchAll(TOKEN)) {
    if (/^\d/.test(name)) continue;
    if (!(name in vars)) out.add(name);
    else if (on && !/^\d/.test(on) && refs.includes(name) && !(`${name}.${on}` in vars)) out.add(`${name}.${on}`);
  }
  return [...out];
}

/** The template without the lines whose columns are all empty for this row ("Phone: %Phone"). */
export function dropEmptyLines(template, vars) {
  let carry = '';
  const out = [];
  for (const line of String(template ?? '').split('\n')) {
    const names = [...line.matchAll(TOKEN)].map(([, name, on]) => (on && `${name}.${on}` in vars ? `${name}.${on}` : name)).filter((k) => k in vars);
    if (names.length && names.every((k) => blank(vars[k]))) { if ((line.match(/\*\*/g) || []).length % 2) carry += '**'; continue; }
    out.push(carry + line); carry = '';
  }
  return out.join('\n') + (carry && out.length ? carry : '');
}

// Cut at every pair of `**`: the odd pieces are bold. One without a partner stays two stars.
const atStars = (text) => { const cut = String(text ?? '').split('**'); if (cut.length % 2 === 0) cut.push(cut.splice(-2).join('**')); return cut; };
const MARK = '\uE000';   // stands for a value's `**` until the text is cut; a private character, so no value holds one

/**
 * A text for one row, as [{ text, bold }]. `**` switches bold on and off; the template is cut before
 * the values go in, so a value that holds two stars stays as it was typed. With `stars` those count as
 * well, for a list of ingredients with its allergens in bold. They never reach beyond their value.
 */
export function textParts(template, vars, { stars = false } = {}) {
  const say = stars ? Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, v == null || typeof v === 'number' ? v : atStars(v).join(MARK)])) : vars;
  return atStars(template).flatMap((text, n) => {
    const said = interpolate(text, say);
    return (stars ? said.split(MARK) : [said]).map((part, m) => ({ text: part, bold: n % 2 === 1 || m % 2 === 1 }));
  }).filter((p) => p.text !== '');
}

export function normalizeWhen(w) {
  if (!w?.column) return null;
  const op = oneOf(w.op, ['has', 'empty', 'is', 'not']);
  return { column: String(w.column), op, value: String(w.value ?? '') };
}

const hasValue = (raw) => (Array.isArray(raw) ? raw.length > (raw[0] === 'L' ? 1 : 0) : raw !== false && raw !== 0 && !blank(raw));

/** Does the row meet the condition? `raw` is the row as Grist holds it, `vars` its texts as they read. */
export function holds(when, raw, vars) {
  const w = normalizeWhen(when);
  if (!w) return true;
  const cell = raw?.[w.column];
  if (w.op === 'has') return hasValue(cell);
  if (w.op === 'empty') return !hasValue(cell);
  const want = w.value.trim().toLowerCase();
  let same;
  if (typeof cell === 'boolean') same = String(cell) === (toggleWord(want) ?? want);
  else if (Array.isArray(cell)) same = cell.slice(cell[0] === 'L' ? 1 : 0).some((x) => String(x).trim().toLowerCase() === want) || String(vars?.[w.column] ?? '').trim().toLowerCase() === want;
  else same = String(vars?.[w.column] ?? cell ?? '').trim().toLowerCase() === want || String(cell ?? '').trim().toLowerCase() === want;
  return w.op === 'is' ? same : !same;
}

// ---- which pages are printed ---------------------------------------------------------------------

/** The rows by what `valueOf` reads from each: numbers and dates by size, words by name. */
export function sortRows(rows, valueOf, desc) {
  if (!valueOf) return rows;
  const empty = (v) => v == null || v === '';
  const by = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  return [...rows].sort((p, q) => {
    const a = valueOf(p), b = valueOf(q);
    if (empty(a) || empty(b)) return empty(a) - empty(b);   // empty cells last, either way round
    const d = typeof a === 'number' && typeof b === 'number' ? a - b : by.compare(String(a), String(b));
    return desc ? -d : d;
  });
}

/** How often a row is printed: as its copies column says, else once. */
export const copiesOf = (row, copiesColumn) => (copiesColumn && row ? Math.max(0, Math.floor(Number(row[copiesColumn]) || 0)) : 1);

/**
 * One entry per label: each row once, or as often as its copies column says. `nth` says which copy each
 * is and of how many, as in "Parcel 1 of 3". `all` counts what the cap left out.
 */
export function labelsFor(rows, copiesColumn, cap = PRINT_MAX) {
  const labels = [], nth = [];
  let all = 0;
  for (const row of rows) {
    const n = copiesOf(row, copiesColumn);
    all += n;
    for (let k = 0; k < n && labels.length < cap; k++) { labels.push(row); nth.push([k + 1, n]); }
  }
  return { labels, nth, all };
}

/** What the page of row `at` says before it is printed: its first place in the whole run, and the first of its copies. */
export function placeInRun(rows, at, copiesColumn) {
  const times = rows.map((r) => copiesOf(r, copiesColumn)), sum = (list) => list.reduce((a, b) => a + b, 0);
  return { n: sum(times.slice(0, at)), total: Math.min(sum(times), PRINT_MAX) || 1, copy: 1, copies: times[at] || 1 };
}

/** The labels laid onto sheets, from the first free place on: [[{ label, n, x, y }], ...]. */
export function ontoSheets(labels, plan, start = 1) {
  const pages = [];
  const first = Math.min(plan.per, Math.max(1, Math.floor(num(start, 1)))) - 1;
  labels.forEach((label, n) => {
    const at = n + first, page = Math.floor(at / plan.per);
    (pages[page] ||= []).push({ label, n, ...plan.spots[at % plan.per] });
  });
  return pages;
}
