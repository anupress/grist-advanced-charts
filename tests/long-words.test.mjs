// What is wider than its block (3.24.6). A long word ran out of its block, and where it reached past the
// edge of the paper the browser printed the whole page smaller. So did a table in a narrow block.
//
// CSS cannot be run here. What is held: every title a block draws has the rule for long words, no grid
// asks for more than its block has, and a fitted table is the same as before where there is room.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(resolve(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('  FAIL ' + msg); } };

const css = read('src/styles/site.css').replace(/\/\*[\s\S]*?\*\//g, '');
const selectors = (value) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => new RegExp(`overflow-wrap:\\s*${value}`).test(m[2])).flatMap((m) => m[1].split(',').map((x) => x.trim()));
const anywhere = selectors('anywhere'), inText = selectors('break-word');

// ---- titles --------------------------------------------------------------------------------------
// Not in a block, or with a layout of its own: the site header, an invoice (a page of its own) and the
// date line of "Print table".
const OWN = /^ap-(brand|invoice)__|^ap-livetable__reportname$/;
const drawn = new Set();
for (const f of readdirSync(resolve(ROOT, 'src/render')).filter((x) => x.endsWith('.js'))) {
  for (const m of read('src/render/' + f).matchAll(/\bap-[a-z]+__(?:[a-z-]*title|caption)\b|\bap-(?:stat|counter)__label\b|\bap-(?:pricing|testimonial)__name\b/g)) drawn.add(m[0]);
}
ok(drawn.size > 20, `finds the titles in src/render (${drawn.size})`);
for (const c of drawn) if (!OWN.test(c)) ok(anywhere.includes('.' + c) || inText.includes('.' + c), `.${c} is missing in the rule for long words (site.css, "Long words")`);
// Beside an icon, a button or a value. With "anywhere" the box gives way instead of the neighbour, and "Headcount" broke
// on a number card where it had room.
for (const c of ['stat__label', 'chartcard__title', 'progressblock__title']) ok(inText.includes('.ap-' + c) && !anywhere.includes('.ap-' + c), `.ap-${c} breaks a word only if the whole row is too narrow for it`);
ok(inText.includes('.ap-textblock'), 'the text of a Text block breaks a long word');
ok(!anywhere.includes('.ap-textblock'), '... with break-word: "anywhere" would squeeze the columns of a table in it');
// .is-long and .is-endless: a text in a table whose settings say "in full, on more lines" or set the width (3.28.0,
// table-widths.test.mjs holds that no number or date gets them).
ok(![...anywhere, ...inText].filter((s) => !/\.is-tight|td\.is-long|\.is-endless/.test(s)).some((s) => /livetable__table|stat__value|counter__value|progressblock__val|calendar__weekdays/.test(s)), 'numbers and weekdays are never broken, and table cells only in a table that would stick out');

// ---- grids ---------------------------------------------------------------------------------------
for (const m of css.matchAll(/([^{}]+)\{[^{}]*repeat\(auto-fi(?:t|ll),\s*minmax\(([^;]*)/g)) ok(/^min\(100%/.test(m[2]), `${m[1].trim()} can be wider than its block: minmax(${m[2].slice(0, 24)}`);

// ---- tables on paper -----------------------------------------------------------------------------
const rule = (selector) => css.slice(css.indexOf('@supports (width: 1cqi)')).split(selector + ' {')[1]?.split('}')[0].trim();
for (const place of ['  .ap-sheet ', '    ']) {   // on the sheet of a printout, and in print
  const at = (value) => value?.replace(/calc\((?:var\(--ap-names\)|([\d.]+)) \* var\(--ap-px\)\)/g, (_, n) => (n || 'names') + 'px');
  ok(at(rule('\n' + place + '.ap-livetable__table.is-fitted')) === 'font-size: 10.5px;', `${place.trim() || 'print'}: cells keep 10.5px where there is room`);
  ok(at(rule('\n' + place + '.ap-livetable__table.is-fitted :is(th, td)')) === 'padding: 9px 12px;', `${place.trim() || 'print'}: and their padding`);
  ok(at(rule('\n' + place + '.ap-livetable__table.is-fitted th')) === 'font-size: namespx;', `${place.trim() || 'print'}: column names keep their size`);
  ok(rule('\n' + place + '.ap-livetable__scroll') === 'container-type: inline-size;', `${place.trim() || 'print'}: the block is what a table is compared with`);
}
ok(/\.ap-livetable__table td \{ padding: 9px 12px;/.test(css) && /\.ap-sheet \.ap-livetable__table \{ font-size: 10\.5px;/.test(css), 'the full size is still what the fitted one starts from');

const { fitOnPaper } = await import(pathToFileURL(resolve(ROOT, 'src/print/fit.js')).href);
globalThis.getComputedStyle = () => ({ fontSize: '12px' });
const table = (min, full = 400, room = 1000) => {
  const classes = new Set(['is-fitted', 'is-tight']);
  return { classes, closest: () => ({}), querySelector: () => ({}), parentNode: { clientWidth: room }, classList: { add: (c) => classes.add(c), remove: (...c) => c.forEach((x) => classes.delete(x)) },
    style: { width: '', setProperty(k, v) { this[k] = v; } }, get offsetWidth() { return !full ? 0 : this.style.width === 'min-content' ? min : Math.max(min, full); } };
};
const wide = table(650); fitOnPaper(wide);
ok(wide.style['--ap-need'] === '663' && wide.style['--ap-names'] === '12' && wide.classes.has('is-fitted') && wide.style.width === '', `a table notes the width of its longest words, with a little spare (${JSON.stringify(wide.style)})`);
ok(!wide.classes.has('is-tight'), 'words stay whole in a table that fits');
const tight = table(650, 400, 300); fitOnPaper(tight);
ok(tight.classes.has('is-tight'), 'one that does not fit even in small letters breaks its words');
const hidden = table(650, 0); hidden.classes.clear(); fitOnPaper(hidden);
ok(!hidden.classes.size && !hidden.style['--ap-need'], 'a table on a page that is not shown is left alone');

console.log(`long-words: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
