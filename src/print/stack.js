// On paper a page and a printout are stacks of rows, not one grid. In a grid Chrome counts what a
// long table gains on paper more than once: a sheet stayed empty after it, or a block behind it was
// not printed at all (until 3.24.2). So only blocks side by side get a grid, a box around their row
// (.ap-printrow in site.css), and only while printing: on the screen blocks are neighbours, they are
// dragged past each other and a Page break looks at the one after it.

import { el } from '../util.js';

// moveBefore, where the browser has it, keeps a block as it is: no second entrance, no frame that
// loads again, no lost cursor.
const move = (node, parent, before = null) => (parent.moveBefore ? parent.moveBefore(node, before) : parent.insertBefore(node, before));

const SIDES = ['Top', 'Right', 'Bottom', 'Left'];

/**
 * Turns the margins of a block's own into padding. They are a part of it then: it goes to a new page
 * with them, and no page stays empty because only a margin did not fit on the one before.
 *
 * @param {HTMLElement} node
 * @returns {() => void}  makes them margins again
 */
export function holdMargins(node) {
  const swap = (from, to) => SIDES.forEach((side) => {
    node.style[to + side] = node.style[from + side];
    node.style[from + side] = '';
  });
  swap('margin', 'padding');
  return () => swap('padding', 'margin');
}

/**
 * @param {HTMLElement} box  the element with the blocks
 * @param {(node: HTMLElement) => number} spanOf  how many of the 12 columns one takes on paper
 * @returns {() => void}  puts everything back
 */
export function stackRows(box, spanOf) {
  const rows = [];
  let used = 12;
  for (const n of [...box.children]) {
    const span = spanOf(n);
    if (span >= 12) { used = 12; continue; }
    if (used + span > 12) {
      rows.push(el('div', { class: 'ap-printrow' }));
      n.before(rows.at(-1));
      used = 0;
    }
    used += span;
    move(n, rows.at(-1));
    // one of them starts on a new page: the whole row does
    if (n.classList.contains('is-newpage')) rows.at(-1).classList.add('ap-newpage');
  }
  box.classList.add('is-stacked');
  return () => {
    for (const row of rows.splice(0)) {
      while (row.parentNode && row.firstChild) move(row.firstChild, row.parentNode, row);
      row.remove();
    }
    box.classList.remove('is-stacked');
  };
}

// A page printed from the browser, or with a Button block. Number cards pair up on paper, the rest
// takes the full width (site.css). One block with an order of its own needs the grid for that.
let back = null;
const putBack = () => { back?.(); back = null; };
function stackPage() {
  putBack();
  if (document.querySelector('[data-print-only], .ap-printing-layout, .ap-printing-free')) return;   // one block, a printout, or labels
  const page = document.querySelector('.ap-tabpanel:not([hidden]) .ap-grid');
  if (!page || [...page.children].some((n) => n.style.order)) return;
  const undo = [...page.children].map(holdMargins);
  undo.push(stackRows(page, (n) => (n.dataset.span === '3' ? 6 : 12)));
  back = () => undo.forEach((fn) => fn());
}

let wired = false;
/** Called when a site is drawn; listens once. */
export function stackBeforePrinting() {
  if (wired || typeof window === 'undefined') return;
  wired = true;
  window.addEventListener('beforeprint', stackPage);
  window.addEventListener('afterprint', putBack);
}
