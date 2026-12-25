// The designer of a label or form: the page with rulers, and elements placed on it to a tenth of a
// millimetre, over the rows of the table. It covers the editor that opened it; `onDone` gets the
// finished layout. The arithmetic is free/model.js, the drawing free/draw.js.
//
// A drag moves the drawn element and the button over it, and writes the numbers. Everything else
// changes `free` through change(), which keeps what was there for Undo.

import { el, clamp, docLocale } from '../util.js';
import { icon } from '../assets/icons.js';
import { selectInput, colorInput, textInput, segmented } from './ui.js';
import { pickImage, pictureOf } from './imageutil.js';
import { SYMBOLOGIES } from '../barcode/linear.js';
import { mountAttachmentImages } from '../render/media-mount.js';
import { freeRows, rowName } from '../render/free.js';
import { layOut, settle, problemsIn } from '../print/free-print.js';
import { drawPage, drawItem, placeItem, fitPages, pageValues, linkedRows, problemsOn } from '../free/draw.js';
import { PX_PER_MM, PAGE_MIN, PAGE_MAX, SIZES, SHEETS, PAPER, paperName, KINDS, normalizeFree, normalizeItem, normalizeSheet, namesIn, placeInRun, newItem, nextSpot, slimItem,
  bounds, boundsOf, resizeBox, snap, alignItems, spreadItems, restack, sheetPlan, num, mm } from '../free/model.js';

import { tr, trn } from '../i18n.js';

const STEPS = [0.1, 0.15, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8];
const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const FONTS = ['Arial, Helvetica, sans-serif', '"Arial Narrow", Arial, sans-serif', 'Verdana, sans-serif', '"Trebuchet MS", sans-serif', 'Georgia, serif', '"Times New Roman", serif', '"Courier New", monospace'];
let clipboard = [];   // kept while the widget is open, so an element can go from one label to another

const size = (n) => n.toLocaleString(docLocale(), { maximumFractionDigits: 2 });
const dims = (w, h) => `${size(w)} × ${size(h)} mm`;

export function openFreeDesigner({ config, provider, base = {}, onDone }) {
  let free = normalizeFree(config);
  const columns = free.table ? provider.columns(free.table) || [] : [], rows = freeRows(config, free, provider);
  const kinds = { text: ['type', tr('Text')], image: ['image', tr('Picture')], qr: ['qrcode', tr('QR code')], barcode: ['barcode', tr('Barcode')], line: ['divider', tr('Straight line')],
    rect: ['square2', tr('Box')], ellipse: ['circle2', tr('Ellipse')], check: ['checkCircle', tr('Tick box')], table: ['spreadsheet', tr('Table')] };
  let at = 0, zoom = 1, fitted = true, sel = new Set(), past = [], future = [], lastKey = '', lastTime = 0, serial = 0, report = null;
  let nodes = new Map(), fields = new Map(), folded = new Set([tr('Frame'), tr('Show only when')]);
  const hits = new Map();
  const k = () => PX_PER_MM * zoom;
  const item = (id) => free.items.find((i) => i.id === id), chosen = () => free.items.filter((i) => sel.has(i.id));
  // What each reference leads to: on a label for an order also the street of its customer.
  const links = columns.filter((c) => c.refTable).map((ref) => ({ ref, cols: provider.columns(ref.refTable) || [] })).filter((l) => l.cols.length);
  const called = (c, ref) => (ref ? `${ref.label || ref.id}: ` : '') + (c.label || c.id);
  const page = () => ({ w: free.w, h: free.h });

  // ---- what is on screen -------------------------------------------------------------------------
  const paper = el('div', { class: 'ap-fd__paper' }), hitBox = el('div'), guideBox = el('div', { 'aria-hidden': 'true' }), band = el('div', { class: 'ap-fd__band', hidden: true });
  const sizer = el('div', { class: 'ap-fd__sizer', hidden: true }, HANDLES.map((h) => el('span', { dataset: { handle: h } })));
  const over = el('div', { class: 'ap-fd__over' }, [hitBox, sizer, guideBox, band]);
  const area = el('div', { class: 'ap-fd__area' }, [el('div', { class: 'ap-fd__stage' }, [paper, over])]);
  const rulerX = el('div', { class: 'ap-fd__ruler is-x', 'aria-hidden': 'true' }), rulerY = el('div', { class: 'ap-fd__ruler is-y', 'aria-hidden': 'true' });
  const desk = el('div', { class: 'ap-fd__desk' }, [el('div', { class: 'ap-fd__corner', 'aria-hidden': 'true', text: 'mm' }), rulerX, rulerY, area]);
  const list = el('div', { class: 'ap-fd__list' }), props = el('div', { class: 'ap-fd__side is-props' }), status = el('div', { class: 'ap-fd__status', role: 'status' });

  const context = () => ({ provider, columns, row: rows[at] || null, table: free.table, design: true, ...values() });
  const values = () => pageValues(rows[at] || null, columns, { base, provider, items: free.items, ...placeInRun(rows, at, free.copiesColumn) });
  const problems = () => new Map(problemsOn(paper).map((p) => [p.id, p.say]));

  function paint() {
    const drawn = drawPage(free, { provider, columns, row: rows[at] || null, values: values(), design: true });
    paper.replaceChildren(drawn);
    nodes = new Map([...drawn.querySelectorAll('.ap-fi')].map((n) => [n.dataset.id, n]));
    fitPages(drawn); mountAttachmentImages(drawn).then(overlay);
    overlay(); fetchLinked();
  }
  // "%Customer.Country" reads the name of a country, so that table has to be there as well.
  const asked = new Set();
  function fetchLinked() {
    for (const name of namesIn(free.items)) {
      const [own, on] = name.split('.'), there = on && links.find((l) => l.ref.id === own);
      const far = there && there.cols.find((c) => c.id === on)?.refTable;
      if (far && !asked.has(far)) { asked.add(far); load(far); }
    }
  }
  function repaint(id, quiet) {
    const node = drawItem(item(id), context());
    nodes.get(id)?.replaceWith(node); nodes.set(id, node);
    fitPages(node);
    if (node.querySelector('[data-att-pending]')) mountAttachmentImages(node.parentElement);
    if (!quiet) overlay();
  }

  const lay = (node, i) => Object.assign(node.style, { left: i.x * k() + 'px', top: i.y * k() + 'px', width: i.w * k() + 'px', height: i.h * k() + 'px', transform: i.rot ? `rotate(${i.rot}deg)` : '' });
  const nameOf = (i) => {
    const said = i.kind === 'text' ? i.text.split('\n').find((l) => l.trim()) : i.kind === 'qr' || i.kind === 'barcode' ? i.value : i.kind === 'image' ? i.column : i.kind === 'check' ? i.on?.column : i.kind === 'table' ? i.table : '';
    const kind = i.code === 'dm' ? 'DataMatrix' : kinds[i.kind][1], text = String(said || '').replace(/\*\*/g, '').trim();
    return { kind, text: text.length > 42 ? text.slice(0, 41) + '…' : text };
  };

  function overlay() {
    const bad = problems();
    for (const [id, h] of hits) if (!item(id)) { h.remove(); hits.delete(id); }
    free.items.forEach((i, n) => {
      let h = hits.get(i.id);
      if (!h) { h = el('button', { type: 'button', class: 'ap-fd__hit', dataset: { id: i.id }, onFocus: () => { if (h.matches(':focus-visible') && !sel.has(i.id)) select([i.id]); } }); hits.set(i.id, h); }
      if (hitBox.children[n] !== h) hitBox.insertBefore(h, hitBox.children[n] || null);
      const name = nameOf(i);
      lay(h, i); h.classList.toggle('is-on', sel.has(i.id)); h.classList.toggle('is-bad', bad.has(i.id));
      h.setAttribute('aria-pressed', String(sel.has(i.id))); h.setAttribute('aria-label', [name.kind, name.text, bad.get(i.id)].filter(Boolean).join(', '));
    });
    const one = sel.size === 1 ? item([...sel][0]) : null;
    sizer.hidden = !one;
    if (one) { lay(sizer, one); sizer.classList.toggle('is-small', Math.min(one.w, one.h) * k() < 34); sizer.classList.toggle('is-line', one.kind === 'line'); }
    markRulers(); drawList(bad); say(bad);
  }

  function say(bad = problems()) {
    const one = sel.size === 1 ? item([...sel][0]) : null, wrong = one && bad.get(one.id);
    status.classList.toggle('is-bad', !!wrong || (!one && bad.size > 0));
    status.replaceChildren(...(wrong ? [icon('warning'), wrong]
      : one ? [`${nameOf(one).kind} · x ${size(one.x)}, y ${size(one.y)} · ${dims(one.w, one.h)}`]
        : sel.size ? [trn('{count} element selected', '{count} elements selected', sel.size)]
          : bad.size ? [icon('warning'), trn('{count} element on this page needs a look.', '{count} elements on this page need a look.', bad.size)]
            : [`${dims(free.w, free.h)} · ` + tr('Arrow keys move the selection by 0.5 mm, with Shift by 5 mm.')]));
  }

  // ---- history -----------------------------------------------------------------------------------
  // Typing in one field is one step back, not one per letter. Only the elements are copied, for a drag
  // moves them in place; a picture is one long text that every step shares.
  const still = () => ({ ...free, items: free.items.map((i) => ({ ...i })) });
  function change(key, fn) {
    const now = Date.now();
    if (!key || key !== lastKey || now - lastTime > 1500) { past.push(still()); if (past.length > 150) past.shift(); }
    future = []; lastKey = key; lastTime = now; report = null;
    fn(); bar();
  }
  function travel(from, to) {
    if (!from.length) return;
    to.push(still());
    free = from.pop();
    lastKey = ''; report = null; sel = new Set([...sel].filter(item));
    rescale(); drawProps(); bar();
  }
  const undo = () => travel(past, future), redo = () => travel(future, past);

  function set(ids, patch, key) {
    change(key && `${[...ids].join()}:${key}`, () => {
      free.items = free.items.map((i) => (ids.has(i.id) ? normalizeItem({ ...i, ...patch }) : i));
      for (const id of ids) repaint(id, true);
      overlay();
    });
  }

  function select(ids) {
    sel = new Set(ids); report = null;
    overlay(); drawProps();
  }

  // ---- adding, copying, removing -----------------------------------------------------------------
  const freshId = () => { let id; do { id = 'f' + Date.now().toString(36) + (serial++).toString(36); } while (item(id)); return id; };
  function add(kind, over_ = {}) {
    const i = newItem(kind, page(), over_);
    Object.assign(i, nextSpot(free.items, i.w, i.h, page()), { id: freshId() });
    change('', () => { free.items.push(i); });
    sel = new Set([i.id]); paint(); drawProps();
    hits.get(i.id)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }
  function addKind(kind) {
    if (kind === 'text') return add('text', { text: tr('Your text') });
    if (kind === 'qr') return add('qr', { value: 'https://' });
    if (kind === 'barcode') return add('barcode', { value: '12345678' });
    if (kind === 'table') { const first = children()[0]?.id || null; add('table', { table: first }); return load(first); }
    if (kind === 'image') {   // on the page first: whoever closes the file window can still choose a column or a web address
      add('image', { from: 'file' });
      const ids = new Set(sel);
      return pickFile((src) => set(ids, { src }, ''));
    }
    return add(kind);
  }
  function addColumn(c, ref = null) {
    const name = ref ? `${ref.id}.${c.id}` : c.id;
    if (/^Attachments/.test(c.type || '')) return add('image', { from: 'column', column: name });
    if (/^Bool/.test(c.type || '')) return add('check', { on: { column: name, op: 'has' } });
    return add('text', { text: '%' + name });
  }
  const pickFile = (then) => pickImage(async (file) => { const src = await pictureOf(file, 1600); if (src) then(src); });
  const children = () => (provider.tables?.() || []).filter((t) => t.id !== free.table && (provider.columns(t.id) || []).length && linkedRows(provider, free.table, rows[at] || null, t.id));
  const load = (table) => { if (table) Promise.resolve(provider.prime?.([table])).then(paint, () => {}); };
  const copy = () => { if (sel.size) clipboard = chosen().map((i) => ({ ...i })); };
  function paste(from = clipboard) {
    if (!from.length) return;
    const step = from.some((i) => free.items.some((o) => o.x === i.x && o.y === i.y)) ? 2 : 0;
    const made = from.map((i) => normalizeItem({ ...i, id: freshId(), x: i.x + step, y: i.y + step }));
    change('', () => { free.items.push(...made); });
    sel = new Set(made.map((i) => i.id)); paint(); drawProps();
  }
  const remove = () => { if (!sel.size) return; change('', () => { free.items = free.items.filter((i) => !sel.has(i.id)); }); sel = new Set(); paint(); drawProps(); };
  const moveTo = (places) => { if (!places.size) return; change('', () => { free.items = free.items.map((i) => (places.has(i.id) ? { ...i, ...places.get(i.id) } : i)); }); paint(); numbers(); };
  const nudge = (dx, dy) => { change('nudge', () => { for (const i of chosen()) { i.x = mm(i.x + dx); i.y = mm(i.y + dy); placeItem(nodes.get(i.id), i); } }); overlay(); numbers(); };
  const stack = (where) => { change('', () => { free.items = restack(free.items, sel, where); }); paint(); };

  // ---- the mouse, a finger or a pen ----------------------------------------------------------------
  const point = (e) => { const r = over.getBoundingClientRect(); return { x: (e.clientX - r.left) / k(), y: (e.clientY - r.top) / k() }; };
  const grid = () => (k() > 10 ? 10 : 2);   // tenths of a millimetre when zoomed in, halves otherwise
  const onGrid = (n) => Math.round(n * grid()) / grid();
  const guides = (g = []) => guideBox.replaceChildren(...g.map(({ axis, at: p }) => el('i', { class: 'ap-fd__guide is-' + axis, style: axis === 'x' ? { left: p * k() + 'px' } : { top: p * k() + 'px' } })));

  function follow(e, move, end) {
    let moved = false;
    try { area.setPointerCapture(e.pointerId); } catch { /* the pointer is gone already */ }
    const go = (ev) => { if (ev.pointerId !== e.pointerId || (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 3)) return; const first = !moved; moved = true; move(point(ev), ev, first); };
    const stop = (ev) => { if (ev.pointerId !== e.pointerId) return; area.removeEventListener('pointermove', go); area.removeEventListener('pointerup', stop); area.removeEventListener('pointercancel', stop); guides(); end(moved); };
    area.addEventListener('pointermove', go); area.addEventListener('pointerup', stop); area.addEventListener('pointercancel', stop);
  }

  function startMove(e) {
    const from = point(e), mine = chosen(), box = boundsOf(mine), rest = free.items.filter((i) => !sel.has(i.id)), was = new Map(mine.map((i) => [i.id, { x: i.x, y: i.y }]));
    follow(e, (p, ev, first) => {
      if (first) change('', () => {});
      let dx = p.x - from.x, dy = p.y - from.y;
      if (ev.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      if (!ev.altKey) {
        const s = snap({ ...box, x: box.x + dx, y: box.y + dy }, rest, page(), 6 / k());
        const hit = (axis) => s.guides.some((g) => g.axis === axis);
        dx = ev.shiftKey && !dx ? 0 : hit('x') ? dx + s.dx : onGrid(box.x + dx) - box.x;
        dy = ev.shiftKey && !dy ? 0 : hit('y') ? dy + s.dy : onGrid(box.y + dy) - box.y;
        guides(s.guides);
      } else guides();
      for (const i of chosen()) { const w = was.get(i.id); i.x = mm(w.x + dx); i.y = mm(w.y + dy); placeItem(nodes.get(i.id), i); lay(hits.get(i.id), i); if (sel.size === 1) lay(sizer, i); }
      markRulers(); numbers(); say(new Map());
    }, (moved) => { if (moved) overlay(); });
  }

  function startSize(e, handle) {
    const id = [...sel][0], from = { ...item(id) }, start = point(e), rest = free.items.filter((i) => i.id !== id);
    follow(e, (p, ev, first) => {
      if (first) change('', () => {});
      const keep = ev.shiftKey || from.kind === 'qr' || from.kind === 'check';
      let dx = p.x - start.x, dy = p.y - start.y;
      if (!ev.altKey && !from.rot) {
        const ex = from.x + (handle.includes('e') ? from.w : 0), ey = from.y + (handle.includes('s') ? from.h : 0);
        const s = keep ? { guides: [] } : snap(resizeBox(from, handle, dx, dy), rest, page(), 6 / k(), { x: handle.includes('w') ? [0] : handle.includes('e') ? [1] : [], y: handle.includes('n') ? [0] : handle.includes('s') ? [1] : [] });
        dx = s.guides.some((g) => g.axis === 'x') ? dx + s.dx : onGrid(ex + dx) - ex;
        dy = s.guides.some((g) => g.axis === 'y') ? dy + s.dy : onGrid(ey + dy) - ey;
        guides(s.guides);
      }
      const i = Object.assign(item(id), resizeBox(from, handle, dx, dy, keep));
      if (['image', 'qr', 'barcode'].includes(i.kind)) placeItem(nodes.get(id), i); else repaint(id, true);
      lay(hits.get(id), i); lay(sizer, i); markRulers(); numbers(); say(new Map());
    }, (moved) => { if (moved) repaint(id); });
  }

  function startBand(e) {
    const from = point(e), before = e.shiftKey ? new Set(sel) : new Set();
    if (!e.shiftKey && sel.size) select([]);
    follow(e, (p) => {
      const b = { x: Math.min(from.x, p.x), y: Math.min(from.y, p.y), w: Math.abs(p.x - from.x), h: Math.abs(p.y - from.y) };
      band.hidden = false; lay(band, b);
      sel = new Set([...before, ...free.items.filter((i) => { const o = bounds(i); return o.x < b.x + b.w && o.x + o.w > b.x && o.y < b.y + b.h && o.y + o.h > b.y; }).map((i) => i.id)]);
      overlay();
    }, () => { band.hidden = true; drawProps(); });
  }

  area.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    const handle = e.target.closest?.('[data-handle]')?.dataset.handle, id = e.target.closest?.('.ap-fd__hit')?.dataset.id;
    if (document.activeElement?.closest?.('.ap-fd__side')) document.activeElement.blur();   // an open field keeps what was typed
    if (handle) return startSize(e, handle);
    if (!id) return startBand(e);
    if (e.shiftKey || e.ctrlKey || e.metaKey) { const now = new Set(sel); if (now.has(id)) now.delete(id); else now.add(id); select(now); } else if (!sel.has(id)) select([id]);
    if (sel.has(id)) startMove(e);
  });
  area.addEventListener('dblclick', () => props.querySelector('textarea')?.focus());
  desk.addEventListener('wheel', (e) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoomBy(e.deltaY < 0 ? 1 : -1); } }, { passive: false });

  // ---- zoom and rulers ---------------------------------------------------------------------------
  function rescale() {
    const w = free.w * k(), h = free.h * k();
    paper.style.transform = `scale(${zoom})`;
    Object.assign(over.parentElement.style, { width: w + 'px', height: h + 'px' });
    // The page lies in the middle of the desk, and never closer than 28px to the rulers.
    desk.style.setProperty('--ap-fd-x', Math.max(28, Math.floor((desk.clientWidth - 22 - w) / 2)) + 'px');
    desk.style.setProperty('--ap-fd-y', Math.max(28, Math.floor((desk.clientHeight - 22 - h) / 2)) + 'px');
    ruler(rulerX, free.w); ruler(rulerY, free.h);
    paint(); bar();
  }
  function ruler(host, length) {
    const px = k(), x = host === rulerX;
    const tick = [1, 5, 10, 50].find((s) => s * px >= 5) || 50, word = [5, 10, 20, 50, 100, 200].find((s) => s * px >= 30) || 200;
    const lines = [], texts = [];
    for (let n = 0; n <= length + 0.001; n += tick) {
      const p = Math.round(n * px * 10) / 10, len = n % word === 0 ? 11 : n % 5 === 0 ? 7 : 4;
      lines.push(x ? `M${p},22v-${len}` : `M22,${p}h-${len}`);
      if (n % word === 0) texts.push(x ? `<text x="${p + 3}" y="10">${n}</text>` : `<text x="2" y="${p + 10}">${n}</text>`);
    }
    const long = Math.ceil(length * px) + 24;
    host.innerHTML = `<svg width="${x ? long : 22}" height="${x ? 22 : long}"><path d="${lines.join('')}"/>${texts.join('')}</svg><i></i>`;
  }
  // The selection's reach, marked on both rulers.
  function markRulers() {
    const mine = chosen(), b = mine.length ? boundsOf(mine) : null;
    for (const [host, from, len, p, l] of [[rulerX, 'left', 'width', 'x', 'w'], [rulerY, 'top', 'height', 'y', 'h']]) {
      const mark = host.querySelector('i');
      if (!mark) continue;
      mark.hidden = !b;
      if (b) { mark.style[from] = b[p] * k() + 'px'; mark.style[len] = Math.max(1, b[l] * k()) + 'px'; }
    }
  }
  const setZoom = (z) => { fitted = false; zoom = clamp(z, STEPS[0], STEPS.at(-1)); rescale(); };
  const zoomBy = (dir) => setZoom(dir > 0 ? STEPS.find((s) => s > zoom + 0.01) || STEPS.at(-1) : [...STEPS].reverse().find((s) => s < zoom - 0.01) || STEPS[0]);
  function fitZoom() {
    const w = desk.clientWidth - 22 - 56, h = desk.clientHeight - 22 - 56;
    if (w <= 0 || h <= 0) return;
    fitted = true; zoom = clamp(Math.floor(Math.min(w / (free.w * PX_PER_MM), h / (free.h * PX_PER_MM)) * 100) / 100, STEPS[0], 4);
    rescale();
  }

  // ---- the bar -----------------------------------------------------------------------------------
  const tool = (ic, title, on) => el('button', { type: 'button', class: 'ap-fd__tool', title, 'aria-label': title, onClick: on }, [icon(ic)]);
  const undoBtn = tool('undo', tr('Undo (Ctrl+Z)'), undo), redoBtn = tool('redo', tr('Redo (Ctrl+Y)'), redo);
  const zoomText = el('button', { type: 'button', class: 'ap-fd__zoom', title: tr('Fit the page into view'), onClick: () => fitZoom() });
  const rowBox = el('input', { class: 'ap-input ap-free__no', type: 'number', min: '1', max: String(rows.length || 1), 'aria-label': tr('Row') });
  const goRow = (n) => { at = clamp(n, 0, Math.max(0, rows.length - 1)); paint(); drawProps(); bar(); };
  rowBox.addEventListener('change', () => goRow(num(rowBox.value, at + 1) - 1));
  const back = tool('arrowLeft', tr('Previous row'), () => goRow(at - 1)), next = tool('arrowRight', tr('Next row'), () => goRow(at + 1));
  const cancel = el('button', { type: 'button', class: 'ap-btn ap-btn--sm', text: tr('Cancel') });
  function bar() {
    undoBtn.disabled = !past.length; redoBtn.disabled = !future.length;
    zoomText.textContent = Math.round(zoom * 100) + ' %';
    rowBox.value = String(at + 1); back.disabled = at <= 0; next.disabled = at >= rows.length - 1;
    cancel.textContent = tr('Cancel');
  }
  cancel.addEventListener('click', () => {
    if (past.length && cancel.textContent === tr('Cancel')) { cancel.textContent = tr('Discard the changes?'); setTimeout(() => { cancel.textContent = tr('Cancel'); }, 5000); return; }
    close();
  });
  const checkBtn = el('button', { type: 'button', class: 'ap-btn ap-btn--sm', title: tr('Looks at every row: texts that do not fit, codes too small to read') }, [icon('check'), el('span', { text: tr('Check all rows') })]);
  checkBtn.addEventListener('click', async () => {
    const text = checkBtn.lastElementChild;
    checkBtn.disabled = true; text.textContent = tr('Checking…');
    const run = layOut({ free: { ...free, sheet: null }, provider, columns, rows: rows.length ? rows : [null], base, copies: false });
    try { await settle(run.host); report = { bad: problemsIn(run.host), n: run.labels, all: run.all }; } finally { run.host.remove(); checkBtn.disabled = false; text.textContent = tr('Check all rows'); }
    sel = new Set(); overlay(); drawProps(); props.scrollTop = 0;
  });

  // ---- left: what can go on the page, and what is on it ---------------------------------------------
  const search = columns.length + links.reduce((n, l) => n + l.cols.length, 0) > 14 ? textInput('', () => drawColumns(), { placeholder: tr('Search columns') }) : null;
  const columnList = el('div', { class: 'ap-fd__cols' }), unfolded = new Set();
  const columnBtn = (c, ref) => el('button', { type: 'button', class: 'ap-fd__col' + (ref ? ' is-in' : ''), title: tr('Put “{name}” on the page', { name: called(c, ref) }), onClick: () => addColumn(c, ref) },
    [icon(/^Attachments/.test(c.type) ? 'image' : /^Bool/.test(c.type) ? 'checkCircle' : /^Date/.test(c.type) ? 'calendar' : 'plus'), el('span', { text: c.label || c.id })]);
  // A reference unfolds to the columns of the row it points at. A search looks in there as well.
  function drawColumns() {
    const want = (search?.value || '').trim().toLowerCase(), hit = (c) => !want || `${c.label} ${c.id}`.toLowerCase().includes(want);
    columnList.replaceChildren(...columns.flatMap((c) => {
      const cols = links.find((l) => l.ref === c)?.cols, found = want && cols ? cols.filter(hit) : [];
      if (!hit(c) && !found.length) return [];
      if (!cols) return [columnBtn(c)];
      const open = want ? found.length > 0 : unfolded.has(c.id), title = tr('What “{name}” points at', { name: c.label || c.id });
      const more = el('button', { type: 'button', class: 'ap-fd__more', title, 'aria-label': title, 'aria-expanded': String(open), disabled: !!want, onClick: () => {
        if (!unfolded.delete(c.id)) unfolded.add(c.id);
        drawColumns(); columnList.querySelector(`[data-ref="${c.id}"]`)?.focus();
      }, dataset: { ref: c.id } }, [icon('chevron')]);
      return [el('div', { class: 'ap-fd__ref' }, [columnBtn(c), more]), ...(open ? (want ? found : cols).map((x) => columnBtn(x, c)) : [])];
    }));
  }
  drawColumns();
  function drawList(bad = problems()) {
    const focus = document.activeElement?.dataset?.row;
    list.replaceChildren(...(free.items.length ? [...free.items].reverse().map((i) => {
      const n = nameOf(i), wrong = bad.get(i.id);
      return el('button', { type: 'button', class: 'ap-fd__li' + (sel.has(i.id) ? ' is-on' : ''), 'aria-pressed': String(sel.has(i.id)), dataset: { row: i.id }, onClick: (e) => select(e.shiftKey || e.ctrlKey || e.metaKey ? (sel.has(i.id) ? [...sel].filter((x) => x !== i.id) : [...sel, i.id]) : [i.id]) },
        [icon(kinds[i.kind][0]), el('span', {}, [el('span', { text: n.text || n.kind }), wrong ? el('small', { text: wrong }) : null])]);
    }) : [el('p', { class: 'ap-fd__hint', text: tr('Nothing yet. Choose something above and it lands on the page.') })]));
    if (focus) list.querySelector(`[data-row="${focus}"]`)?.focus();
  }

  // ---- right: the numbers and looks of the selection, or of the page --------------------------------
  const f = (label, control, wide) => el('label', { class: 'ap-fd__f' + (wide ? ' is-wide' : '') }, [el('span', { text: label }), control]);
  const group = (title, kids) => {
    const d = el('details', { class: 'ap-fd__sec', open: !folded.has(title) }, [el('summary', { text: title }), el('div', { class: 'ap-fd__grid' }, kids.filter(Boolean))]);
    d.addEventListener('toggle', () => { if (d.open) folded.delete(title); else folded.add(title); });
    return d;
  };
  const number = (label, value, on, { step = 0.5, min, max, key, late, blank } = {}) => {   // `blank`: what an empty field means
    const input = el('input', { class: 'ap-input', type: 'number', step: String(step), min: min == null ? null : String(min), max: max == null ? null : String(max), value: String(value ?? ''), placeholder: blank || null });
    input.addEventListener(late ? 'change' : 'input', () => { const v = num(input.value, null, min, max); if (v != null || (blank && !input.value)) on(v); });
    if (key) fields.set(key, input);
    return f(label, input);
  };
  const numbers = () => { const i = sel.size === 1 && item([...sel][0]); if (i) for (const [key, input] of fields) if (input !== document.activeElement) input.value = String(i[key]); };
  const tick = (label, on, then) => { const b = el('input', { type: 'checkbox', checked: !!on }); b.addEventListener('change', () => then(b.checked)); return el('label', { class: 'ap-fd__tick' }, [b, el('span', { text: label })]); };
  const glyph = (how) => el('span', { class: 'ap-fd__al is-' + how, 'aria-hidden': 'true' }, [el('i'), el('i'), el('i')]);
  const pressed = (options, value, then, title) => el('div', { class: 'ap-fd__seg', role: 'group', 'aria-label': title }, options.map(([v, face, hint]) => {
    const b = el('button', { type: 'button', title: hint, 'aria-label': hint, 'aria-pressed': String(value === v) }, [face]);
    b.addEventListener('click', () => { for (const o of b.parentElement.children) o.setAttribute('aria-pressed', String(o === b)); then(v); });
    return b;
  }));
  const columnOptions = (blank) => [{ value: '', label: blank }, ...columns.map((c) => ({ value: c.id, label: c.label || c.id })),
    ...links.map(({ ref, cols }) => ({ label: ref.label || ref.id, options: cols.map((c) => ({ value: `${ref.id}.${c.id}`, label: called(c, ref) })) }))];

  function drawProps() {
    fields = new Map();
    const mine = chosen();
    props.replaceChildren(...(report ? reportView() : !mine.length ? pageProps() : mine.length > 1 ? manyProps() : itemProps(mine[0].id)).filter(Boolean));
  }

  function reportView() {
    const { bad, n, all } = report, some = all > n ? el('p', { class: 'ap-fd__hint is-bad', text: tr('Only the first {n} of {all} rows were checked.', { n: size(n), all: size(all) }) }) : null, shut = el('button', { type: 'button', class: 'ap-btn ap-btn--sm', text: tr('Close'), onClick: () => { report = null; drawProps(); } });
    if (!bad.length) return [el('h3', { text: tr('Checked') }), el('p', { class: 'ap-fd__hint', text: trn('{count} page: every text fits, and every code is large enough.', '{count} pages: every text fits, and every code is large enough.', n) }), some, shut];
    return [el('h3', { text: trn('{count} thing to look at', '{count} things to look at', bad.length) }),
      el('ul', { class: 'ap-fd__report' }, bad.slice(0, 60).map((p) => el('li', {}, [el('button', { type: 'button', onClick: () => { const keep = report; at = Math.max(0, rows.indexOf(p.row)); paint(); bar(); select([p.id]); report = keep; drawProps(); } }, [
        el('b', { text: rowName(p.row, columns) }), el('span', { text: [nameOf(item(p.id) || free.items[0]).text, p.say].filter(Boolean).join(': ') })])]))),
      bad.length > 60 ? el('p', { class: 'ap-fd__hint', text: tr('and {n} more', { n: bad.length - 60 }) }) : null, some, shut];
  }

  const placeOf = (ids, i) => {
    const put = (key) => (v) => set(ids, { [key]: v }, key);
    return group(tr('Place and size (mm)'), [
      number('X', i.x, put('x'), { key: 'x' }), number('Y', i.y, put('y'), { key: 'y' }), number(tr('Width'), i.w, put('w'), { key: 'w', min: 0.5, max: PAGE_MAX }), number(tr('Height'), i.h, put('h'), { key: 'h', min: 0.5, max: PAGE_MAX }),
      number(tr('Turned (°)'), i.rot, put('rot'), { key: 'rot', step: 15, min: -360, max: 360 }),
      f(tr('Quarter turn'), el('button', { type: 'button', class: 'ap-btn ap-btn--sm', onClick: (e) => { e.preventDefault(); set(ids, { rot: item(i.id).rot + 90 }); numbers(); } }, [icon('refresh'), '90°'])),
      alignRow(), stackRow()]);
  };
  const alignRow = () => el('div', { class: 'ap-fd__tools is-wide', role: 'group', 'aria-label': tr('Align') }, [['left', tr('Align left')], ['center', tr('Center across')], ['right', tr('Align right')], ['top', tr('Align top')], ['middle', tr('Center down')], ['bottom', tr('Align bottom')]]
    .map(([how, title]) => el('button', { type: 'button', class: 'ap-fd__tool', title, 'aria-label': title, onClick: () => moveTo(alignItems(free.items, sel, how, page())) }, [glyph(how)])));
  const stackRow = () => el('div', { class: 'ap-fd__tools is-wide' }, [
    ['front', tr('To the front')], ['up', tr('One up')], ['down', tr('One down')], ['back', tr('To the back')]].map(([where, title]) => el('button', { type: 'button', class: 'ap-btn ap-btn--sm', text: title, onClick: () => stack(where) }))
    .concat([el('button', { type: 'button', class: 'ap-btn ap-btn--sm', text: tr('Duplicate'), title: 'Ctrl+D', onClick: () => paste(chosen()) }), el('button', { type: 'button', class: 'ap-btn ap-btn--sm ap-btn--danger', text: tr('Delete'), onClick: remove })]));

  function manyProps() {
    return [el('h3', { text: trn('{count} element selected', '{count} elements selected', sel.size) }), group(tr('Arrange'), [alignRow(),
      el('div', { class: 'ap-fd__tools is-wide' }, [['x', tr('Same gaps across')], ['y', tr('Same gaps down')]].map(([axis, title]) => el('button', { type: 'button', class: 'ap-btn ap-btn--sm', text: title, disabled: sel.size < 3, onClick: () => moveTo(spreadItems(free.items, sel, axis)) }))),
      stackRow()])];
  }

  /** A text with %Column in it, and the menu that puts one where the cursor is. */
  function template(ids, key, value, label) {
    const box = textInput(value, (v) => { set(ids, { [key]: v }, key); after(); }, { textarea: true });
    const tip = el('p', { class: 'ap-fd__hint is-wide', text: tr('It says 1 of 1 until a column gives the number of copies: click beside the elements, then “Copies of each” under “On the paper”.') });
    const after = () => { tip.hidden = !free.table || !!free.copiesColumn || !/%cop(y|ies)\b/.test(box.value); fetchLinked(); };
    const pick = selectInput([{ value: '', label: tr('Insert a column…') }, ...columns.map((c) => ({ value: c.id, label: c.label || c.id })),
      { label: tr('The page'), options: [{ value: 'today', label: tr('Today’s date') }, { value: 'number', label: tr('Number of this page') }, { value: 'total', label: tr('Number of all pages') },
        { value: 'copy', label: tr('Which copy it is: the 1 in “1 of 3”') }, { value: 'copies', label: tr('Copies of this row: the 3 in “1 of 3”') }] },
      ...links.map(({ ref, cols }) => ({ label: ref.label || ref.id, options: cols.map((c) => ({ value: `${ref.id}.${c.id}`, label: c.label || c.id })) }))], '', (v) => {
      if (!v) return;
      const token = '%' + v, a = box.selectionStart ?? box.value.length, b = box.selectionEnd ?? a;
      const glue = /\w/.test(box.value[b] || '') ? ' ' : '';   // "%NameKG" would name another column
      box.setRangeText(token + glue, a, b, 'end'); pick.value = '';
      set(ids, { [key]: box.value }, ''); after(); box.focus();
    });
    after();
    return [f(label, box, true), f(tr('From the table'), pick, true), tip];
  }

  function itemProps(id) {
    const i = item(id), ids = new Set([id]), put = (key) => (v) => set(ids, { [key]: v }, key), redo_ = (key) => (v) => { set(ids, { [key]: v }, ''); drawProps(); };
    const color = (label, key, none) => {
      const c = colorInput(i[key] || '#ffffff', (v) => { if (on) on.checked = true; set(ids, { [key]: v }, key); });
      const on = none ? el('input', { type: 'checkbox', checked: !!i[key], 'aria-label': label }) : null;
      on?.addEventListener('change', () => set(ids, { [key]: on.checked ? c.value : null }, ''));
      return f(label, el('span', { class: 'ap-fd__color' }, [on, c]));
    };
    const frame = (more = [], title = tr('Frame')) => group(title, [color(tr('Fill color'), 'bg', true), number(tr('Line (mm)'), i.stroke, put('stroke'), { step: 0.1, min: 0, max: 20 }), color(tr('Line color'), 'strokeColor'), dash(), ...more]);
    const dash = () => f(tr('Line style'), selectInput([{ value: 'solid', label: tr('Solid') }, { value: 'dashed', label: tr('Dashed') }, { value: 'dotted', label: tr('Dotted') }], i.dash, put('dash')));
    const font = () => f(tr('Font'), selectInput([{ value: '', label: tr('Same as the page') }, ...FONTS.map((s) => ({ value: s, label: s.split(',')[0].replace(/"/g, '') }))], i.font, put('font')), true);
    const least = () => number(tr('Smallest size (pt)'), i.least, put('least'), { step: 0.5, min: 2, max: 60, blank: tr('automatic') });
    const across = (just) => pressed([['left', glyph('left'), tr('Align left')], ['center', glyph('center'), tr('Center across')], ['right', glyph('right'), tr('Align right')], ...(just ? [['justify', glyph('justify'), tr('Justify')]] : [])], i.align, put('align'), tr('Across'));
    const down = () => pressed([['top', glyph('top'), tr('Align top')], ['middle', glyph('middle'), tr('Center down')], ['bottom', glyph('bottom'), tr('Align bottom')]], i.valign, put('valign'), tr('Down'));
    const own = {
      text: () => [group(tr('Text'), [...template(ids, 'text', i.text, tr('Text')),
        number(tr('Size (pt)'), i.size, put('size'), { step: 0.5, min: 2, max: 400 }), color(tr('Color'), 'color'), font(),
        el('div', { class: 'ap-fd__tools is-wide' }, [el('div', { class: 'ap-fd__seg', role: 'group', 'aria-label': tr('Style') }, [['bold', 'B', tr('Bold (or **part of the text**)'), { fontWeight: '800' }], ['italic', 'I', tr('Italic'), { fontStyle: 'italic' }], ['underline', 'U', tr('Underlined'), { textDecoration: 'underline' }], ['strike', 'S', tr('Struck through'), { textDecoration: 'line-through' }]].map(([key, t, title, style]) => {
          const b = el('button', { type: 'button', text: t, title, 'aria-label': title, 'aria-pressed': String(i[key]), style });
          b.addEventListener('click', () => { const on = !item(id)[key]; b.setAttribute('aria-pressed', String(on)); set(ids, { [key]: on }, ''); });
          return b;
        })), across(true), down()]),
        number(tr('Line height'), i.line, put('line'), { step: 0.05, min: 0.6, max: 4 }), number(tr('Letter gap (pt)'), i.spacing, put('spacing'), { step: 0.1, min: -5, max: 40 }),
        el('div', { class: 'is-wide' }, [tick(tr('Leave out lines whose columns are empty'), i.tight, (v) => set(ids, { tight: v }, '')), tick(tr('Bold where the table says **word**'), i.stars, (v) => set(ids, { stars: v }, '')),
          tick(tr('Smaller type when it does not fit'), i.shrink, redo_('shrink'))]),
        i.shrink ? least() : null]),
      frame([number(tr('Corners (mm)'), i.radius, put('radius'), { min: 0, max: 200 }), number(tr('Inner space (mm)'), i.pad, put('pad'), { step: 0.5, min: 0, max: 50 })])],
      image: () => [group(tr('Picture'), [
        el('div', { class: 'is-wide' }, [segmented([{ value: 'file', label: tr('Upload') }, { value: 'column', label: tr('Table column') }, { value: 'url', label: tr('Web address') }], i.from, redo_('from'))]),
        i.from === 'column' ? f(tr('Table column'), selectInput(columnOptions(tr('— choose —')), i.column || '', (v) => set(ids, { column: v || null }, '')), true)
          : i.from === 'url' ? f(tr('Web address'), textInput(i.src.startsWith('data:') ? '' : i.src, (v) => set(ids, { src: v }, 'src'), { placeholder: 'https://' }), true)
            : el('button', { type: 'button', class: 'ap-btn ap-btn--sm is-wide', text: tr('Choose a picture'), onClick: () => pickFile((src) => set(ids, { src }, '')) }),
        f(tr('Fit'), selectInput([{ value: 'contain', label: tr('Whole picture') }, { value: 'cover', label: tr('Fill the box, cut the rest') }, { value: 'fill', label: tr('Stretch') }], i.fit, put('fit')), true),
        el('div', { class: 'ap-fd__tools is-wide' }, [across(), down()]), number(tr('Corners (mm)'), i.radius, put('radius'), { min: 0, max: 200 })])],
      qr: () => [group(i.code === 'dm' ? 'DataMatrix' : tr('QR code'), [...template(ids, 'value', i.value, tr('Link or text')),
        el('div', { class: 'is-wide' }, [segmented([{ value: 'qr', label: tr('QR code') }, { value: 'dm', label: 'DataMatrix' }], i.code, redo_('code'))]),
        i.code === 'dm' ? el('p', { class: 'ap-fd__hint is-wide', text: tr('The small square code on parts and medicine packs. Scanners read it, a phone often needs a scanner app for it.') }) : f(tr('Error correction'), selectInput([{ value: 'L', label: tr('Low') }, { value: 'M', label: tr('Medium') }, { value: 'Q', label: tr('Quartile') }, { value: 'H', label: tr('High') }], i.level, put('level')), true),
        color(tr('Color'), 'color'), color(tr('Background'), 'bg', true), el('div', { class: 'is-wide' }, [tick(tr('White margin around it (scanners need one)'), i.margin, (v) => set(ids, { margin: v }, ''))])])],
      barcode: () => [group(tr('Barcode'), [...template(ids, 'value', i.value, tr('Number or code')),
        f(tr('Type'), selectInput(Object.values(SYMBOLOGIES).map((s) => ({ value: s.id, label: s.label })), i.type, redo_('type')), true), el('p', { class: 'ap-fd__hint is-wide', text: SYMBOLOGIES[i.type].hint }),
        color(tr('Color'), 'color'), color(tr('Background'), 'bg', true), el('div', { class: 'is-wide' }, [tick(tr('Show the number under the bars'), i.digits, redo_('digits'))]),
        i.digits ? number(tr('Size (pt)'), i.size, put('size'), { min: 3, max: 60 }) : null])],
      line: () => [group(kinds.line[1], [number(tr('Line (mm)'), i.stroke, put('stroke'), { step: 0.1, min: 0.05, max: 20 }), color(tr('Line color'), 'strokeColor'), dash()])],
      rect: () => [frame([number(tr('Corners (mm)'), i.radius, put('radius'), { min: 0, max: 200 })], kinds.rect[1])],
      ellipse: () => [frame([], kinds.ellipse[1])],
      check: () => [group(tr('Tick box'), [...condition(ids, 'on', i.on, tr('Ticked when'), tr('Never: an empty box to tick by hand')),
        f(tr('Mark'), selectInput([{ value: 'tick', label: tr('Tick') }, { value: 'cross', label: tr('Cross') }, { value: 'fill', label: tr('Filled') }], i.mark, put('mark')), true),
        color(tr('Color'), 'color'), color(tr('Line color'), 'strokeColor'), number(tr('Line (mm)'), i.stroke, put('stroke'), { step: 0.1, min: 0, max: 20 })])],
      table: () => tableProps(ids, i, { color, put, font, least, redo_ }),
    };
    return [el('h3', { text: nameOf(i).kind }), ...own[i.kind](), placeOf(ids, i), i.kind === 'check' ? null : group(tr('Show only when'), condition(ids, 'when', i.when, tr('Table column'), tr('Always')))];
  }

  function condition(ids, key, w, label, blank) {
    const now = () => item([...ids][0])[key], put = (patch) => set(ids, { [key]: { column: '', op: 'has', value: '', ...now(), ...patch } }, 'value' in patch ? key : '');
    return [f(label, selectInput(columnOptions(blank), w?.column || '', (v) => { if (v) put({ column: v }); else set(ids, { [key]: null }, ''); drawProps(); }), true),
      w ? f(tr('Condition'), selectInput([{ value: 'has', label: tr('has a value, or is ticked') }, { value: 'empty', label: tr('is empty, or not ticked') }, { value: 'is', label: tr('is') }, { value: 'not', label: tr('is not') }], w.op, (v) => { put({ op: v }); drawProps(); }), true) : null,
      w && (w.op === 'is' || w.op === 'not') ? f(tr('Value'), textInput(w.value, (v) => put({ value: v })), true) : null].filter(Boolean);
  }

  function tableProps(ids, i, { color, put, font, least, redo_ }) {
    const tables = children(), cols = (i.table && provider.columns(i.table)) || [];
    const shown = i.columns.length ? i.columns : cols.filter((c) => c.refTable !== free.table).slice(0, 4).map((c) => c.id);
    if (!tables.length && !i.table) return [el('p', { class: 'ap-fd__hint', text: tr('No other table is linked to this one. A reference column in the other table links it, for example the order each line belongs to.') })];
    return [group(tr('Table'), [
      f(tr('Rows from'), selectInput([{ value: '', label: tr('— choose —') }, ...tables.map((t) => ({ value: t.id, label: t.label || t.id }))], i.table || '', (v) => { set(ids, { table: v || null, columns: [] }, ''); drawProps(); load(v); }), true),
      cols.length ? el('div', { class: 'ap-fd__ticks is-wide', role: 'group', 'aria-label': tr('Columns') }, cols.map((c) => tick(c.label || c.id, shown.includes(c.id), (on) => {
        const now = item(i.id).columns.length ? item(i.id).columns : shown, wanted = on ? [...now, c.id] : now.filter((x) => x !== c.id);
        if (wanted.length) set(ids, { columns: cols.map((x) => x.id).filter((x) => wanted.includes(x)) }, ''); drawProps();
      }))) : null,
      number(tr('Size (pt)'), i.size, put('size'), { min: 2, max: 60 }), number(tr('Row space (mm)'), i.pad, put('pad'), { step: 0.1, min: 0, max: 20 }), font(),
      f(tr('Lines'), selectInput([{ value: 'rows', label: tr('Between rows') }, { value: 'all', label: tr('Around every cell') }, { value: 'none', label: tr('No lines') }], i.lines, put('lines')), true),
      color(tr('Color'), 'color'), color(tr('Line color'), 'strokeColor'), color(tr('Header fill'), 'headBg', true),
      el('div', { class: 'is-wide' }, [tick(tr('Column names on top'), i.head, (v) => set(ids, { head: v }, '')), tick(tr('Smaller type when it does not fit'), i.shrink, redo_('shrink'))]), i.shrink ? least() : null])];
  }

  function pageProps() {
    const resize = (patch, key) => { change(key, () => { free = normalizeFree({ ...free, ...patch }); }); if (fitted) fitZoom(); else rescale(); };
    const known = SIZES.find((s) => (s.w === free.w && s.h === free.h) || (s.h === free.w && s.w === free.h));
    const sheet = (patch, key) => { change(key, () => { free.sheet = normalizeSheet(patch && { ...free.sheet, ...patch }); }); if (!key) drawProps(); else plan(); };
    const counts = columns.filter((c) => /^(Int|Numeric)/.test(c.type || ''));
    const s = free.sheet, kind = SHEETS.find((o) => s && o.lw === free.w && o.lh === free.h && o.cols === s.cols && o.rows === s.rows && paperName(s) === o.paper);
    const map = el('div', { class: 'is-wide' });
    const plan = () => {   // the sheet in small, so a wrong number shows before it is printed
      const p = sheetPlan(free.w, free.h, free.sheet);
      if (!p) return map.replaceChildren();
      const rects = p.spots.map((o) => `<rect x="${o.x}" y="${o.y}" width="${free.w}" height="${free.h}"/>`).join('');
      const pic = el('div', { class: 'ap-fd__map' + (p.fits ? '' : ' is-bad'), html: `<svg viewBox="0 0 ${p.w} ${p.h}" role="img" aria-label="${p.cols} × ${p.rows}">${rects}</svg>` });
      map.replaceChildren(pic, el('p', { class: 'ap-fd__hint' + (p.fits ? '' : ' is-bad'), text: p.fits ? trn('{count} label on a sheet of {size}', '{count} labels on a sheet of {size}', p.per, { size: dims(p.w, p.h) }) : tr('The labels are larger than the sheet of {size}.', { size: dims(p.w, p.h) }) }));
    };
    plan();
    return [el('h3', { text: tr('The page') }),
      group(tr('Size (mm)'), [
        f(tr('Start from'), selectInput([{ value: '', label: tr('Your own size') }, ...SIZES.map((o) => ({ value: o.id, label: [o.name, dims(o.w, o.h)].filter(Boolean).join(' · ') }))], known?.id || '', (v) => { const o = SIZES.find((x) => x.id === v); if (o) { resize({ w: o.w, h: o.h, sheet: null }, ''); drawProps(); } }), true),
        number(tr('Width'), free.w, (v) => { resize({ w: v }, 'w'); plan(); }, { min: PAGE_MIN, max: PAGE_MAX, late: true }), number(tr('Height'), free.h, (v) => { resize({ h: v }, 'h'); plan(); }, { min: PAGE_MIN, max: PAGE_MAX, late: true }),
        el('button', { type: 'button', class: 'ap-btn ap-btn--sm is-wide', text: tr('Swap width and height'), onClick: () => { resize({ w: free.h, h: free.w }, ''); drawProps(); } })]),
      group(tr('On the paper'), [
        f(tr('Labels per sheet'), selectInput([{ value: '', label: tr('One page each') }, ...SHEETS.map((o) => ({ value: o.id, label: `${o.paper}: ${o.cols} × ${o.rows} · ${dims(o.lw, o.lh)}` })), { value: 'own', label: tr('Your own sheet') }], !s ? '' : kind?.id || 'own', (v) => {
          const o = SHEETS.find((x) => x.id === v);
          if (o) { resize({ w: o.lw, h: o.lh, sheet: { ...PAPER[o.paper], cols: o.cols, rows: o.rows, gapX: o.gapX, gapY: o.gapY } }, ''); drawProps(); }
          else sheet(v ? { ...PAPER.A4, cols: Math.max(1, Math.floor(PAPER.A4.w / free.w)), rows: Math.max(1, Math.floor(PAPER.A4.h / free.h)), gapX: 0, gapY: 0, shiftX: 0, shiftY: 0 } : null, '');
        }), true),
        counts.length ? f(tr('Copies of each'), selectInput([{ value: '', label: tr('One') }, ...counts.map((c) => ({ value: c.id, label: c.label || c.id }))], free.copiesColumn || '', (v) => { change('', () => { free.copiesColumn = v || null; }); paint(); }), true) : null,
        ...(s ? [number(tr('Across'), s.cols, (v) => sheet({ cols: v }, 'cols'), { step: 1, min: 1, max: 40 }), number(tr('Down'), s.rows, (v) => sheet({ rows: v }, 'rows'), { step: 1, min: 1, max: 80 }),
          number(tr('Gap across'), s.gapX, (v) => sheet({ gapX: v }, 'gapX'), { step: 0.1, min: 0, max: 200 }), number(tr('Gap down'), s.gapY, (v) => sheet({ gapY: v }, 'gapY'), { step: 0.1, min: 0, max: 200 }),
          number(tr('Sheet width'), s.w, (v) => sheet({ w: v }, 'sw'), { min: PAGE_MIN, max: PAGE_MAX, late: true }), number(tr('Sheet height'), s.h, (v) => sheet({ h: v }, 'sh'), { min: PAGE_MIN, max: PAGE_MAX, late: true }),
          number(tr('Shift right'), s.shiftX, (v) => sheet({ shiftX: v }, 'shiftX'), { step: 0.1, min: -50, max: 50 }), number(tr('Shift down'), s.shiftY, (v) => sheet({ shiftY: v }, 'shiftY'), { step: 0.1, min: -50, max: 50 }),
          map, el('div', { class: 'is-wide' }, [tick(tr('Outline every label, for a test on plain paper'), s.outline, (v) => sheet({ outline: v }, 'outline'))]),
          el('p', { class: 'ap-fd__hint is-wide', text: tr('Hold the test print against the label sheet. If your printer is a little off, move the labels with the two numbers above.') })] : [])]),
      group(tr('Picture behind it'), [
        el('p', { class: 'ap-fd__hint is-wide', text: tr('A scan of a printed form, for example, to put the fields where its lines are.') }),
        el('button', { type: 'button', class: 'ap-btn ap-btn--sm is-wide', text: free.back ? tr('Choose another picture') : tr('Choose a picture'), onClick: () => pickFile((src) => { change('', () => { free.back = { src, print: free.back?.print !== false }; }); paint(); drawProps(); }) }),
        free.back ? el('div', { class: 'is-wide' }, [tick(tr('Print it too'), free.back.print, (v) => { change('', () => { free.back = { ...free.back, print: v }; }); paint(); })]) : null,
        free.back ? el('button', { type: 'button', class: 'ap-btn ap-btn--sm is-wide', text: tr('Remove the picture'), onClick: () => { change('', () => { free.back = null; }); paint(); drawProps(); } }) : null])];
  }

  // ---- the keyboard --------------------------------------------------------------------------------
  function onKey(e) {
    const typing = e.target.closest?.('input:not([type="checkbox"]), textarea, select'), mod = e.ctrlKey || e.metaKey, key = String(e.key || '').toLowerCase();
    e.stopPropagation();   // the page behind has shortcuts of its own
    if (e.key === 'Escape') { if (typing) typing.blur(); else if (sel.size) select([]); return; }
    if (typing) return;
    const does = mod ? { z: () => (e.shiftKey ? redo() : undo()), y: redo, c: copy, x: () => { copy(); remove(); }, v: () => paste(), d: () => paste(chosen()), a: () => select(free.items.map((i) => i.id)), 0: fitZoom }[key]
      : { delete: remove, backspace: remove, '+': () => zoomBy(1), '-': () => zoomBy(-1) }[key];
    if (does) { e.preventDefault(); does(); return; }
    const dir = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[key];
    if (dir && sel.size && !e.target.closest?.('.ap-fd__bar, .ap-fd__side')) { e.preventDefault(); const by = e.shiftKey ? 5 : e.altKey ? 0.1 : 0.5; nudge(dir[0] * by, dir[1] * by); }
  }

  // ---- open and close ------------------------------------------------------------------------------
  const root = el('div', { class: 'ap-fd', role: 'dialog', 'aria-modal': 'true', 'aria-label': tr('Designer') }, [
    el('div', { class: 'ap-fd__bar' }, [
      el('div', { class: 'ap-fd__tools' }, [undoBtn, redoBtn]),
      el('div', { class: 'ap-fd__tools' }, [tool('zoomOut', tr('Zoom out'), () => zoomBy(-1)), zoomText, tool('zoomIn', tr('Zoom in'), () => zoomBy(1))]),
      rows.length > 1 ? el('div', { class: 'ap-fd__tools' }, [back, rowBox, el('span', { text: tr('of {count}', { count: rows.length }) }), next]) : null,
      checkBtn,
      el('div', { class: 'ap-fd__end' }, [cancel, el('button', { type: 'button', class: 'ap-btn ap-btn--sm ap-btn--primary', text: tr('Done'), onClick: () => { const { w, h, items, sheet, copiesColumn, back: b } = free; close(); onDone({ w, h, items: items.map(slimItem), sheet, back: b, copiesColumn: copiesColumn || undefined }); } })])]),
    el('div', { class: 'ap-fd__body' }, [
      el('div', { class: 'ap-fd__side' }, [
        el('h3', { text: tr('Add') }), el('div', { class: 'ap-fd__add' }, KINDS.map((kind) => el('button', { type: 'button', title: kind === 'qr' ? tr('QR code or DataMatrix') : null, onClick: () => addKind(kind) }, [icon(kinds[kind][0]), el('span', { text: kinds[kind][1] })]))),
        columns.length ? el('h3', { text: tr('Columns') }) : null, search, columns.length ? columnList : null,
        el('h3', { text: tr('On this page') }), list]),
      desk, props]),
    status]);
  const behind = [...document.body.children].filter((n) => !n.inert && !n.classList.contains('ap-toast'));
  const before = document.activeElement;
  let watch = null;
  function close() {
    watch?.disconnect(); root.remove(); document.removeEventListener('keydown', onKey, true); document.documentElement.style.overflow = '';
    for (const n of behind) n.inert = false;
    before?.focus?.();
  }
  for (const n of behind) n.inert = true;
  document.documentElement.style.overflow = 'hidden';   // no second scrollbar beside the desk
  document.addEventListener('keydown', onKey, true);
  document.body.append(root);
  // Laid out from here on. The first fit waits for the desk to have a size, and follows the window.
  let width = 0, height = 0;
  const onSize = () => { if (desk.clientWidth === width && desk.clientHeight === height) return; width = desk.clientWidth; height = desk.clientHeight; if (fitted) fitZoom(); else rescale(); };
  watch = new ResizeObserver(onSize); watch.observe(desk);
  rescale(); onSize(); drawProps();
  root.tabIndex = -1; root.focus();
  return { close };
}

/** One line about a layout, for the editor that opens the designer. */
export function describeFree(config) {
  const free = normalizeFree(config), plan = sheetPlan(free.w, free.h, free.sheet);
  return [dims(free.w, free.h), trn('{count} element', '{count} elements', free.items.length), plan ? trn('{count} label per sheet', '{count} labels per sheet', plan.per) : null].filter(Boolean).join(' · ');
}
