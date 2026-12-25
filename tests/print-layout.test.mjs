// The printout is laid out by the paper, never by the window. A4 inside its margins is 703px wide, so
// a printer sets off the rules meant for small windows, and until 3.24.0 the paper came out different
// from the preview: sections two to a row, copies of a chart one to a row, invoices stacked.
//
// So every rule that depends on the size of the window has to say that it is not for the sheet, or
// be about something the sheet has not got. A new rule without either fails here.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('  FAIL ' + msg); } };

const strip = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
// "selector { … }" pairs of one level, for a stylesheet and for the inside of an @media block.
function rulesOf(css) {
  const out = [];
  let depth = 0, start = 0, head = '';
  for (let i = 0; i < css.length; i++) {
    if (css[i] === '{' && depth++ === 0) { head = css.slice(start, i).trim(); start = i + 1; }
    else if (css[i] === '}' && --depth === 0) { out.push([head, css.slice(start, i)]); start = i + 1; }
  }
  return out;
}
// Commas inside :where(…) or :is(…) do not separate selectors.
const selectors = (head) => {
  const out = [''];
  let depth = 0;
  for (const ch of head) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && !depth) out.push(''); else out[out.length - 1] += ch;
  }
  return out.map((s) => s.trim());
};

const GUARD = ':where(:not(.ap-sheet *))';
const site = strip(read('src/styles/site.css'));
const top = rulesOf(site);
const bodyOf = (selector) => top.filter(([h]) => h === selector).map(([, b]) => b).join(' ');

// The page around the blocks. A printout has a head and a foot of its own.
const PAGE_ONLY = /^\.ap-(container|hero|nav|nav__link|burger|footer__inner|tray__label|tray__cta)(?![\w-])/;
// Widths on the page: the sheet gives every block a slot, and says so with !important.
const PAGE_WIDTH = /^\.ap-block\[data-span(="\d+")?\]$/;
ok(/grid-column: auto !important/.test(bodyOf('.ap-sheet__item .ap-block')), 'the sheet overrides the width a block has on the page');
ok(!/[^-]width:/.test(bodyOf('.ap-sheet__item .ap-block')), 'and gives it no width of its own: 100% and a side margin hang over the edge');
// Nothing to search on paper: the table leaves its search box out by itself.
ok(/const searchable = c\.searchable !== false && !onSheet;/.test(read('src/render/livetable.js')), 'the search box of a table is not on the sheet');

let seen = 0;
for (const [head, body] of top) {
  if (!/^@media/.test(head) || !/(min|max)-(width|height)/.test(head)) continue;
  for (const [sel] of rulesOf(body)) for (const s of selectors(sel)) {
    seen++;
    ok(s.includes(GUARD) || PAGE_ONLY.test(s) || PAGE_WIDTH.test(s) || s === '.ap-livetable__search', `${head.replace(/\s+/g, ' ')}: "${s}" also applies on the printout; add ${GUARD}`);
  }
}
ok(seen > 40, `the window rules were found (${seen})`);

// Sizes that grow with the window are fixed on the sheet.
const tokens = strip(read('src/styles/tokens.css'));
const grown = new Set();
for (const [head, body] of rulesOf(tokens)) if (/^@media/.test(head) && /(min|max)-(width|height)/.test(head)) for (const m of body.matchAll(/(--ap-[\w-]+):/g)) grown.add(m[1]);
ok(grown.has('--ap-gap') && grown.has('--ap-pad'), `tokens that grow with the window: ${[...grown].join(', ')}`);
const sheet = top.filter(([h]) => selectors(h).includes('.ap-sheet')).map(([, b]) => b).join(' ');
for (const t of grown) if (t !== '--ap-maxw') ok(sheet.includes(t + ':'), `${t} has a fixed value on the sheet`);

// An invoice stacks on narrow paper, not on A4 (703px) or US Letter (725px).
const invoice = top.filter(([h]) => /^@media/.test(h) && /max-width/.test(h)).filter(([, b]) => /\.ap-invoice__(parties|strip)/.test(b)).map(([h]) => h.replace(/\s+/g, ' '));
ok(invoice.length === 2 && invoice.every((h) => h === '@media screen and (max-width: 720px), print and (max-width: 520px)'), `the invoice's narrow layout on paper starts well below A4 (${[...new Set(invoice)].join(' | ')})`);
const printout = read('src/print/printout.js');
const narrow = Number(/NARROW_MM = (\d+)/.exec(printout)?.[1]);
ok(narrow > 124 && narrow < 186, `the preview uses the same limit in millimetres (${narrow}; A5 is 124 inside its margins, A4 186)`);

// What fades in on the screen is simply there on paper. A browser that has drawn no frame since the
// printout opened has it at the start of the fade, invisible, and printed only the header (3.24.0).
const fading = top.filter(([h, b]) => !h.startsWith('@') && /animation: ap-fade-(up|in)/.test(b)).flatMap(([h]) => selectors(h));
const still = top.filter(([h]) => h === '@media print').flatMap(([, b]) => rulesOf(b)).filter(([, b]) => /animation: none/.test(b)).flatMap(([h]) => selectors(h));
ok(fading.includes('.ap-block') && fading.every((s) => still.includes(s)), `nothing on paper waits for an animation (${fading.join(', ')})`);

// A table is as tall on the sheet as on paper, because both draw it by the same rules. With the frame
// and the larger type of the page it was not, and the footer went to another page than shown (3.24.1).
const print = top.filter(([h]) => h === '@media print').flatMap(([, b]) => rulesOf(b));
const looks = (rules, prefix) => {
  const out = {};
  for (const [head, body] of rules) for (const s of selectors(head)) {
    if (!s.startsWith(prefix + '.ap-livetable') || /__(report|actions|search|pager)|is-untitled/.test(s)) continue;
    for (const d of body.split(';').map((x) => x.trim().replace(/\s+/g, ' ')).filter(Boolean)) {
      const [prop, value] = d.split(/:\s*/);
      // where a page may end, and what the whole sheet already sets for its cards
      if (/^(-|page-break|break|print-color|box-shadow)/.test(prop) || value === 'table-header-group') continue;
      if (s === prefix + '.ap-livetable' && /^(background|color)$/.test(prop)) continue;
      const k = s.slice(prefix.length) + ' ' + prop;
      // a table too wide for the paper scrolls on the sheet (and would cut round corners into its
      // rows there), and a coloured cell keeps its readable text
      if (!/__scroll (overflow|border-radius)$/.test(k) && k !== '.ap-livetable__table td:not(.is-tinted) color') out[k] = value;
    }
  }
  return out;
};
const [onPaper, onSheet] = [looks(print, ''), looks(top, '.ap-sheet ')];
ok(Object.keys(onPaper).length > 20, `the print rules of a table were found (${Object.keys(onPaper).length})`);
for (const k of new Set([...Object.keys(onPaper), ...Object.keys(onSheet)])) ok(onPaper[k] === onSheet[k], `a table differs between the sheet and paper: "${k}" is ${onSheet[k]} on the sheet, ${onPaper[k]} on paper`);

// Firefox starts no new page inside a flexible box that fits on a single one.
const overlay = print.filter(([h]) => h === 'body.ap-printing-layout .ap-layout').map(([, b]) => b).join(' ');
ok(/display: block/.test(overlay), 'on paper the printout is a plain block, so a Page break works in Firefox too');

// Blocks can be picked for a printout while the whole page is printed: none of that is for paper.
const gone = print.filter(([, b]) => /display: none !important/.test(b)).flatMap(([h]) => selectors(h));
for (const s of ['.ap-tray', '.ap-block__pick']) ok(gone.includes(s), `${s} stays off the paper`);
ok(print.some(([h, b]) => h === '.ap-block' && /outline: none !important/.test(b)), 'and so does the ring around a picked block');

console.log(`print layout: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
