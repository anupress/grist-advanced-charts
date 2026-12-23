// Designs saved by an older version, brought up to date when they are loaded. The page must look the
// way it did. `version` says that it is done: every design this version saves carries it.

import { normalizeGrid, laidOutCells, cellsFrom, inOrder, cellSpan, giveIds } from './grid.js';

/** The form designs are saved in. 2 since 3.24.0. */
export const SITE_VERSION = 2;

export function upgradeDesign(site) {
  if (!site || typeof site !== 'object' || site.version >= SITE_VERSION) return site;
  ownIds(site);
  for (const tab of site.tabs || []) for (const b of tab?.blocks || []) if (b?.type === 'grid') keepPlaces(b);
  site.version = SITE_VERSION;
  return site;
}

// Until 3.24.0 a section drew every one of its cells, also one that a wide block had already covered,
// so everything after it was seen in a later place than the cell it is saved in. The new layout goes
// by the cell. A section whose blocks all fitted gets them in the cells they were seen in; one that
// had run over into an extra row is left for the new layout to close up.
function keepPlaces(grid) {
  const { cols, rows, cells } = normalizeGrid(grid.config);
  const taken = new Set(), was = [];
  let at = 0;
  for (const { block } of inOrder(cells)) {
    const { w, h } = block ? cellSpan(block, cols, rows) : { w: 1, h: 1 };
    const under = (p) => Array.from({ length: w * h }, (_, i) => p + Math.floor(i / w) * cols + (i % w));
    while ((at % cols) + w > cols || under(at).some((p) => taken.has(p))) at++;
    under(at).forEach((p) => taken.add(p));
    if (block) was.push({ block, p: at, h });
  }
  const now = new Map(laidOutCells(grid.config).map((x) => [x.block, x.p]));
  if (was.every((x) => now.get(x.block) === x.p) || was.some((x) => Math.floor(x.p / cols) + x.h > rows)) return;
  grid.config = { ...grid.config, cols, rows, cells: cellsFrom(was, cols, rows) };
}

// "Save as a page" gave the blocks inside a section the ids they have on their own page, so editing
// the copy changed the original. The copy's get their own, the same ones on every load.
function ownIds(site) {
  const seen = new Set();
  for (const tab of site.tabs || []) {
    giveIds(tab?.blocks, (old) => {
      let id = old;
      for (let n = 2; seen.has(id); n++) id = `${old}-${n}`;
      seen.add(id);
      return id;
    });
  }
}
