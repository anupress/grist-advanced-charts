// Minimal, dependency-free QR Code encoder (ISO/IEC 18004). Byte mode only, versions 1-20, all
// four error-correction levels. Runs entirely client-side — nothing about a generated code is
// sent anywhere, matching this app's "zero third-party network calls" privacy claim.
//
// Capped at version 20 (the spec goes to 40): 858 bytes at level L and 382 at H, which holds any
// realistic link, and beyond that a code has so many modules
// that a phone struggles with it at the sizes used here. Every version and level was read back with
// a real decoder. Longer input throws a clear error instead of producing something that won't scan.

import { tr } from '../i18n.js';

// ---- GF(256) arithmetic (primitive polynomial 0x11D, generator 2) ----
const GF_EXP = new Array(512);
const GF_LOG = new Array(256);
(function initGF() {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();
const gfMul = (a, b) => (a === 0 || b === 0) ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];

function polyMul(a, b) {
  const result = new Array(a.length + b.length - 1).fill(0);
  for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) result[i + j] ^= gfMul(a[i], b[j]);
  return result;
}
// Generator polynomial of the given degree, coefficients highest-degree-first, leading coeff 1.
function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) poly = polyMul(poly, [1, GF_EXP[i]]);
  return poly;
}
// Reed-Solomon EC codewords for one block of data codewords.
function rsEncodeBlock(data, ecCount) {
  const generator = rsGeneratorPoly(ecCount);
  const msg = data.concat(new Array(ecCount).fill(0));
  for (let i = 0; i < data.length; i++) {
    const coef = msg[i];
    if (coef === 0) continue;
    for (let j = 0; j < generator.length; j++) msg[i + j] ^= gfMul(generator[j], coef);
  }
  return msg.slice(data.length);
}

// ---- Per-version/level block structure (ISO 18004 Table 9, versions 1-20) ----
// Index 0 is version 1. How many data codewords each block takes follows from these two and from
// the room the version has, so it is worked out rather than typed in.
const MAX_VERSION = 20;
const EC_PER_BLOCK = {
  L: [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28],
  M: [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26],
  Q: [13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30],
  H: [17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28],
};
const BLOCK_COUNT = {
  L: [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8],
  M: [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16],
  Q: [1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20],
  H: [1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25],
};
// Centre coordinates of the alignment patterns, the same list for rows and columns.
function alignmentPositions(version) {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2, last = 4 * version + 10;
  const step = Math.ceil((last - 6) / (count - 1) / 2) * 2;
  return [6, ...Array.from({ length: count - 1 }, (_, i) => last - step * (count - 2 - i))];
}
// Codewords a version holds: its modules less the function patterns, format and version strips.
function rawCodewords(version) {
  const size = 17 + 4 * version, a = alignmentPositions(version).length;
  let modules = size * size - 3 * 64 - 2 * (size - 16) - 31;
  if (a) modules -= (a * a - 3) * 25 - 2 * (a - 2) * 5;   // those on a timing line share 5 modules with it
  if (version >= 7) modules -= 36;
  return modules >> 3;
}
// ec = EC codewords per block. groups = [[blockCount, dataCodewordsPerBlock], ...]: when the room
// does not divide evenly, the last blocks take one data codeword more.
function blockLayout(version, level) {
  const ec = EC_PER_BLOCK[level][version - 1], blocks = BLOCK_COUNT[level][version - 1];
  const raw = rawCodewords(version), long = raw % blocks, data = Math.floor(raw / blocks) - ec;
  return { ec, groups: [[blocks - long, data], [long, data + 1]].filter(([n]) => n) };
}
const FORMAT_BITS_BY_LEVEL = { L: 0b01, M: 0b00, Q: 0b11, H: 0b10 };

function totalDataCodewords(version, level) {
  return blockLayout(version, level).groups.reduce((s, [n, len]) => s + n * len, 0);
}

// ---- Byte-mode data encoding + padding ----
function buildDataCodewords(bytes, version, level) {
  const capacityBits = totalDataCodewords(version, level) * 8;
  const bits = [];
  const pushBits = (value, len) => { for (let i = len - 1; i >= 0; i--) bits.push((value >> i) & 1); };
  pushBits(0b0100, 4); // byte-mode indicator
  pushBits(bytes.length, version <= 9 ? 8 : 16); // char-count indicator
  for (const b of bytes) pushBits(b, 8);

  if (bits.length > capacityBits) return null; // caller decides how to report "too long"

  for (let i = 0; i < 4 && bits.length < capacityBits; i++) bits.push(0); // terminator
  while (bits.length % 8 !== 0) bits.push(0); // byte-align
  const codewords = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
    codewords.push(byte);
  }
  const padBytes = [0xec, 0x11];
  let p = 0;
  while (codewords.length < capacityBits / 8) codewords.push(padBytes[p++ % 2]);
  return codewords;
}

// Split into blocks, RS-encode each, then interleave data codewords and EC codewords separately.
function buildFinalCodewords(dataCodewords, version, level) {
  const { ec, groups } = blockLayout(version, level);
  const blocks = [];
  let offset = 0;
  for (const [count, len] of groups) {
    for (let i = 0; i < count; i++) {
      const data = dataCodewords.slice(offset, offset + len);
      offset += len;
      blocks.push({ data, ec: rsEncodeBlock(data, ec) });
    }
  }
  const result = [];
  const maxDataLen = Math.max(...blocks.map((b) => b.data.length));
  for (let i = 0; i < maxDataLen; i++) for (const b of blocks) if (i < b.data.length) result.push(b.data[i]);
  for (let i = 0; i < ec; i++) for (const b of blocks) result.push(b.ec[i]);
  return result;
}

// ---- Matrix construction ----
function createMatrix(version) {
  const size = 17 + 4 * version;
  return {
    size,
    modules: Array.from({ length: size }, () => new Array(size).fill(false)),
    reserved: Array.from({ length: size }, () => new Array(size).fill(false)),
  };
}
function isFinderDark(r, c) {
  if (r < 0 || r > 6 || c < 0 || c > 6) return false; // 1-module separator ring
  if (r === 0 || r === 6 || c === 0 || c === 6) return true; // outer 7x7 ring
  if (r === 1 || r === 5 || c === 1 || c === 5) return false; // white ring
  return true; // inner 3x3
}
function placeFinderPattern(m, topRow, topCol) {
  for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
    const rr = topRow + r, cc = topCol + c;
    if (rr < 0 || rr >= m.size || cc < 0 || cc >= m.size) continue;
    m.modules[rr][cc] = isFinderDark(r, c);
    m.reserved[rr][cc] = true;
  }
}
function placeAlignmentPattern(m, row, col) {
  for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) {
    const dark = Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0);
    m.modules[row + r][col + c] = dark;
    m.reserved[row + r][col + c] = true;
  }
}
function placeFunctionPatterns(m, version) {
  placeFinderPattern(m, 0, 0);
  placeFinderPattern(m, 0, m.size - 7);
  placeFinderPattern(m, m.size - 7, 0);
  for (let i = 8; i < m.size - 8; i++) {
    const dark = i % 2 === 0;
    m.modules[6][i] = dark; m.reserved[6][i] = true;
    m.modules[i][6] = dark; m.reserved[i][6] = true;
  }
  const at = alignmentPositions(version), end = at[at.length - 1];
  for (const r of at) for (const c of at) {
    if ((r === 6 && c === 6) || (r === 6 && c === end) || (r === end && c === 6)) continue;   // a finder is there
    placeAlignmentPattern(m, r, c);
  }
  if (version >= 7) placeVersionInfo(m, version);
  const dm = 4 * version + 9;
  m.modules[dm][8] = true; m.reserved[dm][8] = true; // fixed dark module
  // Reserve (but don't fill yet — filled once the mask is chosen) the format-info strips.
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) { m.reserved[8][i] = true; m.reserved[i][8] = true; }
  }
  for (let i = 0; i < 8; i++) {
    m.reserved[8][m.size - 1 - i] = true;
    m.reserved[m.size - 1 - i][8] = true;
  }
}

// The version number, BCH(18,6) coded with generator 0x1F25, beside two of the finders.
function placeVersionInfo(m, version) {
  let rem = version << 12;
  for (let i = 17; i >= 12; i--) if ((rem >> i) & 1) rem ^= 0x1f25 << (i - 12);
  const bits = (version << 12) | rem;
  for (let i = 0; i < 18; i++) {
    const a = m.size - 11 + (i % 3), b = Math.floor(i / 3), dark = !!((bits >> i) & 1);
    m.modules[a][b] = dark; m.reserved[a][b] = true;
    m.modules[b][a] = dark; m.reserved[b][a] = true;
  }
}

// BCH(15,5) error correction for the 15-bit format string, generator 0x537, XOR mask 0x5412.
function formatBits(level, maskId) {
  const data = (FORMAT_BITS_BY_LEVEL[level] << 3) | maskId; // 5 bits
  let rem = data << 10;
  for (let i = 14; i >= 10; i--) if ((rem >> i) & 1) rem ^= 0x537 << (i - 10);
  return ((data << 10) | rem) ^ 0x5412;
}
function placeFormatInfo(m, level, maskId) {
  const f = formatBits(level, maskId); // 15 bits, f's bit 14 is the MSB
  const bit = (i) => (f >> i) & 1;
  // Copy A: row 8 columns 0-5,7,8 (bits 14..7), then column 8 rows 7,5,4,3,2,1,0 (bits 6..0).
  const copyA = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
  for (let i = 0; i < 15; i++) { const [r, c] = copyA[i]; m.modules[r][c] = !!bit(14 - i); }
  // Copy B: column 8 rows size-1..size-7 (bits 14..8), then row 8 columns size-8..size-1 (bits 7..0).
  const copyB = [];
  for (let i = 0; i < 7; i++) copyB.push([m.size - 1 - i, 8]);
  for (let i = 0; i < 8; i++) copyB.push([8, m.size - 8 + i]);
  for (let i = 0; i < 15; i++) { const [r, c] = copyB[i]; m.modules[r][c] = !!bit(14 - i); }
}

const MASK_FNS = [
  (r, c) => (r + c) % 2 === 0,
  (r, c) => r % 2 === 0,
  (r, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (((r / 2) | 0) + ((c / 3) | 0)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

function placeData(m, codewords) {
  const bits = [];
  for (const cw of codewords) for (let i = 7; i >= 0; i--) bits.push((cw >> i) & 1);
  let bitIndex = 0, dir = -1, row = m.size - 1;
  for (let colPair = m.size - 1; colPair > 0; colPair -= 2) {
    if (colPair === 6) colPair--;
    // eslint-disable-next-line no-constant-condition
    while (true) {
      for (const col of [colPair, colPair - 1]) {
        if (!m.reserved[row][col]) { m.modules[row][col] = !!(bitIndex < bits.length ? bits[bitIndex] : 0); bitIndex++; }
      }
      row += dir;
      if (row < 0 || row >= m.size) { row -= dir; dir = -dir; break; }
    }
  }
}
function applyMask(m, maskId) {
  const fn = MASK_FNS[maskId];
  for (let r = 0; r < m.size; r++) for (let c = 0; c < m.size; c++) {
    if (!m.reserved[r][c] && fn(r, c)) m.modules[r][c] = !m.modules[r][c];
  }
}

// Penalty rules 1 (runs), 2 (2x2 blocks) and 4 (dark/light balance) — a deliberately simplified
// version of ISO 18004's four-rule scoring (rule 3, the finder-pattern-lookalike detector, is
// skipped). This only affects *which* of the 8 equally-valid masks looks least noisy — every
// mask, correctly declared via the format bits, produces a fully scannable code regardless.
function penaltyScore(m) {
  let score = 0;
  const run = (getVal, len) => {
    let count = 1;
    for (let i = 1; i < len; i++) {
      if (getVal(i) === getVal(i - 1)) { count++; if (count === 5) score += 3; else if (count > 5) score += 1; }
      else count = 1;
    }
  };
  for (let r = 0; r < m.size; r++) run((c) => m.modules[r][c], m.size);
  for (let c = 0; c < m.size; c++) run((r) => m.modules[r][c], m.size);
  for (let r = 0; r < m.size - 1; r++) for (let c = 0; c < m.size - 1; c++) {
    const v = m.modules[r][c];
    if (m.modules[r][c + 1] === v && m.modules[r + 1][c] === v && m.modules[r + 1][c + 1] === v) score += 3;
  }
  let dark = 0;
  for (let r = 0; r < m.size; r++) for (let c = 0; c < m.size; c++) if (m.modules[r][c]) dark++;
  const pct = (dark * 100) / (m.size * m.size);
  score += Math.floor(Math.abs(pct - 50) / 5) * 10;
  return score;
}

/**
 * Encode `text` (a string, UTF-8 encoded) as a QR code.
 * @param {string} text
 * @param {'L'|'M'|'Q'|'H'} level error-correction level (default 'M')
 * @returns {{ size: number, modules: boolean[][] }} a size x size grid, true = dark module.
 * @throws if text doesn't fit within the supported version range (1-20) at the given level.
 */
export function encodeQR(text, level = 'M') {
  const bytes = [...new TextEncoder().encode(text)];
  let version = null, dataCodewords = null;
  for (let v = 1; v <= MAX_VERSION; v++) {
    const codewords = buildDataCodewords(bytes, v, level);
    if (codewords) { version = v; dataCodewords = codewords; break; }
  }
  if (version === null) {
    const maxBytes = Math.floor((totalDataCodewords(MAX_VERSION, level) * 8 - 20) / 8);
    throw new Error(tr('Too much text for a QR code (max ~{max} characters at this error-correction level).', { max: maxBytes }));
  }

  const finalCodewords = buildFinalCodewords(dataCodewords, version, level);
  let best = null;
  for (let maskId = 0; maskId < 8; maskId++) {
    const m = createMatrix(version);
    placeFunctionPatterns(m, version);
    placeData(m, finalCodewords);
    applyMask(m, maskId);
    placeFormatInfo(m, level, maskId);
    const score = penaltyScore(m);
    if (!best || score < best.score) best = { m, score };
  }
  return { size: best.m.size, modules: best.m.modules };
}
