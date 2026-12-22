// Where a printout breaks onto new sheets, so the preview can draw the breaks where the printer will.
//
// Blocks never split, so a row of blocks that does not fit moves whole to the next page. A Page
// break starts one wherever it is, and a row taller than a page (a long table) runs on over several.

/**
 * @param {Array<{h: number, forced?: boolean}>} rows  visual rows, in order; `forced` starts a page
 * @param {number} pageH  printable height of one page
 * @param {number} gap    space between rows
 * @returns {{pages: number, breaks: Array<{index: number, page: number}>}}  `index` of the row that
 *   starts `page`
 */
export function planPages(rows, pageH, gap = 0) {
  const breaks = [];
  let used = 0, pages = 1;
  rows.forEach((row, index) => {
    if (used > 0 && (row.forced || used + row.h > pageH)) { breaks.push({ index, page: ++pages }); used = 0; }
    if (row.h > pageH) {
      const more = Math.ceil(row.h / pageH) - 1;
      pages += more;
      used = row.h - more * pageH + gap;
    } else used += row.h + gap;
  });
  return { pages, breaks };
}
