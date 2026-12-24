// Measures the sheet of a printout as the paper will have it, whatever the display.
//
// Chrome and Firefox lay a page out in the pixels of the display. With Windows at 125% or 150%, or with
// the browser zoomed, a line of 1px is drawn thinner than on paper. A table has one under every row, so
// one that fills a page was up to 3 mm shorter on the sheet than in print. Where that decided whether
// the next block still fits, the sheet showed a page too few (until 3.24.3). So the sheet is zoomed to
// exactly 100% for the moment it is measured, and it is back before the browser draws it.

import { el } from '../util.js';

// One px of the sheet in the numbers of getBoundingClientRect: less than 1 while it is zoomed down.
let unit = 1;

/** Where a node on the sheet is, in px of the sheet. */
export function rectOf(node) {
  const r = node.getBoundingClientRect();
  return { top: r.top / unit, bottom: r.bottom / unit, height: r.height / unit };
}

// Safari works in CSS pixels on every display: nothing to undo there.
const displayScale = () => (/^Apple/.test(navigator.vendor) ? 1 : window.devicePixelRatio || 1);

// Zooms the sheet to 100% and returns the way back. The view does not move meanwhile: the paper keeps
// its height, and a view at the end of the sheet is there again when new page lines have made it longer.
function atFullSize(sheet, scale) {
  const paper = sheet.parentElement, view = paper.parentElement;
  const atEnd = view?.scrollTop > 0 && view.scrollTop + view.clientHeight > view.scrollHeight - 2;
  paper.style.minHeight = paper.getBoundingClientRect().height + 'px';
  sheet.style.zoom = String(1 / scale);
  // Browsers disagree on whether the zoom is in these numbers, so it is read off a known length.
  unit = sheet.getBoundingClientRect().width / parseFloat(getComputedStyle(sheet).width) || 1;
  const undo = () => { unit = 1; sheet.style.zoom = ''; };
  // Not every browser tells its real scale (Firefox can hide it), and an old one has no zoom. Then a line
  // of 1px is still not 1px, and the sheet is better measured as it is.
  const line = sheet.appendChild(el('div', { style: { position: 'absolute', borderTop: '1px solid' } }));
  if (Math.abs(rectOf(line).height - 1) > 0.01) undo();
  line.remove();
  return () => {
    undo();
    paper.style.minHeight = '';
    if (atEnd) view.scrollTop = view.scrollHeight;
  };
}

/**
 * Runs `plan` while the sheet is as it will print: at 100%, and without the invoice's chooser, the marks
 * of the Page breaks and an open options panel, which are on the screen only (.is-measured in site.css).
 *
 * @template T
 * @param {HTMLElement} sheet  the printable area; its parent is the paper around it
 * @param {() => T} plan  measures with rectOf
 * @returns {T}
 */
export function measured(sheet, plan) {
  const scale = displayScale();
  const back = scale === 1 ? null : atFullSize(sheet, scale);
  sheet.classList.add('is-measured');
  try { return plan(); } finally {
    sheet.classList.remove('is-measured');
    back?.();
  }
}
