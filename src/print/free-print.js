// Printing a label or form: one sheet of paper per page, or many labels on a sheet, at the size they
// were designed. The pages get a host of their own beside the site, because the site's print rules
// (one column, cards kept whole, headings kept with their text) would move things that must not move.

import { el } from '../util.js';
import { drawPage, fitPages, pageValues, problemsOn } from '../free/draw.js';
import { copiesOf, labelsFor, ontoSheets, sheetPlan, PRINT_MAX } from '../free/model.js';
import { mountAttachmentImages, settleImages } from '../render/media-mount.js';

const WAIT_MS = 8000;

/**
 * Draws the pages of `rows` off the screen. Returns { host, labels, all, sheets, paper }: `all` counts
 * the labels asked for, `labels` those drawn, `paper` is the size of one sheet in mm. `from` and `of`
 * are what %number and %total say, for one page out of many. Without `copies` each row comes once.
 */
export function layOut({ free, provider, columns, rows, base = {}, start = 1, cap = PRINT_MAX, copies = true, from = 0, of = null }) {
  const { labels, nth, all } = labelsFor(rows, copies ? free.copiesColumn : null, cap);
  const plan = sheetPlan(free.w, free.h, free.sheet);
  const paper = plan ? { w: plan.w, h: plan.h } : { w: free.w, h: free.h };
  const one = (row, n) => {
    const times = row && { copy: nth[n][0], copies: copies ? nth[n][1] : copiesOf(row, free.copiesColumn) || 1 };
    const page = drawPage(free, { provider, columns, row, values: pageValues(row, columns, { base, provider, items: free.items, n: from + n, total: of ?? labels.length, ...times }) });
    page._apRow = row;
    return page;
  };
  // A pixel less than the paper: a page of exactly its height can spill onto an empty one.
  const sheet = (kids) => el('section', { class: 'ap-freeprint__sheet', style: { width: paper.w + 'mm', height: `calc(${paper.h}mm - 1px)` } }, kids);
  const sheets = plan
    ? ontoSheets(labels, plan, start).map((page) => sheet(page.map((p) => {
      const label = one(p.label, p.n);
      Object.assign(label.style, { left: p.x + 'mm', top: p.y + 'mm' });
      if (plan.outline) label.classList.add('is-outlined');
      return label;
    })))
    : labels.map((row, n) => sheet([one(row, n)]));
  const host = el('div', { class: 'ap-freeprint', 'aria-hidden': 'true' }, sheets);
  document.body.append(host);
  return { host, labels: labels.length, all, sheets: sheets.length, paper };
}

/** Waits for the pictures, then fits the texts. What does not arrive in time prints without it. */
export async function settle(host) {
  const pictures = mountAttachmentImages(host).then(() => settleImages(host, WAIT_MS));
  await Promise.race([pictures.catch(() => {}), new Promise((done) => setTimeout(done, WAIT_MS))]);
  fitPages(host);
}

/** What will not print right, once per row and element: [{ row, id, say }]. */
export function problemsIn(host) {
  const seen = new Set(), out = [];
  for (const page of host.querySelectorAll('.ap-free__page')) {
    for (const p of problemsOn(page)) {
      const key = `${page._apRow?.id}|${p.id}`;
      if (!seen.has(key)) { seen.add(key); out.push({ row: page._apRow, ...p }); }
    }
  }
  return out;
}

/** Opens the print dialog with the host's sheets and nothing else, then clears up. */
export function printHost({ host, paper }) {
  // Pages laid out earlier may still be waiting behind a question somewhere: only these go to the printer.
  for (const other of document.querySelectorAll('.ap-freeprint')) if (other !== host) other.remove();
  if (!host.isConnected) document.body.append(host);
  const size = el('style', { text: `@media print { @page { size: ${paper.w}mm ${paper.h}mm; margin: 0; } }` });
  document.head.append(size);
  document.body.classList.add('ap-printing-free');
  const clean = () => { host.remove(); size.remove(); document.body.classList.remove('ap-printing-free'); window.removeEventListener('afterprint', clean); };
  window.addEventListener('afterprint', clean);
  setTimeout(clean, 60000);
  window.print();
}
