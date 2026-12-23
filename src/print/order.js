// The order of a printout. Blocks stay in the order they were picked, or dragged into on the sheet,
// until the page itself is edited: then the sheet follows the page (3.24.1). Before, a Page break or
// any other block that was moved in the editor kept its old place on the sheet until the widget was
// opened again (reported on the Grist community forum, 2026-12-23).
//
// Pure functions on ids, so the rules have tests. The selection itself lives in printout.js.

import { seenIn } from '../data/grid.js';
import { asSeen } from '../data/move.js';

/**
 * Every page as `{ id, blocks, section }`: the ids of its blocks in the order they are seen, those of
 * a section right after it, and which section each of them is in.
 */
export const pagesOf = (config) => (config?.tabs || []).map((tab) => {
  const blocks = [], section = {};
  for (const b of asSeen(tab.blocks)) {
    blocks.push(b.id);
    if (b.type === 'grid') for (const { block } of seenIn(b.config)) { blocks.push(block.id); section[block.id] = b.id; }
  }
  return { id: tab.id, blocks, section };
});

/** The blocks that kept their order from one list to the other. Everyone else has been moved. */
export function unmoved(before, after) {
  const at = new Map(after.map((id, i) => [id, i]));
  const runs = [];   // for each block, the longest run that ends with it and is still in order
  for (const id of before.filter((x) => at.has(x))) {
    let best = [];
    for (const run of runs) if (run.length > best.length && at.get(run.at(-1)) < at.get(id)) best = run;
    runs.push([...best, id]);
  }
  return runs.reduce((a, b) => (b.length > a.length ? b : a), []);
}

/**
 * `ids` with one more, in its place on the page: after the last of them that is above it there, or
 * else before the first one below it. With nothing from its page among them it goes to the end.
 */
export function placed(ids, id, pages) {
  const page = pages.find((p) => p.blocks.includes(id))?.blocks || [];
  const here = page.indexOf(id);
  const above = page.slice(0, here).filter((x) => ids.includes(x)).at(-1);
  const below = page.slice(here + 1).find((x) => ids.includes(x));
  const i = above ? ids.indexOf(above) + 1 : below ? ids.indexOf(below) : ids.length;
  return [...ids.slice(0, i), id, ...ids.slice(i)];
}

/**
 * The picked blocks after the pages changed from `was` to `now` (both from pagesOf). A deleted block
 * is gone, a moved one goes to its new place, and the others stay where they are on the sheet.
 *
 * A picked section prints the blocks in it. One that has been moved into such a section prints there
 * and not once more on its own; one that has been moved out of it stays in the printout by itself.
 */
export function followed(ids, was, now) {
  const all = now.flatMap((p) => p.blocks);
  const [from, to] = [was, now].map((pages) => Object.assign({}, ...pages.map((p) => p.section)));
  const changed = (id) => from[id] !== to[id];
  const out = all.filter((id) => changed(id) && ids.includes(from[id]) && !ids.includes(to[id]) && !ids.includes(id));
  const still = ids.filter((id) => all.includes(id) && !(changed(id) && ids.includes(to[id])));

  const stay = now.flatMap((p) => unmoved((was.find((w) => w.id === p.id)?.blocks || []).filter((id) => still.includes(id)), p.blocks));
  let next = still.filter((id) => stay.includes(id));
  for (const id of all) if (out.includes(id) || (still.includes(id) && !stay.includes(id))) next = placed(next, id, now);
  return next;
}
