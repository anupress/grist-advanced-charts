// The square codes, QR and DataMatrix, as the QR code block and the label designer draw them.

import { encodeQR } from './encoder.js';
import { encodeDataMatrix } from '../barcode/datamatrix.js';

export const LEVELS = ['H', 'Q', 'M', 'L'];

/**
 * { size, modules, quiet }: the dots, and how many dots of empty margin a scanner needs around them.
 * A QR code takes the chosen error correction, or the highest one the text still fits in; `only`: the
 * chosen one or none. A DataMatrix code has no levels.
 */
export function squareCode(text, kind, level = 'M', only = false) {
  if (kind === 'dm') return { ...encodeDataMatrix(text), quiet: 2 };
  let error;
  for (const l of only ? [level] : LEVELS.slice(LEVELS.indexOf(level))) {
    try { return { ...encodeQR(text, l), quiet: 4 }; } catch (e) { error = e; }
  }
  throw error;
}
