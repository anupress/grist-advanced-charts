// A dashboard only loads the tables its blocks read. Wherever somebody can choose another one, its rows
// have to be fetched, or the choice looks empty. Repeat in a printout, the chart wizard and the Slicer
// editor forgot to (3.26.0): the wizard and the editor were saved by the snapshot beside the panel, which
// loads the table too, except in a widget too narrow to show it.
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve as _resolve } from 'node:path';

const ROOT = _resolve(dirname(fileURLToPath(import.meta.url)), '..');
const R = (p) => pathToFileURL(_resolve(ROOT, p)).href;

// Just enough of a document to open a panel in and press its buttons. No room for a snapshot in it.
const node = (tag) => {
  const classes = new Set();
  const n = {
    nodeType: 1, tagName: tag.toUpperCase(), dataset: {}, children: [], attrs: {}, listeners: {}, parentNode: null, own: '', value: '', disabled: false,
    style: { setProperty() {}, removeProperty() {} }, offsetWidth: 0, offsetHeight: 0,
    classList: {
      add: (...c) => c.forEach((x) => classes.add(x)), remove: (...c) => c.forEach((x) => classes.delete(x)), contains: (c) => classes.has(c),
      toggle: (c, on) => ((on ?? !classes.has(c)) ? classes.add(c) : classes.delete(c)),
    },
    get className() { return [...classes].join(' '); },
    set className(v) { classes.clear(); String(v).split(/\s+/).filter(Boolean).forEach((c) => classes.add(c)); },
    get textContent() { return n.own + n.children.map((c) => c.textContent ?? '').join(''); },
    set textContent(v) { n.own = String(v ?? ''); n.children = []; },
    get isConnected() { for (let at = n; at; at = at.parentNode) if (at === document.body) return true; return false; },
    get firstElementChild() { return n.children.find((c) => c.nodeType === 1) || null; },
    get childElementCount() { return n.children.filter((c) => c.nodeType === 1).length; },
    setAttribute(k, v) { n.attrs[k] = String(v); }, getAttribute(k) { return n.attrs[k] ?? null; }, removeAttribute(k) { delete n.attrs[k]; }, hasAttribute(k) { return k in n.attrs; },
    addEventListener(t, fn) { (n.listeners[t] ||= []).push(fn); }, removeEventListener(t, fn) { n.listeners[t] = (n.listeners[t] || []).filter((f) => f !== fn); },
    dispatchEvent(e) { for (let at = n; at; at = e.bubbles ? at.parentNode : null) for (const fn of at.listeners[e.type] || []) fn(e); return true; },
    append(...kids) { for (let k of kids) { if (k == null) continue; if (typeof k !== 'object') k = document.createTextNode(k); if (k.parentNode) k.remove?.(); k.parentNode = n; n.children.push(k); } },
    appendChild(k) { n.append(k); return k; }, prepend(...kids) { const old = n.children; n.children = []; n.append(...kids); n.children.push(...old); },
    replaceChildren(...kids) { for (const c of n.children) c.parentNode = null; n.children = []; n.own = ''; n.append(...kids); },
    remove() { const p = n.parentNode; if (p) p.children = p.children.filter((c) => c !== n); n.parentNode = null; },
    closest(sel) { const c = sel.replace(/^\./, ''); for (let at = n; at; at = at.parentNode) if (at.classList?.contains(c)) return at; return null; },
    contains(o) { for (let at = o; at; at = at.parentNode) if (at === n) return true; return false; },
    querySelector(sel) { return n.querySelectorAll(sel)[0] || null; },
    querySelectorAll(sel) { const c = /^\.([\w-]+)$/.exec(sel)?.[1]; return c ? all(n).slice(1).filter((x) => x.classList?.contains(c)) : []; },
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 }),
    focus() {}, blur() {}, scrollIntoView() {}, click() { n.dispatchEvent({ type: 'click', bubbles: true, preventDefault() {}, stopPropagation() {} }); },
  };
  if (tag === 'template') n.content = { firstElementChild: null };
  Object.defineProperty(n, 'innerHTML', { get: () => '', set() { if (n.content) n.content.firstElementChild = node('svg'); } });
  return n;
};
const all = (n, out = []) => { if (n && typeof n === 'object') { out.push(n); (n.children || []).forEach((c) => all(c, out)); } return out; };
globalThis.document = {
  createElement: node, createElementNS: (_, t) => node(t), createDocumentFragment: () => node('fragment'),
  createTextNode: (t) => ({ nodeType: 3, textContent: String(t), remove() {} }), addEventListener() {}, removeEventListener() {},
};
document.body = node('body'); document.head = node('head'); document.documentElement = node('html');
document.querySelector = (s) => document.body.querySelector(s); document.querySelectorAll = (s) => document.body.querySelectorAll(s);
globalThis.window = globalThis; globalThis.innerWidth = 700; globalThis.innerHeight = 900; globalThis.getComputedStyle = () => ({ getPropertyValue: () => '' });

let pass = 0, fail = 0;
const eq = (name, got, want) => {
  if (JSON.stringify(got) === JSON.stringify(want)) pass++;
  else { fail++; console.log(`  FAIL ${name}\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`); }
};
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const press = (re) => { const b = all(document.body).find((x) => x.tagName === 'BUTTON' && re.test(x.textContent)); if (!b) throw new Error('no button ' + re); b.click(); };

// A live document with three tables, none of them read by a block, so none loaded.
const live = () => {
  const rows = { Orders: [{ id: 1, No: 'A' }], Products: [{ id: 1, Name: 'Oat' }, { id: 2, Name: 'Rye' }], Rooms: [{ id: 1, Name: 'Hall' }] }, loaded = new Set(), asked = [];
  return { asked, isLive: true, tables: () => Object.keys(rows).map((id) => ({ id, label: id })), defaultTable: () => 'Orders',
    columns: (t) => (rows[t] ? Object.keys(rows[t][0]).filter((k) => k !== 'id').map((id) => ({ id, label: id, type: 'Text' })) : []),
    records: (t) => (loaded.has(t) ? rows[t] : []), prime: async (list) => { asked.push(...list); await tick(); list.forEach((t) => loaded.add(t)); } };
};

const { openGuidedWizard } = await import(R('src/builder/wizard.js'));
{
  const provider = live();
  openGuidedWizard({ provider, onCreate() {} });
  await tick(5);
  eq('the wizard loads the table it starts with', provider.asked, ['Orders']);
  press(/^Products/);
  await tick(5);
  eq('and the one that is chosen', provider.asked, ['Orders', 'Products']);
  press(/^Orders/);
  await tick(5);
  eq('but none twice', provider.asked, ['Orders', 'Products']);
}

const { openBlockEditor } = await import(R('src/builder/block-editor.js'));
{
  const provider = live(), block = { id: 's', type: 'slicer', config: { table: 'Products', column: 'Name' } };
  const site = { tabs: [{ id: 't', blocks: [block] }] };
  const chips = () => all(document.body).filter((x) => x.tagName === 'BUTTON' && x.classList.contains('ap-slicer__chip')).map((x) => x.textContent);
  openBlockEditor(block, { provider, site, tabId: 't', onApply() {} });
  await tick(5);
  eq('the Slicer editor loads its table', provider.asked, ['Products']);
  eq('and offers the values to start with', ['Oat', 'Rye'].every((v) => chips().includes(v)), true);
  const option = all(document.body).find((x) => x.attrs?.role === 'option' && x.dataset.v === 'Rooms');
  option.click();
  await tick(5);
  eq('another table chosen there is loaded as well', provider.asked, ['Products', 'Rooms']);
}

// Repeat needs a whole page around it, so only this: both ways to a repeated table ask for its rows.
const printout = readFileSync(_resolve(ROOT, 'src/print/printout.js'), 'utf8');
eq('Repeat: loads on choosing and on opening', (printout.match(/draw\(\); loadRepeated\(\);/g) || []).length, 2);

console.log(`chosen-table-loads: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
