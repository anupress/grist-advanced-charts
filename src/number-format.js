// How a figure is written: by the block's own pattern, as a percentage when its Grist column is one,
// or the block's usual way.

import { docLocale, docCurrency, formatCellValue, fmtNumber, pctText } from './util.js';

// ---- Patterns ----------------------------------------------------------------------------------
// The number formats of a spreadsheet: 0 # ? , . % "text" \x, a comma
// after the digits for each division by 1,000, and up to three sections, positive;negative;zero, or
// with a condition, [>=1000000]0.0,,"M";[>=1000]0.0,"K";0. They are written the English way and
// shown with the document's own separators. No dates, colours, fractions or exponents.

const compiled = new Map();

function compileSection(src) {
  let rest = src, test = null;
  const cond = /^\[(<=|>=|<>|<|>|=)\s*(-?\d+(?:\.\d+)?)\]/.exec(rest);
  if (cond) { test = { op: cond[1], n: Number(cond[2]) }; rest = rest.slice(cond[0].length); }
  const out = { test, before: '', after: '', num: null, scale: 1 };
  const put = (s) => { if (out.num) out.after += s; else out.before += s; };
  for (let i = 0; i < rest.length;) {
    const ch = rest[i];
    if (ch === '"') {
      const end = rest.indexOf('"', i + 1);
      if (end < 0) return null;
      put(rest.slice(i + 1, end)); i = end + 1;
    } else if (ch === '\\') {
      if (i + 1 >= rest.length) return null;
      put(rest[i + 1]); i += 2;
    } else if (/[0#?.,]/.test(ch)) {
      // Thousands may be parted by a space, # ##0, as they are written in French.
      const typed = /^(?:[0#?.,]|[ \u00a0\u202f](?=[0#?]{3}(?![0#?])))+/.exec(rest.slice(i))[0];
      const run = typed.replace(/[^0#?.,]/g, ',');
      const m = /^([0#?][0#?,]*?|)(,*)(?:\.([0#?]*))?(,*)$/.exec(run);
      // 0,00 is a decimal comma: read as thousands it would write 5 as 005.
      if (out.num || !m || !/[0#?]/.test(run) || /0,[0#?]{1,2}$/.test(m[1])) return null;
      const int = m[1].replace(/,/g, ''), frac = m[3] || '';
      if (int.length > 20 || frac.length > 20) return null;
      out.num = { useGrouping: m[1].includes(','), minimumIntegerDigits: Math.max(1, int.replace(/[^0]/g, '').length),
        minimumFractionDigits: frac.replace(/[^0]/g, '').length, maximumFractionDigits: frac.length };
      out.scale /= 1000 ** (m[2].length + m[4].length);
      i += typed.length;
    } else if (ch === '%') {
      out.scale *= 100;
      // Straight after the digits, the locale says how the sign stands: 25.7% but 25,7 %.
      put(out.num && !out.after ? pctText('') : '%'); i++;
    } else if (/[[\]*_@]/.test(ch) || /^E[+-]/i.test(rest.slice(i))) return null;
    else { put(ch); i++; }
  }
  return out;
}

/** The sections of a pattern, or null when it cannot be read. */
function compile(pattern) {
  const key = docLocale() + '\n' + pattern;
  if (compiled.has(key)) return compiled.get(key);
  // Semicolons part the sections, except inside quotes or after a backslash.
  const parts = (String(pattern).match(/"[^"]*"?|\\.?|[^"\\]/g) || []).reduce((list, t) => {
    if (t === ';') list.push(''); else list[list.length - 1] += t;
    return list;
  }, ['']);
  const sections = parts.map(compileSection);
  const good = parts.length <= 3 && sections.every(Boolean) && sections.some((s) => s.num) && (parts.length === 1 || parts[0] !== '');
  compiled.set(key, good ? sections : null);
  return compiled.get(key);
}
export const validPattern = (pattern) => !!compile(pattern);

const holds = (n, { op, n: x }) => ({ '<': n < x, '>': n > x, '=': n === x, '<=': n <= x, '>=': n >= x, '<>': n !== x })[op];

/** A number written by a pattern, or null when the pattern cannot be read. */
export function formatPattern(value, pattern) {
  const sections = compile(pattern);
  if (!sections) return null;
  const n = value == null || value === '' ? NaN : Number(value);
  if (!Number.isFinite(n)) return fmtNumber(value);
  const conditional = sections.some((s) => s.test);
  // With conditions, the last section without one takes the rest.
  const s = conditional ? sections.find((x) => !x.test || holds(n, x.test)) : (n < 0 && sections[1]) || (n === 0 && sections[2]) || sections[0];
  if (!s) return fmtNumber(n);
  if (!s.num) return s.before;
  // 0.285 * 100 is 28.499999999999996: the float noise goes before the rounding.
  const size = Number((Math.abs(n) * s.scale).toPrecision(15));
  // The negative section says how a negative looks, (1,234); anywhere else it keeps its sign.
  const minus = n < 0 && (conditional || s !== sections[1]) && Number(size.toFixed(s.num.maximumFractionDigits)) !== 0;
  return (minus ? '-' : '') + s.before + size.toLocaleString(docLocale(), s.num) + s.after;
}

/** Ready-made patterns for the editor, with the document's currency and its words for K and M. */
export function patternPresets() {
  const parts = (opts, n) => { try { return new Intl.NumberFormat(docLocale(), opts).formatToParts(n); } catch { return []; } };
  const unit = (n, short) => {
    const p = parts({ notation: 'compact' }, n), at = p.findIndex((x) => x.type === 'compact');
    return at < 0 ? short : (p[at - 1]?.type === 'literal' ? p[at - 1].value : '') + p[at].value;
  };
  const money = parts({ style: 'currency', currency: docCurrency() || 'EUR' }, 1);
  const at = money.findIndex((x) => x.type === 'currency'), sign = money[at]?.value || '€';
  return {
    percent: '0.0%', whole: '#,##0', decimals: '#,##0.00',
    currency: at > 0 ? `#,##0.00" ${sign}"` : `"${sign}"#,##0.00`,
    thousands: `#,##0.0,"${unit(1e3, 'K')}"`, millions: `#,##0.0,,"${unit(1e6, 'M')}"`,
  };
}

// ---- A block's figure --------------------------------------------------------------------------

/** Does this figure read as a percentage? Its column does in Grist, and it is not a count. */
export const isPercent = (col, agg) => /^(Numeric|Int)/i.test(String(col?.type || '')) && col.widgetOptions?.numMode === 'percent' && !/^count/.test(agg || '');

/** `plain` writes it when neither the block nor the column says how. */
export function fmtValue(v, { col, agg, pattern } = {}, plain = (n) => fmtNumber(n)) {
  const own = pattern ? formatPattern(v, pattern) : null;
  if (own != null) return own;
  return isPercent(col, agg) && v != null && Number.isFinite(Number(v)) ? formatCellValue(Number(v), col) : plain(v);
}
