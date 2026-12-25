// What is longer than a page of paper (3.24.2). Until then a long table, section or text ran over the
// blocks behind it, footer included, because their boxes kept the height they had on the screen, and
// the page lines on the sheet did not know about column names that come again on every page.
//
// Three parts: the plan of the pages (print/pages.js), the rows of a stack (print/stack.js), and the
// print rules in site.css that both rely on.
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const R = (p) => pathToFileURL(resolve(ROOT, p)).href;
const read = (p) => readFileSync(resolve(ROOT, p), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('  FAIL ' + msg); } };
const eq = (name, got, want) => ok(JSON.stringify(got) === JSON.stringify(want), `${name}\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`);

// ---- the plan ------------------------------------------------------------------------------------
const { planPages } = await import(R('src/print/pages.js'));
const PAGE = 300;
// the page lines ("1:2" is a line above the second row, page 2) and how many pages there are
const plan = (...rows) => {
  const { pages, breaks } = planPages(rows, PAGE);
  return `${breaks.map((b) => `${b.index}:${b.page}`).join(' ') || 'no line'}, ${pages}`;
};
// a table: 30 title, 20 column names, lines of 50. It can be cut before every line but the first.
const table = (lines) => ({ h: 50 + lines * 50, cuts: Array.from({ length: lines - 1 }, (_, i) => ({ y: 100 + i * 50, head: 20 })) });

eq('margins as large as the paper: one page, and it ends', planPages([{ h: 100 }, { h: 900 }], 0), { pages: 1, breaks: [] });
eq('a table is cut between two lines, with its column names again', plan(table(10), { h: 30 }), 'no line, 2');
eq('what the names take is counted: the next block goes to page 3', plan(table(10), { h: 31 }), '1:3, 3');
eq('without names there would be room for it', plan({ ...table(10), cuts: table(10).cuts.map((c) => ({ y: c.y })) }, { h: 31 }), 'no line, 2');
eq('a text can be cut anywhere', plan({ h: 700 }, { h: 200 }, { h: 1 }), '2:4, 4');
// A heading in a long text (3.24.6) goes to the next page if two lines after it no longer fit.
const text = (h, ...titles) => ({ h, titles: titles.map(([y, to]) => ({ y, to })) });
eq('a heading at the end of a page takes its text along: 270 + 300 + 30, and 270 more fit', plan(text(600, [270, 340]), { h: 270 }), 'no line, 3');
eq('... but not 271', plan(text(600, [270, 340]), { h: 271 }), '1:4, 4');
eq('one with room for two lines after it stays: 300 + 300, and the next block is on page 3', plan(text(600, [250, 300]), { h: 1 }), '1:3, 3');
eq('... so 300 + 290 leaves room for 10', plan(text(590, [250, 300]), { h: 10 }), 'no line, 2');
eq('... which a heading moved down takes away: 270 + 300 + 20', plan(text(590, [270, 340]), { h: 10 }), 'no line, 3');
eq('two headings in a row go together', plan(text(560, [240, 340], [270, 340]), { h: 0 }), 'no line, 3');
eq('a heading that starts a page is not moved again: 300 + 300 + 100, and 200 more fit', plan(text(700, [0, 400]), { h: 200 }), 'no line, 3');
eq('something long starts on a new page if there is something before it', plan({ h: 10 }, table(10)), '1:2, 3');
eq('but not behind the site header', plan({ h: 10, keep: true }, table(10)), 'no line, 3');
eq('a picture does, for it cannot be cut', plan({ h: 40, keep: true }, { h: 280, whole: true }, { h: 30 }), '1:2 2:3, 3');
eq('a picture that fits stays with the header', plan({ h: 40, keep: true }, { h: 260, whole: true }), 'no line, 1');
eq('a copy starts where everything up to its page break fits', plan({ h: 100 }, { h: 50, needs: 200 }), 'no line, 1');
eq('and on a new page where it does not', plan({ h: 100 }, { h: 50, needs: 201 }), '1:2, 2');

// a section: 30 title, 20 lower edge, 10 between its rows of cells
const section = (...rows) => ({ rows, lead: 30, tail: 20, gap: 10, h: 50 + rows.reduce((n, r) => n + r.h, 0) + (rows.length - 1) * 10 });
eq('a section is cut between its rows of cells', plan(section({ h: 200 }, { h: 200 }), { h: 80 }), 'no line, 2');
eq('what follows counts its lower edge', plan(section({ h: 200 }, { h: 200 }), { h: 81 }), '1:3, 3');
eq('a long table in it runs on', plan(section(table(10)), { h: 10 }), 'no line, 3');
eq('its title stays with the first row, behind the site header too', plan({ h: 40, keep: true }, section(table(10))), 'no line, 3');
eq('unless that is a picture', plan(section({ h: 280, whole: true }), { h: 10 }), '1:3, 3');
eq('only the lower edge does not fit: the rest of it is on the next page, and nothing else', plan(section({ h: 260 }), { h: 290 }), 'no line, 2');
eq('and it takes room there', plan(section({ h: 260 }), { h: 291 }), '1:3, 3');

// ---- rows of a stack -----------------------------------------------------------------------------
class Box {
  constructor(name = '', span = 12, cls = '') {
    this.name = name; this.children = []; this.parentNode = null; this.style = {}; this.dataset = { span: String(span) };
    const set = new Set(cls.split(' ').filter(Boolean));
    this.classList = { add: (c) => set.add(c), remove: (c) => set.delete(c), contains: (c) => set.has(c) };
    this.set = set;
  }
  set className(v) { v.split(' ').forEach((c) => this.set.add(c)); }
  get firstChild() { return this.children[0] ?? null; }
  remove() { const p = this.parentNode; if (p) p.children.splice(p.children.indexOf(this), 1); this.parentNode = null; }
  insertBefore(node, ref) { node.remove(); const at = ref ? this.children.indexOf(ref) : this.children.length; this.children.splice(at, 0, node); node.parentNode = this; return node; }
  append(...nodes) { for (const n of nodes.flat()) this.insertBefore(n, null); }
  before(node) { this.parentNode.insertBefore(node, this); }
}
globalThis.document = { createElement: () => new Box(), createTextNode: (t) => new Box(t) };
const { stackRows, holdMargins } = await import(R('src/print/stack.js'));
const page = (...blocks) => { const box = new Box('page'); box.append(...blocks); return box; };
const seen = (box) => box.children.map((n) => (n.set.has('ap-printrow') ? `[${n.children.map((c) => c.name).join(' ')}]` : n.name)).join(' ');
const spanOf = (n) => Number(n.dataset.span);

const mixed = page(new Box('a'), new Box('b', 6), new Box('c', 6), new Box('d'), new Box('e', 4), new Box('f', 4), new Box('g', 6), new Box('h', 3));
const undo = stackRows(mixed, spanOf);
eq('only blocks side by side get a box, and one that does not fit starts the next', seen(mixed), 'a [b c] d [e f] [g h]');
ok(mixed.set.has('is-stacked'), 'the page is a stack while it prints');
undo();
eq('afterwards every block is back in its place', seen(mixed), 'a b c d e f g h');
ok(!mixed.set.has('is-stacked') && mixed.children.every((n) => n.parentNode === mixed), 'and nothing of the stack is left');
undo();
eq('putting back twice changes nothing', seen(mixed), 'a b c d e f g h');

const fresh = page(new Box('a', 6), new Box('b', 6, 'is-newpage'), new Box('c', 6));
stackRows(fresh, spanOf);
ok(fresh.children[0].set.has('ap-newpage') && !fresh.children[1].set.has('ap-newpage'), 'one of them starts on a new page: its whole row does');

const spaced = new Box('m'); Object.assign(spaced.style, { marginTop: '40px', marginBottom: '60px', paddingLeft: '' });
const loose = holdMargins(spaced);
eq('a margin is padding while it prints', [spaced.style.marginTop, spaced.style.paddingTop, spaced.style.marginBottom, spaced.style.paddingBottom], ['', '40px', '', '60px']);
loose();
eq('and a margin again', [spaced.style.marginTop, spaced.style.paddingTop, spaced.style.marginBottom, spaced.style.paddingBottom], ['40px', '', '60px', '']);

// ---- the print rules -----------------------------------------------------------------------------
const css = read('src/styles/site.css').replace(/\/\*[\s\S]*?\*\//g, '');
const flat = css.replace(/\s+/g, ' ');
const sheet = read('src/print/printout.js');
const list = (s) => s.split(',').map((x) => x.trim()).filter(Boolean).sort().join(' ');
const inPlan = /const CAN_BE_CUT = '([^']+)'/.exec(sheet)?.[1] || '';
const inCss = /\) > :is\(([^()]+)\) \{ break-inside: auto; page-break-inside: auto; \}/.exec(flat)?.[1] || '';
ok(inPlan && list(inPlan) === list(inCss), 'the plan and the print rules agree on what can be cut');
for (const c of ['.ap-image', '.ap-chartcard', '.ap-mapcard']) ok(!inPlan.split(', ').includes(c), `${c} cannot`);

ok(/\.ap-printrow \{ display: contents; \}/.test(flat), 'on the screen, behind the print dialog, the box around a row is not there');
ok(/\.is-stacked, \.ap-sheet__record \{ display: block; \}/.test(flat), 'a page, a sheet and a copy are stacks on paper');
ok(/\.ap-livetable__sortbtn \{[^}]*display: contents/.test(flat), 'the column names come again on every page: Chrome leaves out a button in a repeated heading');
ok(/\.ap-livetable \{ height: auto !important; \}/.test(flat), 'a table grows with what the pages add to it');
ok(/\.ap-gridblock--titled:not\(\[style\*="padding"\]\)::after \{ content: ''; display: block; height: 20px; \}/.test(flat)
  && /\.ap-gridblock--titled \{ padding: 18px 20px 20px; \}/.test(flat), 'the lower edge of a section is a piece of its own, as high as its padding');
ok(/\[data-print-only\] \.ap-gridblock::after \{ display: none !important; \}/.test(flat), 'and is gone when only a block inside it is printed');
ok(/\.ap-sheet :is\(\.ap-chart, \.ap-map\) \{ max-height: calc\(var\(--ap-page-h, 260mm\) - 160px\); \}/.test(flat), 'a chart and a map are never taller than the page');

// What is on the screen only must not count when the page lines are worked out.
const measured = [...flat.matchAll(/\.ap-sheet__body\.is-measured :is\(([^)]+)\) \{ ([^}]+)\}/g)].map((m) => [m[1], m[2].trim()]);
ok(measured.some(([s, r]) => /\.ap-invoice__bar/.test(s) && /\.ap-sheet__opts/.test(s) && /\.is-pagebreak/.test(s) && r === 'display: none;'), 'not the invoice bar, an open options panel or the marks of Page breaks');
ok(measured.some(([s, r]) => /\.ap-livetable__scroll/.test(s) && r === 'scrollbar-width: none;'), 'nor a scroll bar');

// Firefox lays such rows out as flexible boxes, so every width a block can have on the sheet needs its share.
const fx = flat.slice(flat.indexOf('@supports (-moz-appearance: none)'));
const share = (box) => fx.split(box + ' ')[1]?.match(/--ap-print-part: ([^;]+);/)?.[1];
for (const [span, want] of [[3, '1 / 4'], [4, '1 / 3'], [6, '1 / 2'], [8, '2 / 3']]) eq(`Firefox: a block over ${span} of 12 columns`, share(`.ap-sheet__item[data-span="${span}"]`) ?? share(`.ap-sheet__item[data-span="${span}"],`), want);
for (const [n, want] of [[2, '1 / 2'], [3, '1 / 3'], [4, '1 / 4'], [6, '1 / 6']]) eq(`Firefox: ${n} copies across`, share(`[data-across="${n}"]`), want);

const blocks = read('src/render/blocks.js');
ok(/type === 'livetable' \|\| type === 'invoice'/.test(blocks) && /is-growing/.test(blocks) && /p < c\.cols \? ' is-toprow'/.test(blocks), 'a section marks the cells that may grow and those in its top row');

console.log(`print-long: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
