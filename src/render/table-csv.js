// A table block's rows as a CSV file for spreadsheet programs.
//
// Written the way the document's readers' spreadsheets read it: where the decimal sign is a comma
// (French, German), fields are separated by ";" and numbers keep the comma. A byte order mark makes
// them read accents correctly.

import { el, formatCellValue, numberSymbols, isFiniteNum } from '../util.js';

const NUMERIC = /^(Numeric|Int|Currency)/i;

// A cell starting with = + - @ is read as a formula by a spreadsheet, and a formula can send data
// elsewhere, so it gets a leading apostrophe. Plain numbers and phone numbers stay as they are.
function guard(s) {
  return /^[=+\-@\t\r]/.test(s) && !/^[+-]?[\d\s.,()/-]*$/.test(s) ? "'" + s : s;
}

/**
 * One cell's text. A number column gives the number alone, without currency symbols or thousands
 * separators, so the spreadsheet reads it as a number (a percentage keeps its %). Everything else
 * is what the table shows.
 */
export function csvValue(value, col, decimal = '.') {
  if (NUMERIC.test(col?.type || '') && value !== '' && value != null && isFiniteNum(value)) {
    const percent = col?.widgetOptions?.numMode === 'percent';
    // 0.2567 × 100 is 25.669999999999998 in floating point
    const n = percent ? Number((Number(value) * 100).toPrecision(12)) : Number(value);
    return String(n).replace('.', decimal) + (percent ? '%' : '');
  }
  return guard(formatCellValue(value, col));
}

/** Header row and one line per row, in the columns and order given. */
export function tableCsv(cols, rows, locale) {
  const { decimal } = numberSymbols(locale);
  const sep = decimal === ',' ? ';' : ',';
  const quote = (s) => (s.includes(sep) || /["\r\n]|^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s);
  const line = (fields) => fields.map(quote).join(sep);
  const head = line(cols.map((c) => guard(String(c.label ?? c.id))));
  const body = rows.map((r) => line(cols.map((c) => csvValue(r[c.id], c, decimal))));
  return '\uFEFF' + [head, ...body].join('\r\n') + '\r\n';
}

/** The block's title as a file name, without the characters file systems refuse. */
export const csvName = (title) => (String(title || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
  .replace(/\s+/g, ' ').trim().slice(0, 80) || 'table') + '.csv';

export function downloadCsv(title, cols, rows) {
  const url = URL.createObjectURL(new Blob([tableCsv(cols, rows)], { type: 'text/csv;charset=utf-8' }));
  const a = el('a', { download: csvName(title) });
  a.href = url;   // set here, so a filter on el()'s link addresses cannot drop the blob: one
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
