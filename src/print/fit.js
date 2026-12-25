// A table cannot be narrower than its longest words. In a narrow block, or with many columns, that was
// more than the block had. On paper it ran over the block beside it, and one that reached past the edge
// of the paper made the browser print the whole page smaller (until 3.24.5). Now the table is set
// smaller itself, until it fits.
//
// How wide a block is on paper is known only there: the paper is chosen in the print dialog. So this
// notes how much room a table needs at full size, and .is-fitted in site.css compares it with the block.
// It stops at letters of 6px. The sheet of a printout has its paper, so there a table that is still too
// wide breaks its words (.is-tight).

import { el } from '../util.js';

// A printer spaces letters a little differently from a screen.
const SPARE = 1.02;

/**
 * Notes on a table how wide it has to be on paper, at least, and how large its column names are there.
 *
 * On the sheet of a printout a table looks as it will print. On a page it is one line per cell in larger
 * letters, so there a copy is measured, inside a sheet nobody sees.
 *
 * @param {HTMLTableElement} table
 */
export function fitOnPaper(table) {
  if (!table.offsetWidth) return;   // on a page that is not shown
  const onSheet = table.closest('.ap-sheet');
  const copy = onSheet ? null : table.cloneNode(true);
  const t = copy || table;
  if (copy) {
    table.parentNode.append(el('div', { class: 'ap-sheet', style: { position: 'absolute', visibility: 'hidden', width: '0', height: '0', padding: '0', overflow: 'hidden' } }, [copy]));
  }
  t.classList.remove('is-fitted', 'is-tight');
  t.style.width = 'min-content';
  const need = t.offsetWidth;
  const names = parseFloat(getComputedStyle(t.querySelector('th') || t).fontSize);
  t.style.width = '';
  copy?.parentNode.remove();
  table.style.setProperty('--ap-need', String(Math.ceil(need * SPARE)));
  table.style.setProperty('--ap-names', String(names));
  table.classList.add('is-fitted');
  if (onSheet && table.offsetWidth > table.parentNode.clientWidth + 1) table.classList.add('is-tight');
}
