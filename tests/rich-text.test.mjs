// The text of a Text block, written with buttons (3.27.0).
//
// The writing itself needs a browser: typing, joining two paragraphs, undo and pasting were tried in Chrome
// before the release. Here is what can be checked without one, and the promises that a later change of the
// file could break without anybody noticing.
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve as _resolve } from 'node:path';

const ROOT = _resolve(dirname(fileURLToPath(import.meta.url)), '..');
const R = (p) => pathToFileURL(_resolve(ROOT, p)).href;
const read = (p) => readFileSync(_resolve(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
const eq = (name, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) pass++; else { fail++; console.log(`  FAIL ${name}\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`); } };
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log(`  FAIL ${name}`); } };

await import(R('tests/page.mjs'));
const { linkAddress, onlyHtml } = await import(R('src/builder/rich-text.js'));

// ---- what somebody types for a link ----
for (const [typed, want] of [
  ['', ''], ['   ', ''],
  ['https://anupress.com/tools', 'https://anupress.com/tools'], [' http://x.org ', 'http://x.org'],
  ['anupress.com/tools', 'https://anupress.com/tools'], ['www.müller-söhne.de', 'https://www.müller-söhne.de'], ['shop.example.org?id=%Order', 'https://shop.example.org?id=%Order'],
  ['info@anupress.com', 'mailto:info@anupress.com'], ['mailto:info@anupress.com', 'mailto:info@anupress.com'], ['tel:+49301234', 'tel:+49301234'],
  ['localhost:8484/o/docs', 'http://localhost:8484/o/docs'], ['192.168.1.5:8080', 'http://192.168.1.5:8080'],
  ['%Website', '%Website'], ['%Customer.Website', '%Customer.Website'], ['#chapter', '#chapter'],
  ['javascript:alert(1)', null], ['data:text/html,x', null], ['file:///c:/x.pdf', null], ['two words', null], ['JaVaScRiPt:alert(1)', null],
]) eq(`a link to "${typed}"`, linkAddress(typed), want);

ok('a text without a column name can always be written with the buttons', !onlyHtml('<table><tr><td>100 % wool</td></tr></table>') && !onlyHtml(''));

// ---- promises ----
const src = read('src/builder/rich-text.js'), css = read('src/styles/builder.css'), editor = read('src/builder/block-editor.js');
ok('the text editor uses it', /field\(tr\('Text'\), richTextField\(wb\.config\.html/.test(editor));
ok('what is saved went through the cleaner', /\? sanitizeHtml\(box\.innerHTML\) : ''/.test(src));
ok('and what is shown too', /area\.replaceChildren\(sanitizeToFragment\(html\)\)/.test(src));
eq('it writes in three places: the box, the text and a column put into the box', (src.match(/onChange\(html\)/g) || []).length, 3);
ok('back from the box only with a text the buttons can keep', /note\.hidden = source\.hidden \|\| !onlyHtml\(html\)/.test(src));
ok('looking at a text saves nothing', !/onChange/.test(src.slice(src.indexOf('  function fill()'), src.indexOf('  function read()'))));
ok('the text is not changed behind the browser\'s back: undo would double it', /function plain\(n\)/.test(src) && !/area\.querySelectorAll\([^)]*\)[^;]*unwrap/.test(src));
ok('what Chrome writes into joined paragraphs is out of sight', /\.ap-rte__area :is\(span, font\)\[style\]:not\(\[data-own\]\)/.test(css));
ok('a hidden part is hidden', /\.ap-rte__link\[hidden\], \.ap-rte__link \[hidden\], \.ap-rte__area\[hidden\], \.ap-rte__source\[hidden\] \{ display: none; \}/.test(css) && /\.ap-rte \.ap-rte__source:not\(\[hidden\]\)/.test(css));
ok('a link opens beside the widget, not in its frame', (src.match(/_blank/g) || []).length >= 3);

console.log(`rich-text: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
