// DataMatrix codes (3.27.0), in the QR code block and on labels.
//
// Before the release 635 codes in all 23 sizes were read back with ZXing, clean and with one dot in a
// hundred turned over, and 145 were compared dot for dot with those ZXing writes. The fingerprints below
// are of codes it read, so a change that breaks them shows here without a scanner.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve as _resolve } from 'node:path';

const ROOT = _resolve(dirname(fileURLToPath(import.meta.url)), '..');
const R = (p) => pathToFileURL(_resolve(ROOT, p)).href;
const read = (p) => readFileSync(_resolve(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
const eq = (name, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) pass++; else { fail++; console.log(`  FAIL ${name}\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`); } };
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log(`  FAIL ${name}`); } };

const { encodeDataMatrix, codewordsOf } = await import(R('src/barcode/datamatrix.js'));
const { squareCode } = await import(R('src/qr/codes.js'));
const { encodeQR } = await import(R('src/qr/encoder.js'));
const { normalizeItem, slimItem } = await import(R('src/free/model.js'));

// ---- the code itself ----
eq('the example worked out in the standard', codewordsOf('123456').all, [142, 164, 186, 114, 25, 5, 88, 102]);

const print = (text) => { const { size, modules } = encodeDataMatrix(text); return size + ' ' + createHash('sha1').update(modules.map((r) => r.map((d) => (d ? 1 : 0)).join('')).join('\n')).digest('hex').slice(0, 12); };
const long = (n) => 'abcdefghij0123456789 '.repeat(200).slice(0, n);
const KNOWN = [
  ["7", '10 4d45f88a1ec7'],
  ["123456", '10 0ddb7e06b670'],
  ["SN 00042", '14 2058590a8ab3'],
  ["BATCH-2026-001234", '16 a9ef7c0b1a59'],
  ["https://anupress.com/manuals/12345", '22 607579d7f45a'],
  ["MIXED case 12 34", '18 9f0bd3f1669d'],
  ["Straße 5", '18 01e9eeedaf1e'],
  ["Müller & Söhne GmbH", '22 a89a9e4d35fa'],
  ["€ 12,50", '18 5eae3d2becc1'],
  ["إليك", '16 9398c104ca8f'],
  ["বাংলা", '20 ac7b2fd63e6a'],
  ["line one\nline two", '18 8ff9aee961e5'],
  [long(90), '32 0d58d12dca30'],
  [long(200), '44 ce188a60d12f'],
  [long(330), '64 ceedd88540f0'],
  [long(500), '72 ff35cb7675cd'],
  [long(800), '88 e84d16ed33b7'],
  [long(1150), '104 a048bb8167b3'],
  [long(1500), '120 d2d3ee797870'],
  [long(1900), '132 e2980f7d930f'],
];
for (const [text, want] of KNOWN) eq(`"${text.length > 40 ? text.slice(0, 20) + '…' + text.length : text}"`, print(text), want);

for (const n of [3, 12, 30, 60, 110, 170, 300, 500, 900, 1500, 1900]) {
  const { size, modules } = encodeDataMatrix(long(n)), areas = size <= 26 ? 1 : size <= 52 ? 2 : size <= 104 ? 4 : 6, a = size / areas;
  let good = modules.length === size && modules.every((r) => r.length === size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const r = y % a, c = x % a;
    if (c === 0 || r === a - 1) good &&= modules[y][x] === true; else if (r === 0) good &&= modules[y][x] === (c % 2 === 0); else if (c === a - 1) good &&= modules[y][x] === (r % 2 === 1);
  }
  ok(`the frame of ${size} dots`, good);
}
let said = '';
try { encodeDataMatrix('x'.repeat(4000)); } catch (e) { said = e.message; }
ok('a text that is too long is said', /DataMatrix/.test(said) && /1304/.test(said));

// ---- as the block and a label ask for it ----
eq('the empty margin of each kind', [squareCode('A', 'dm').quiet, squareCode('A', 'qr').quiet, squareCode('A').quiet], [2, 4, 4]);
eq('a QR code is what it was', squareCode('https://anupress.com', undefined, 'M').modules, encodeQR('https://anupress.com', 'M').modules);
eq('one long text takes the correction it fits in', squareCode('x'.repeat(700), 'qr', 'H').size, encodeQR('x'.repeat(700), 'L').size);
said = '';
try { squareCode('x'.repeat(700), 'qr', 'H', true); } catch (e) { said = e.message; }
ok('but not where one level was asked for', /QR/.test(said));
const item = normalizeItem({ kind: 'qr', value: 'A' });
eq('a label\'s code is a QR code unless it says otherwise', [item.code, 'code' in slimItem(item), slimItem(normalizeItem({ kind: 'qr', value: 'A', code: 'dm' })).code, normalizeItem({ kind: 'qr', code: 'aztec' }).code], ['qr', false, 'dm', 'qr']);

// ---- promises ----
const block = read('src/render/qrcode.js'), draw = read('src/free/draw.js'), editor = read('src/builder/block-editor.js'), designer = read('src/builder/free-designer.js');
ok('the margin comes from the code, on the page, in the picture and on a label', /size \+ quiet \* 2, px/.test(block) && /modCount \+ quiet \* 2/.test(block) && /i\.margin \? q\.quiet : 0/.test(draw));
ok('a code of each kind says what it is', /DataMatrix code for \{text\}/.test(block) && /DataMatrix code for \{text\}/.test(draw));
ok('back to a QR code leaves nothing behind', /if \(v === 'dm'\) wb\.config\.code = v; else delete wb\.config\.code/.test(editor));
ok('both editors offer it', /value: 'dm', label: 'DataMatrix'/.test(editor) && /value: 'dm', label: 'DataMatrix'/.test(designer));

console.log(`datamatrix: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
