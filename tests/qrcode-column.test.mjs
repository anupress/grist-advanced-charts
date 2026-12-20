// A QR code block reading a column: one code per row, through the provider the slicers narrow.
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve as _resolve } from 'node:path';

const ROOT = _resolve(dirname(fileURLToPath(import.meta.url)), '..');
const R = (p) => pathToFileURL(_resolve(ROOT, p)).href;
globalThis.document = { createElement: () => ({ style: {}, classList: { add() {} }, append() {}, setAttribute() {}, addEventListener() {} }), createTextNode: (t) => ({ t }) };
globalThis.window = globalThis;
const Q = await import(R('src/render/qrcode.js'));
const Z = await import(R('src/zip.js'));
const P = await import(R('src/print/printout.js'));

let pass = 0, fail = 0;
const eq = (name, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) pass++; else { fail++; console.log(`  FAIL ${name}\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`); } };

const cols = [
  { id: 'Nom', type: 'Text' }, { id: 'Url', type: 'Text' }, { id: 'Code', type: 'Int' },
  { id: 'Site', type: 'Text', widgetOptions: { widget: 'HyperLink' } },
];
const rows = [
  { id: 1, Nom: 'Accueil', Url: 'https://a.fr', Code: 12345, Site: 'Mon site https://a.fr' },
  { id: 2, Nom: 'Vide', Url: '', Code: null, Site: '' },
  { id: 3, Nom: '', Url: 'https://c.fr', Code: 7, Site: 'c.fr' },
];
const provider = { columns: (t) => (t === 'Liens' ? cols : []), records: (t) => (t === 'Liens' ? rows : []) };
const items = (extra) => Q.qrItems({ mode: 'data', table: 'Liens', column: 'Url', ...extra }, provider);

eq('one code per filled cell, named by the label column', items({ labelColumn: 'Nom' }), { items: [{ text: 'https://a.fr', label: 'Accueil' }, { text: 'https://c.fr', label: '' }], total: 2 });
eq('the cap keeps the true total', [items({ limit: 1 }).items.length, items({ limit: 1 }).total], [1, 2]);
eq('a number is encoded bare', items({ column: 'Code' }).items.map((x) => x.text), ['12345', '7']);
eq('a Grist link cell gives its address, and its words as the name', items({ column: 'Site' }).items, [{ text: 'https://a.fr', label: 'Mon site' }, { text: 'https://c.fr', label: '' }]);
eq('a missing column draws nothing', items({ column: 'Gone' }), { items: [], total: 0 });
// Colours from the table: hex only, so nothing else reaches the markup; the rest keeps the block's colour.
const tinted = (fg, bg) => Q.qrItems({ table: 'T', column: 'U', fgColumn: 'F', bgColumn: 'B' }, { columns: () => [{ id: 'U', type: 'Text' }], records: () => [{ id: 1, U: 'x', F: fg, B: bg }] }).items[0];
eq('hex colours, the # optional', [tinted('#000091', ' fff '), tinted('E1000F', '')], [{ text: 'x', label: '', fg: '#000091', bg: '#fff' }, { text: 'x', label: '', fg: '#E1000F' }]);
eq('anything else is ignored', [tinted('red', '#12345'), tinted('"/><script>', 'url(x)'), tinted(null, undefined)].map((x) => [x.fg, x.bg]), [[undefined, undefined], [undefined, undefined], [undefined, undefined]]);
eq('a pair too faint to scan keeps the block colours', [tinted('', '#000091'), tinted('ffff00', ''), tinted('#fff', '#fff')].map((x) => [x.fg, x.bg]), [[undefined, undefined], [undefined, undefined], [undefined, undefined]]);
eq('a light code on a dark ground stays', tinted('#ffffff', '#000091'), { text: 'x', label: '', fg: '#ffffff', bg: '#000091' });
const viaRef = (cell) => Q.qrItems({ table: 'T', column: 'U', fgColumn: 'F' }, { columns: () => [{ id: 'U', type: 'Text' }, { id: 'F', type: 'Ref:C', refLabels: { 123: '#18753c' } }], records: () => [{ id: 1, U: 'x', F: cell }] }).items[0].fg;
eq('a reference gives the colour it shows, never its row number', [viaRef(123), viaRef(145), viaRef(0)], ['#18753c', undefined, undefined]);
eq('the guess finds the links and their names', Q.guessQrColumns(cols.slice(0, 3), rows), { column: 'Url', labelColumn: 'Nom' });

// Files: names that stay apart, in a ZIP an unzip tool accepts (layout checked by hand with unzip -t).
eq('two codes of one name get two files', Q.uniqueNames(['Accueil', 'accueil', 'a/b', '']), ['Accueil.png', 'accueil (2).png', 'a b.png', 'qr-code.png']);
eq('CRC-32 check value', Z.crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
const zip = Buffer.concat(Z.zipParts([{ name: 'é.png', bytes: new Uint8Array([1, 2, 3]) }, { name: 'b.png', bytes: new Uint8Array([4]) }]));
const end = zip.length - 22, dir = zip.readUInt32LE(end + 16);
eq('the directory is where the end record says', [zip.readUInt16LE(end + 10), zip.readUInt32LE(dir), dir + zip.readUInt32LE(end + 12)], [2, 0x02014b50, end]);

// Long links: the most a level holds is what ISO 18004 prints for version 20 (97 modules), and one byte more is refused.
const { encodeQR } = await import(R('src/qr/encoder.js'));
for (const [level, most] of Object.entries({ L: 858, M: 666, Q: 482, H: 382 })) {
  let refused = false;
  try { encodeQR('a'.repeat(most + 1), level); } catch { refused = true; }
  eq(`level ${level} holds ${most} bytes`, [encodeQR('a'.repeat(most), level).size, refused], [97, true]);
}

// A printout repeating over the same table prints that row's code; over another, the set stays whole.
const block = { id: 'q', type: 'qrcode', config: { mode: 'data', table: 'Liens', column: 'Url' } };
P.setRepeat({ table: 'Liens' });
eq('repeat: this row only', Q.qrItems(P.bindBlockToRow(block, rows[2], cols).config, provider).items.map((x) => x.text), ['https://c.fr']);
P.setRepeat({ table: 'Autre' });
eq('repeat over another table: untouched', P.bindBlockToRow(block, { id: 3 }, []).config.rowId, undefined);
P.setRepeat({ table: null });

console.log(`qrcode-column: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
