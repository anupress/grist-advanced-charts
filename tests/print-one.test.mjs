// What a data table puts on paper (3.24.1, asked about on the Grist community forum, December 2026).
//   a page or a printout  its title, if it has one, and its rows: what the reader sees. Until 3.24.1
//                         "1 row · 23 Dec 2026" came along, and the table's name in Grist for a title.
//   "Print table"         the rows under a heading: logo, site name, title, row count and date
//   in a section          the section stays, or it takes the table or invoice inside it along: an empty
//                         page until 3.24.1
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve as _resolve } from 'node:path';

const ROOT = _resolve(dirname(fileURLToPath(import.meta.url)), '..');
const R = (p) => pathToFileURL(_resolve(ROOT, p)).href;
const read = (p) => readFileSync(_resolve(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
const eq = (name, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) pass++; else { fail++; console.log(`  FAIL ${name}\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`); } };
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log(`  FAIL ${name}`); } };

// ---- just enough of a page to draw a table on ----
const all = (n, out = []) => { if (n?.nodeType === 1) { out.push(n); n.children.forEach((c) => all(c, out)); } return out; };
const node = (tag) => {
  const classes = new Set();
  const n = {
    nodeType: 1, tagName: tag.toUpperCase(), dataset: {}, children: [], attrs: {}, listeners: {}, parentElement: null, textContent: '', value: '',
    style: { setProperty() {} },
    classList: {
      add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c),
      toggle: (c, on) => ((on ?? !classes.has(c)) ? classes.add(c) : classes.delete(c)),
    },
    set className(v) { classes.clear(); String(v).split(/\s+/).filter(Boolean).forEach((c) => classes.add(c)); },
    setAttribute(k, v) { n.attrs[k] = String(v); }, getAttribute: (k) => n.attrs[k] ?? null, removeAttribute(k) { delete n.attrs[k]; },
    addEventListener(t, fn) { (n.listeners[t] ||= []).push(fn); },
    fire(t) { for (const fn of n.listeners[t] || []) fn({ type: t }); },
    append(...kids) { for (const k of kids) { k.parentElement = n; n.children.push(k); } },
    replaceChildren(...kids) { n.children = []; n.append(...kids); },
    closest(sel) { for (let at = n; at; at = at.parentElement) if (at.classList.contains(sel.slice(1))) return at; return null; },
    querySelector: (sel) => all(n).find((x) => x !== n && x.classList.contains(sel.slice(1))) || null,
    isConnected: true,
  };
  if (tag === 'template') n.content = { firstElementChild: null };
  Object.defineProperty(n, 'innerHTML', { set() { if (n.content) n.content.firstElementChild = node('svg'); } });
  return n;
};
const root = node('div');
const onWindow = {};
globalThis.window = globalThis;
globalThis.document = { createElement: node, createTextNode: (t) => ({ nodeType: 3, textContent: t }), getElementById: (id) => (id === 'anupress-root' ? root : null), body: node('body') };
globalThis.addEventListener = (t, fn) => { (onWindow[t] ||= []).push(fn); };
globalThis.removeEventListener = (t, fn) => { onWindow[t] = (onWindow[t] || []).filter((f) => f !== fn); };
const fire = (t) => { for (const fn of [...(onWindow[t] || [])]) fn({ type: t }); };

const { renderLiveTable } = await import(R('src/render/livetable.js'));
const { printOne } = await import(R('src/render/print-one.js'));

const provider = {
  columns: () => [{ id: 'Part', label: 'Part', type: 'Text' }, { id: 'Material', label: 'Material', type: 'Text' }],
  records: () => [{ id: 1, Part: 'Seal ring', Material: 'NBR' }, { id: 2, Part: 'Impeller', Material: 'Brass' }, { id: 3, Part: 'Housing', Material: 'Cast iron' }],
};
const draw = (config, ctx = {}) => renderLiveTable({ id: 't', type: 'livetable', config: { table: 'Spare_parts', ...config } },
  { provider, edit: null, config: { header: { title: 'Pump manual' } }, ...ctx });
const has = (card, cls) => !!card.querySelector(cls);
const text = (card, cls) => card.querySelector(cls)?.textContent ?? null;
const words = (card) => all(card).map((x) => x.textContent).filter(Boolean);

// ---- the heading comes with the "Print table" button and with nothing else ----
const live = draw({ title: '' });
ok('a live page: the button and its heading', has(live, '.ap-livetable__print') && has(live, '.ap-livetable__report'));
eq('which names the table when it has no title', text(live, '.ap-livetable__reporttitle'), 'Spare_parts');
for (const [where, ctx] of [['a printout', { sheet: true }], ['the editor', { edit: { active: true } }]]) {
  for (const title of ['', 'Spare parts']) {
    const card = draw({ title }, ctx);
    ok(`${where}: no heading (title "${title}")`, !has(card, '.ap-livetable__report') && !has(card, '.ap-livetable__print'));
    ok(`${where}: the name in Grist is nowhere (title "${title}")`, !words(card).includes('Spare_parts'));
    eq(`${where}: the title as given (title "${title}")`, text(card, '.ap-livetable__title'), title || null);
  }
}

// ---- what is written at the moment of printing ----
const sheet = draw({ title: 'Spare parts' }, { sheet: true });
const before = words(sheet);
fire('beforeprint');
eq('a printout prints what its preview shows', words(sheet), before);
ok('"Print table" says how many rows and when', /^3 rows · \d{1,2} \w+ \d{4}$/.test(text(live, '.ap-livetable__reportdate')));
eq('no search, no note', text(live, '.ap-livetable__searched'), '');
fire('afterprint');
const box = live.querySelector('.ap-livetable__search');
box.value = 'brass'; box.fire('input');
await new Promise((r) => setTimeout(r, 200));   // the search box waits until the typing stops
fire('beforeprint');
eq('a page printed with a search says why rows are missing', text(live, '.ap-livetable__searched'), 'filtered on “brass”');
ok('and so does "Print table"', /^1 row · filtered on “brass” · \d{1,2} \w+ \d{4}$/.test(text(live, '.ap-livetable__reportdate')));
fire('afterprint');

// ---- one block of the page, also inside a section ----
const block = (...kids) => { const b = node('div'); b.className = 'ap-block'; b.append(...kids); return b; };
const card = draw({ title: 'In a section' }), beside = block(node('div')), target = block(card);
const cell = node('div'); cell.append(target); const cell2 = node('div'); cell2.append(beside);
const grid = node('div'); grid.append(cell, cell2);
const section = block(grid), other = block(node('div'));
root.append(section, other);
const marks = () => ({ target: target.classList.contains('is-printtarget'), section: section.classList.contains('has-printtarget'), beside: beside.classList.contains('is-printtarget') || beside.classList.contains('has-printtarget'), other: other.classList.contains('is-printtarget') || other.classList.contains('has-printtarget'), only: root.getAttribute('data-print-only') });
let printed = null;
globalThis.print = () => { printed = marks(); };
const waiting = (onWindow.afterprint || []).length;
card.querySelector('.ap-livetable__print').fire('click');
eq('while printing: the table and the section around it, nothing else', printed, { target: true, section: true, beside: false, other: false, only: '1' });
fire('afterprint');
eq('afterwards nothing is left of it', marks(), { target: false, section: false, beside: false, other: false, only: null });
eq('and nobody is still waiting for it', onWindow.afterprint.length, waiting);
root.append(block(live)); printOne(live);
ok('outside a section only the block is marked', live.closest('.ap-block').classList.contains('is-printtarget') && !section.classList.contains('has-printtarget'));
fire('afterprint');

// Invoices and tables print the same way, or a fix reaches only one of them.
for (const f of ['invoice', 'livetable']) {
  const s = read(`src/render/${f}.js`);
  ok(`${f}.js prints through print-one.js`, /printOne\(card\)/.test(s) && !/is-printtarget|window\.print\(/.test(s));
}

// ---- the print styles ----
const css = read('src/styles/site.css').replace(/\/\*[\s\S]*?\*\//g, '');
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [m[1].trim().replace(/\s+/g, ' '), m[2]]);
const shows = rules.filter(([h, b]) => /\.ap-livetable__report(?![\w-])/.test(h) && /display:(?!\s*none)/.test(b)).map(([h]) => h);
eq('the heading shows only on a table printed on its own', shows, ['[data-print-only] .is-printtarget .ap-livetable__report']);
const hides = rules.filter(([h, b]) => /\.ap-livetable__(head|title)(?![\w-])/.test(h) && /display:\s*none/.test(b)).map(([h]) => h);
eq('the title is off the paper only where it is empty or the heading has it', hides, ['.ap-livetable__actions, .ap-livetable__head.is-untitled', '[data-print-only] .is-printtarget :is(.ap-livetable__head, .ap-livetable__searched)']);
ok('the section around the printed block is not hidden with the others', rules.some(([h, b]) => h === '[data-print-only] .ap-block:not(.is-printtarget):not(.has-printtarget)' && /display:\s*none/.test(b)));

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
