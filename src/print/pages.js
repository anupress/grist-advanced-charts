// Where a printout breaks onto new sheets, so the preview can draw the breaks where the printer will.
//
// A row of blocks that does not fit on the page moves whole to the next one, and a Page break starts
// a page wherever it is. What is longer than a page runs on over several: a table between its rows,
// with its column names again on every page, a section between its rows of cells, a text anywhere but
// right after a heading.

/**
 * @typedef {object} Row  one visual row of the sheet
 * @property {number} h  its height
 * @property {boolean} [forced]  starts a page
 * @property {number} [needs]  the room it has to find, where more than the row itself goes together
 * @property {boolean} [keep]  never ends a page: what follows starts on the same one (the site header)
 * @property {boolean} [whole]  cannot be cut (a picture, a chart): what does not fit goes on whole, even
 *   behind a row to keep
 * @property {Array<{y: number, head?: number}>} [cuts]  the only places to cut it, measured from its
 *   top, each with the height of the heading that comes again after it. None: it can be cut anywhere.
 * @property {Array<{y: number, to: number}>} [titles]  the headings in a text: where one starts, and
 *   where the page has to reach for it to stay. If it does not, the text is cut before the heading.
 * @property {Row[]} [rows]  the rows inside it, with the space above (`lead`), below (`tail`) and
 *   between them (`gap`)
 */

/**
 * @param {Row[]} rows  visual rows, in order
 * @param {number} pageH  printable height of one page
 * @param {number} gap    space between rows
 * @returns {{pages: number, breaks: Array<{index: number, page: number}>}}  `index` of the row that
 *   starts `page`
 */
export function planPages(rows, pageH, gap = 0) {
  const breaks = [];
  if (!(pageH > 0)) return { pages: 1, breaks };   // margins as large as the paper: nothing to plan
  let used = 0, page = 1;
  const turn = (start = 0) => { page++; used = Math.min(start, pageH / 2); };

  // Fills the pages with something that does not fit on this one.
  const runOn = ({ h, cuts = [], titles = [] }) => {
    let done = 0;
    while (used + h - done > pageH) {
      if (used >= pageH) { turn(); continue; }
      const end = done + pageH - used;
      const cut = cuts.filter((c) => c.y > done && c.y <= end).pop();
      const title = titles.find((t) => t.y > done && t.y < end && t.to > end);
      done = cut ? cut.y : title ? title.y : end;
      turn(cut?.head);
    }
    used += h - done;
  };

  // `held`: the row before stays with this one, so this one starts here even if it does not fit.
  const put = (row, held) => {
    const moves = !held || row.whole;
    if (used > 0 && (row.forced || (moves && used + Math.max(row.h, row.needs || 0) > pageH))) turn();
    const start = page;
    if (used + row.h <= pageH) used += row.h;
    else if (row.rows?.length) {
      used += row.lead || 0;
      row.rows.forEach((inner, i) => { if (i) used += row.gap || 0; put(inner, i === 0); });
      used += row.tail || 0;
      if (used > pageH) turn(used - pageH);   // the rest of its lower edge
    } else runOn(row);
    return start;
  };

  rows.forEach((row, index) => {
    const before = page;
    const start = put(row, !!rows[index - 1]?.keep);
    if (start > before) breaks.push({ index, page: start });
    used += gap;
  });
  return { pages: page, breaks };
}
