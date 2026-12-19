// How a figure is written: as a percentage when its Grist column is one, or the block's usual way.

import { formatCellValue, fmtNumber } from './util.js';

/** Does this figure read as a percentage? Its column does in Grist, and it is not a count. */
export const isPercent = (col, agg) => /^(Numeric|Int)/i.test(String(col?.type || '')) && col.widgetOptions?.numMode === 'percent' && !/^count/.test(agg || '');

/** `plain` writes it when the column does not say how. */
export function fmtValue(v, { col, agg } = {}, plain = (n) => fmtNumber(n)) {
  return isPercent(col, agg) && v != null && Number.isFinite(Number(v)) ? formatCellValue(Number(v), col) : plain(v);
}
