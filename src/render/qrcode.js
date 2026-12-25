// QR Code block, which draws DataMatrix codes too (config.code 'dm'): renders the encoder's module matrix
// as a single compact SVG path (one "MhVh-1z" per dark module — far lighter than one <rect> per module for
// larger codes). Everything happens client-side; see qr/encoder.js and barcode/datamatrix.js for the sizes
// they cover and the correctness testing that went into them.

import { el, fromHTML, formatCellValue, isStructuredType, fileName, saveBlob, toast } from '../util.js';
import { squareCode, LEVELS } from '../qr/codes.js';
import { icon } from '../assets/icons.js';
import { zipParts } from '../zip.js';

import { tr, trn } from '../i18n.js';
import { contrastRatio } from '../theme/apply.js';
function buildSvg({ size: modCount, modules, quiet }, pixelSize, fg, bg, label) {
  const total = modCount + quiet * 2;
  let path = '';
  for (let r = 0; r < modCount; r++) for (let c = 0; c < modCount; c++) {
    if (modules[r][c]) path += `M${c + quiet},${r + quiet}h1v1h-1z`;
  }
  const esc = (s) => String(s).replace(/"/g, '&quot;');
  // Unlike the icons and sparklines, this one is NOT decorative — the whole point of the block is
  // the content encoded in it, which a sighted user can reach with a phone and a screen reader
  // user otherwise cannot reach at all. role="img" plus the encoded text as the name gives them
  // the destination directly.
  return fromHTML(
    `<svg viewBox="0 0 ${total} ${total}" width="${pixelSize}" height="${pixelSize}" shape-rendering="crispEdges" ` +
    `role="img" aria-label="${esc(label)}" xmlns="http://www.w3.org/2000/svg">` +
    `<rect width="${total}" height="${total}" fill="${esc(bg)}"/><path d="${path}" fill="${esc(fg)}"/></svg>`,
  );
}

/** Most codes one block draws; the editor clamps to it. */
export const QR_MAX = 300;
export const QR_LIMIT = 60;

// What a cell puts in its code. A number is written bare: "1,234" is how it reads, not what it is.
// A Grist HyperLink cell holds "My site https://example.com", and a phone can only open the address,
// so the words before it become the name under the code.
function cellCode(value, col) {
  const type = String(col?.type || '');
  const text = (typeof value === 'number' && !isStructuredType(type) && !/^date/i.test(type)
    ? String(value) : formatCellValue(value, col)).trim();
  if (!text || col?.widgetOptions?.widget !== 'HyperLink') return { text, label: '' };
  const cut = text.search(/\S+$/);
  const url = text.slice(cut);
  return { text: /^[a-z][\w+.-]*:/i.test(url) ? url : 'https://' + url, label: text.slice(0, cut).trim() };
}

// A colour cell holds a hex code, with or without its #. Anything else leaves the block's own colour.
// A reference holds a row number, so the colour is what the page shows for it: "123" is valid hex.
function cellColor(value, col) {
  const shown = /^Ref/i.test(String(col?.type || '')) ? col.refLabels?.[value] : value;
  const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(shown ?? '').trim());
  return hex ? '#' + hex[1] : undefined;
}

// The row's colours over the block's. A pair no phone could tell apart (black on navy, yellow on
// white) keeps the block's two instead.
function rowColors(row, c, fgCol, bgCol) {
  const fg = cellColor(row[c.fgColumn], fgCol), bg = cellColor(row[c.bgColumn], bgCol);
  const ratio = fg || bg ? contrastRatio(fg || c.fg || '#000000', bg || c.bg || '#ffffff') : null;
  return ratio !== null && ratio < 2 ? {} : { fg, bg };
}

/** One code per row whose cell holds something, capped: { items: [{ text, label, fg, bg }], total }. */
export function qrItems(config, provider) {
  const c = config || {};
  const cols = provider?.columns?.(c.table) || [];
  const col = cols.find((x) => x.id === c.column);
  if (!col) return { items: [], total: 0 };
  const labelCol = cols.find((x) => x.id === c.labelColumn);
  const fgCol = cols.find((x) => x.id === c.fgColumn), bgCol = cols.find((x) => x.id === c.bgColumn);
  // rowId: a printout repeating over this same table asks for one row at a time.
  const rows = (provider.records(c.table) || []).filter((r) => c.rowId == null || r.id === c.rowId);
  const all = rows.map((row) => {
    const code = cellCode(row[col.id], col);
    return { text: code.text, label: (labelCol && formatCellValue(row[labelCol.id], labelCol)) || code.label, ...rowColors(row, c, fgCol, bgCol) };
  }).filter((x) => x.text);
  return { items: all.slice(0, Math.min(QR_MAX, Math.max(1, Number(c.limit) || QR_LIMIT))), total: all.length };
}

/** The column that holds links and the one that names them, as a first guess the author can change. */
export function guessQrColumns(cols, rows) {
  const usable = (cols || []).filter((c) => !/^Attachments/i.test(c.type));
  const isLink = (c) => c.widgetOptions?.widget === 'HyperLink' || (rows || []).slice(0, 50).some((r) => /^(https?:\/\/|www\.)\S+$/i.test(String(r[c.id] ?? '').trim()));
  const column = usable.find(isLink) || usable.find((c) => /url|link|lien/i.test(c.id)) || usable[0];
  const rest = usable.filter((c) => c !== column && !isLink(c));
  const name = rest.find((c) => /name|title|label|nom|titre|libell/i.test(c.id)) || rest.find((c) => String(c.type) === 'Text');
  return { column: column?.id || null, labelColumn: name?.id || null };
}

// The code alone, a whole number of pixels per module so every edge is sharp, about 1,000 across:
// it stays crisp on a poster. Its name goes in the file name, not in the picture.
function pngOf({ size, modules, quiet }, c) {
  const total = size + quiet * 2, px = Math.ceil(1000 / total);
  const canvas = el('canvas', { width: total * px, height: total * px });
  const g = canvas.getContext('2d');
  g.fillStyle = c.bg || '#ffffff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = c.fg || '#000000';
  modules.forEach((row, y) => row.forEach((dark, x) => { if (dark) g.fillRect((x + quiet) * px, (y + quiet) * px, px, px); }));
  return new Promise((done, fail) => canvas.toBlob((b) => {
    canvas.width = canvas.height = 0;   // give the memory back now: Safari caps the total
    if (b) done(b); else fail(new Error('canvas'));
  }, 'image/png'));
}

const plainName = (c) => (c.code === 'dm' ? 'datamatrix' : 'qr-code');   // a file whose text leaves no name

/** File names for a set: two rows may share a name, and Windows and macOS ignore case. */
export function uniqueNames(titles, plain = 'qr-code') {
  const used = new Set();
  return titles.map((t) => {
    const base = fileName(t, plain, '');
    let name = base;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} (${n})`;
    used.add(name.toLowerCase());
    return name + '.png';
  });
}

// Disabled while it works; a failure is said rather than swallowed.
function downloadButton(attrs, children, run) {
  const b = el('button', { type: 'button', ...attrs }, children);
  b.addEventListener('click', async () => {
    b.disabled = true;
    try { await run(); } catch { toast(tr('The download failed.'), 'err'); }
    b.disabled = false;
  });
  return b;
}

async function saveAll(codes, c) {
  const names = uniqueNames(codes.map((x) => x.name), plainName(c));
  const files = [];
  // One at a time: a few hundred canvases held together run to gigabytes.
  for (const [i, x] of codes.entries()) files.push({ name: names[i], bytes: new Uint8Array(await (await pngOf(x.code, x.colors)).arrayBuffer()) });
  saveBlob(new Blob(zipParts(files), { type: 'application/zip' }), fileName(c.caption, plainName(c) + (c.code === 'dm' ? '' : 's'), '.zip'));
}

/** One code: [picture, download button]. */
function codeNodes(code, text, caption, size, c) {
  const label = c.code === 'dm'
    ? caption ? tr('DataMatrix code: {caption} ({text})', { caption, text }) : tr('DataMatrix code for {text}', { text })
    : caption ? tr('QR code: {caption} ({text})', { caption, text }) : tr('QR code for {text}', { text });
  const name = caption || text;
  return [
    buildSvg(code, size, c.fg || '#000000', c.bg || '#ffffff', label),
    downloadButton({ class: 'ap-chartcard__save', title: tr('Download as a sharp image'), 'aria-label': tr('Download {title} as an image', { title: name }) },
      [icon('download')], async () => saveBlob(await pngOf(code, c), fileName(name, plainName(c), '.png'))),
  ];
}

function renderQRSet(block, ctx, size, level) {
  const c = block.config;
  const { items, total } = qrItems(c, ctx?.provider);
  // rowId means a printout bound this block to one row, which is one label. A row with no link
  // leaves its label blank; a column that is missing altogether still says so below.
  const oneRow = c.rowId != null;
  if (oneRow && !items.length && (ctx?.provider?.columns?.(c.table) || []).some((x) => x.id === c.column)) {
    return el('div', { class: 'ap-qrset ap-qrset--row', dataset: { blockId: block.id } });
  }
  const codes = [];
  const cells = items.map((it) => {
    try {
      const code = squareCode(it.text, c.code, level);   // one long link should not leave a hole: it takes the strongest correction it fits in
      const colors = { code: c.code, fg: it.fg || c.fg, bg: it.bg || c.bg };
      codes.push({ code, name: it.label || it.text, colors });
      const [picture, save] = codeNodes(code, it.text, it.label, size, colors);
      return [picture, el('div', { class: 'ap-qr__foot' }, [el('div', { class: 'ap-qr__caption', text: it.label || it.text }), save])];
    } catch (e) {
      return [el('div', { class: 'ap-qr__empty', text: e.message }), el('div', { class: 'ap-qr__caption', text: it.label || it.text })];
    }
  });
  const all = codes.length > 1 ? downloadButton({ class: 'ap-btn ap-btn--soft ap-btn--sm ap-qrset__all', title: tr('One PNG per code, in a ZIP file') },
    [icon('download'), el('span', { text: total > items.length
      ? tr('Download these {total} codes', { total: codes.length })
      : tr('Download all {total} codes', { total: codes.length }) })], () => saveAll(codes, c)) : null;
  return el('div', { class: 'ap-card ap-qrset' + (oneRow ? ' ap-qrset--row' : ''), dataset: { blockId: block.id } }, [
    c.caption || all ? el('div', { class: 'ap-qrset__head' }, [c.caption ? el('div', { class: 'ap-qrset__title', text: c.caption }) : null, all]) : null,
    items.length
      ? el('div', { class: 'ap-qrset__grid', style: { '--ap-qr-size': size + 'px' } }, cells.map((nodes) => el('div', { class: 'ap-qrset__item' }, nodes)))
      : el('div', { class: 'ap-qr__empty', text: c.column ? tr('No links in this column yet.') : tr('Choose a table and a column to generate codes.') }),
    total > items.length
      ? el('div', { class: 'ap-qr__empty', text: tr('Showing {shown} of {total} codes.', { shown: items.length, total }) }) : null,
  ]);
}

export function renderQRCode(block, ctx) {
  const c = block.config || {};
  const text = c.text || '';
  const size = Math.max(80, Math.min(600, Number(c.size) || 200));
  const level = LEVELS.includes(c.level) ? c.level : 'M';
  if (c.mode === 'data') return renderQRSet(block, ctx, size, level);

  let content;
  if (!text.trim()) {
    content = [el('div', { class: 'ap-qr__empty', text: tr('Add a link or text to generate a code.') })];
  } else {
    try {
      content = codeNodes(squareCode(text, c.code, level, true), text, c.caption, size, c);
    } catch (e) {
      content = [el('div', { class: 'ap-qr__empty', text: e.message })];
    }
  }
  if (c.caption) content.splice(1, 0, el('div', { class: 'ap-qr__caption', text: c.caption }));
  return el('div', { class: 'ap-card ap-qr', dataset: { blockId: block.id } }, content);
}
