// DataMatrix ECC 200 (ISO/IEC 16022), the square kind, 10 to 132 dots a side: the small code on parts,
// medicine packs and rating plates.
//
// A text becomes a row of numbers from 0 to 255 ("codewords"), Reed-Solomon error correction is added,
// and the bits of each codeword are laid out in the little L-shaped groups the standard prescribes. There
// is no level to choose: every size carries its own share of error correction.
//
// Checked by reading several hundred codes back with ZXing (tests/datamatrix.test.mjs holds a few of them).

import { tr } from '../i18n.js';

// dots a side, data areas a side, codewords for data, codewords for correction, blocks they are split into
const SIZES = [
  [10, 1, 3, 5, 1], [12, 1, 5, 7, 1], [14, 1, 8, 10, 1], [16, 1, 12, 12, 1], [18, 1, 18, 14, 1], [20, 1, 22, 18, 1],
  [22, 1, 30, 20, 1], [24, 1, 36, 24, 1], [26, 1, 44, 28, 1], [32, 2, 62, 36, 1], [36, 2, 86, 42, 1], [40, 2, 114, 48, 1],
  [44, 2, 144, 56, 1], [48, 2, 174, 68, 1], [52, 2, 204, 84, 2], [64, 4, 280, 112, 2], [72, 4, 368, 144, 4], [80, 4, 456, 192, 4],
  [88, 4, 576, 224, 4], [96, 4, 696, 272, 4], [104, 4, 816, 336, 6], [120, 6, 1050, 408, 6], [132, 6, 1304, 496, 8],
];
const MOST = SIZES[SIZES.length - 1][2];

const PAD = 129, UNLATCH = 254, CAPITALS = 230, SMALL = 239, BYTES = 231, ECI = 241;

// ---- the text as codewords ------------------------------------------------------------------------------

// Two digits in one codeword, any other character in one.
function single(text) {
  const out = [];
  for (let i = 0; i < text.length; i++) {
    const pair = /^\d\d/.exec(text.slice(i, i + 2));
    if (pair) { out.push(130 + Number(pair[0])); i++; } else out.push(text.charCodeAt(i) + 1);
  }
  return out;
}

// Three characters in two codewords, for a text that is mostly capitals and digits, or mostly small letters
// and digits. Other characters count double.
const SIGNS = '!"#$%&\'()*+,-./:;<=>?@[\\]^_';
function valuesOf(ch, capitals) {
  if (ch === ' ') return [3];
  if (ch >= '0' && ch <= '9') return [4 + Number(ch)];
  const main = capitals ? 'A' : 'a', other = capitals ? 'a' : 'A', code = ch.charCodeAt(0);
  const nth = (first) => code - first.charCodeAt(0);
  if (nth(main) >= 0 && nth(main) < 26) return [14 + nth(main)];
  if (code < 32) return [0, code];
  if (SIGNS.includes(ch)) return [1, SIGNS.indexOf(ch)];
  return [2, ch === '`' ? 0 : nth(other) >= 0 && nth(other) < 26 ? 1 + nth(other) : code - 96];   // { | } ~ and delete
}
function packed(text, capitals) {
  const out = [capitals ? CAPITALS : SMALL];
  let values = [], good = 1, rest = 0;   // up to where whole characters fill whole pairs of codewords
  for (let i = 0; i < text.length; i++) {
    values.push(...valuesOf(text[i], capitals));
    while (values.length >= 3) {
      const [a, b, c] = values.splice(0, 3), n = 1600 * a + 40 * b + c + 1;
      out.push(n >> 8, n & 255);
    }
    if (!values.length) { good = out.length; rest = i + 1; }
  }
  return { codewords: [...out.slice(0, good), UNLATCH, ...single(text.slice(rest))], ends: rest === text.length };
}

// A text with a letter such as ü or Ж goes in as UTF-8, and the code says so. The older way for ü and é says
// nothing, and a phone then guesses: ZXing took some German words for Japanese.
function utf8(text) {
  const bytes = [...new TextEncoder().encode(text)], out = [ECI, 27, BYTES];
  const scrambled = (v) => { const n = v + ((149 * (out.length + 1)) % 255) + 1; out.push(n > 255 ? n - 256 : n); };
  if (bytes.length > 249) scrambled(Math.floor(bytes.length / 250) + 249);
  scrambled(bytes.length > 249 ? bytes.length % 250 : bytes.length);
  bytes.forEach(scrambled);
  return out;
}

/** The codewords of a text, filled up to the size they need: { size: a row of SIZES, data }. */
function dataOf(text) {
  const plain = /^[\x00-\x7f]*$/.test(text);
  let data = plain ? single(text) : utf8(text);
  for (const capitals of plain ? [true, false] : []) {
    const { codewords, ends } = packed(text, capitals);
    // The switch back at the very end is left out where the code is full without it, and a code with room
    // for just this one codeword reads the filling there.
    if (ends && SIZES.some((s) => s[2] === codewords.length - 1 || s[2] === codewords.length)) codewords.pop();
    if (codewords.length < data.length) data = codewords;
  }
  const size = SIZES.find((s) => s[2] >= data.length);
  if (!size) throw new Error(tr('Too much text for a DataMatrix code (max ~{max} characters).', { max: MOST }));
  if (data.length < size[2]) data = [...data, PAD];
  while (data.length < size[2]) { const n = PAD + ((149 * (data.length + 1)) % 253) + 1; data.push(n > 254 ? n - 254 : n); }
  return { size, data };
}

// ---- error correction -----------------------------------------------------------------------------------

const EXP = [], LOG = [];
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x *= 2; if (x > 255) x ^= 0x12d; }
const times = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

function correction(block, count) {
  let poly = [1];
  for (let i = 1; i <= count; i++) poly = [...poly, 0].map((v, k) => v ^ (k ? times(poly[k - 1], EXP[i]) : 0));
  const rest = new Array(count).fill(0);
  for (const v of block) {
    const lead = v ^ rest.shift();
    rest.push(0);
    if (lead) rest.forEach((_, k) => { rest[k] ^= times(poly[k + 1], lead); });
  }
  return rest;
}

/** Data and correction, the blocks shuffled into each other: what the dots hold. For the test too. */
export function codewordsOf(text) {
  const { size, data } = dataOf(text), [, , , extra, blocks] = size;
  const all = [...data];
  for (let b = 0; b < blocks; b++) {
    correction(data.filter((_, i) => i % blocks === b), extra / blocks).forEach((v, k) => { all[data.length + b + k * blocks] = v; });
  }
  return { size, all };
}

// ---- where each bit goes --------------------------------------------------------------------------------

// The eight bits of a codeword against its last dot, and the four ways a codeword is split at the corners.
const SHAPE = [[-2, -2], [-2, -1], [-1, -2], [-1, -1], [-1, 0], [0, -2], [0, -1], [0, 0]];
function corners(n) {
  const e = n - 1;
  return [
    [[e, 0], [e, 1], [e, 2], [0, n - 2], [0, e], [1, e], [2, e], [3, e]],
    [[n - 3, 0], [n - 2, 0], [e, 0], [0, n - 4], [0, n - 3], [0, n - 2], [0, e], [1, e]],
    [[n - 3, 0], [n - 2, 0], [e, 0], [0, n - 2], [0, e], [1, e], [2, e], [3, e]],
    [[e, 0], [e, e], [0, n - 3], [0, n - 2], [0, e], [1, n - 3], [1, n - 2], [1, e]],
  ];
}

// Walks the area in diagonals, up and down again, as the standard describes it.
function dotsOf(all, n) {
  const dots = Array.from({ length: n }, () => new Array(n).fill(null)), corner = corners(n);
  let word = 0;
  const put = (places) => { places.forEach(([r, c], bit) => { dots[r][c] = !!((all[word] >> (7 - bit)) & 1); }); word++; };
  const shape = (r, c) => put(SHAPE.map(([dr, dc]) => {
    let y = r + dr, x = c + dc;
    if (y < 0) { y += n; x += 4 - ((n + 4) % 8); }
    if (x < 0) { x += n; y += 4 - ((n + 4) % 8); }
    return [y, x];
  }));
  let r = 4, c = 0;
  do {
    if (r === n && c === 0) put(corner[0]);
    if (r === n - 2 && c === 0 && n % 4) put(corner[1]);
    if (r === n - 2 && c === 0 && n % 8 === 4) put(corner[2]);
    if (r === n + 4 && c === 2 && !(n % 8)) put(corner[3]);
    do { if (r < n && c >= 0 && dots[r][c] === null) shape(r, c); r -= 2; c += 2; } while (r >= 0 && c < n);
    r += 1; c += 3;
    do { if (r >= 0 && c < n && dots[r][c] === null) shape(r, c); r += 2; c -= 2; } while (r < n && c >= 0);
    r += 3; c += 1;
  } while (r < n || c < n);
  if (dots[n - 1][n - 1] === null) { dots[n - 1][n - 1] = dots[n - 2][n - 2] = true; }   // a corner some sizes leave over
  return dots;
}

/**
 * Encode `text` as a DataMatrix code.
 * @returns {{ size: number, modules: boolean[][] }} a size x size grid, true = dark, as encodeQR gives it.
 * @throws if the text is longer than the largest size holds.
 */
export function encodeDataMatrix(text) {
  const { size: [side, areas], all } = codewordsOf(text);
  const area = side / areas, inner = area - 2, dots = dotsOf(all, inner * areas);
  const modules = Array.from({ length: side }, (_, y) => Array.from({ length: side }, (_, x) => {
    const r = y % area, c = x % area;
    // Every area has a solid line on the left and at the bottom, and dots in turn at the top and on the right.
    if (c === 0 || r === area - 1) return true;
    if (r === 0) return c % 2 === 0;
    if (c === area - 1) return r % 2 === 1;
    return !!dots[Math.floor(y / area) * inner + r - 1][Math.floor(x / area) * inner + c - 1];
  }));
  return { size: side, modules };
}
