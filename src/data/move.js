// Moving a block: to another place on its page, to another page, into a cell of a section or out of
// one. Asked for on the Grist community forum by someone building manuals, who had to delete a block
// and make it again for every such move (3.24.0). Pure functions on the design, so the rules have
// tests; builder/move-panel.js draws the places to click.

import { normalizeGrid, laidOutCells, seenIn, cellsFrom, findBlockIn, flattenBlocks, giveIds, fitsInCell, orderOf } from './grid.js';
import { clone, uid } from '../util.js';

/** A page's blocks in the order they are seen: "Order" (Layout & style) first, then the list. */
export const asSeen = (blocks) => (blocks || []).filter(Boolean)
  .map((block, i) => ({ block, i }))
  .sort((a, b) => orderOf(a.block) - orderOf(b.block) || a.i - b.i)
  .map((x) => x.block);

function locate(site, id) {
  for (const tab of site.tabs || []) {
    const hit = findBlockIn(tab.blocks, id);
    if (hit) return { tab, ...hit };
  }
  return null;
}

function setStyle(block, key, value) {
  const { [key]: _, ...rest } = block.style || {};
  const next = value ? { ...rest, [key]: value } : rest;
  if (Object.keys(next).length) block.style = next; else delete block.style;
}

// A section with these blocks in it, each where it is said to be: `[{ block, p }]`, as laidOutCells
// counts the places. A change starts from where everyone is seen, so nobody else moves.
function fill(grid, places) {
  const { cols, rows } = normalizeGrid(grid.config);
  grid.config = { ...grid.config, cols, rows, cells: cellsFrom([...places].sort((a, b) => a.p - b.p), cols, rows) };
}
const others = (grid, ...ids) => seenIn(grid.config).filter((x) => !ids.includes(x.block.id));

/** Put a new block in the empty cell of a section that is seen at place `p`. */
export const addToCell = (grid, p, block) => fill(grid, [...others(grid), { block, p }]);

/** Take a block out of a section. Its cell stays, empty. */
export const takeOut = (grid, id) => fill(grid, others(grid, id));

// The rows each block of a section is seen in, by id, and how many rows it takes to show them all.
function rowsOf(config) {
  const { cols, rows } = normalizeGrid(config);
  const at = new Map();
  let needed = rows;
  for (const { block, p, h } of laidOutCells(config)) {
    if (!block) continue;
    const top = Math.floor(p / cols);
    at.set(block.id, { top, end: top + h });
    needed = Math.max(needed, top + h);
  }
  return { at, needed };
}

// A block that has just come into a cell keeps its size while there is room for it: it is seen in the
// row it was put in, everyone else stays in theirs, and the section gets no row more. Otherwise it
// takes the one cell. `put` is one block or the two that changed places, as [id, cell], the one the
// person moved first: it is the last to give way.
function fitSizes(grid, put, before) {
  const { cols } = normalizeGrid(grid.config);
  const ids = put.map(([id]) => id);
  for (const small of [[], ids.slice(1), ids.slice(0, 1), ids]) {
    const config = { ...grid.config, cells: grid.config.cells.map((b) => {
      if (!b || !small.includes(b.id)) return b;
      const one = { ...b };
      setStyle(one, 'colSpan', null); setStyle(one, 'rowSpan', null);
      return one;
    }) };
    const now = rowsOf(config);
    const good = now.needed <= before.needed
      && put.every(([id, cell]) => { const { top, end } = now.at.get(id), row = Math.floor(cell / cols); return top <= row && row < end; })
      && [...before.at].every(([id, r]) => ids.includes(id) || now.at.get(id).top === r.top);
    if (good || small === ids) { grid.config = config; return; }
  }
}

/**
 * Move a block, changing `site` in place. `to` is a place on a page, `{ tab, before }` (the id of the
 * block it goes in front of, or none for the end), or a cell of a section, `{ grid, cell }`, by the
 * place it is seen at. A block already in that cell takes the place this one leaves.
 *
 * Returns `{ tab, arrived }`: the page the block is on now, and every block that changed page, each
 * with its new one. Null when there is nothing to do.
 */
export function moveBlock(site, id, to) {
  const from = locate(site, id);
  if (!from) return null;
  const { block, tab: home } = from;
  let tab, other = null;

  if (to.grid) {
    const dest = locate(site, to.grid);
    if (dest?.block.type !== 'grid' || !fitsInCell(block)) return null;
    const grid = dest.block, source = from.parent;
    const spot = laidOutCells(grid.config).find((x) => x.p === to.cell);
    if (!spot || spot.block === block) return null;
    tab = dest.tab;
    other = spot.block;
    const before = rowsOf(grid.config), beforeSource = source && rowsOf(source.config);
    const left = source ? seenIn(source.config).find((x) => x.block === block).p : -1;
    const here = { block, p: to.cell }, there = other ? [{ block: other, p: left }] : [];
    const rest = others(grid, id, other?.id);
    if (!source) {
      // Rows of the page are not rows of the section, and the place on the page has its own order.
      const order = orderOf(block);
      setStyle(block, 'rowSpan', null);
      if (other) { setStyle(other, 'rowSpan', null); setStyle(other, 'order', order); home.blocks[from.index] = other; }
      else home.blocks.splice(from.index, 1);
    } else if (source !== grid) fill(source, [...others(source, id), ...there]);
    fill(grid, source === grid ? [...rest, here, ...there] : [...rest, here]);
    before.at.delete(id); beforeSource?.at.delete(id);
    if (other && source === grid) fitSizes(grid, [[id, to.cell], [other.id, left]], before);
    else {
      if (other) before.at.delete(other.id);
      fitSizes(grid, [[id, to.cell]], before);
      if (other && source) fitSizes(source, [[other.id, left]], beforeSource);
    }
  } else {
    tab = (site.tabs || []).find((t) => t.id === to.tab);
    if (!tab || to.before === id) return null;
    if (from.parent) { takeOut(from.parent, id); setStyle(block, 'rowSpan', null); } else home.blocks.splice(from.index, 1);
    const list = tab.blocks || (tab.blocks = []);
    const at = to.before ? list.findIndex((b) => b?.id === to.before) : -1;
    // The place clicked counts, so the block takes the order of the one it is put beside.
    setStyle(block, 'order', orderOf(at >= 0 ? list[at] : asSeen(list).pop()));
    list.splice(at >= 0 ? at : list.length, 0, block);
  }

  const arrived = tab === home ? [] : [{ id, tab }, ...(other ? [{ id: other.id, tab: home }] : [])]
    .map((x) => ({ block: locate(site, x.id).block, tab: x.tab }));
  for (const x of arrived) freeSlicers(x.block, x.tab);
  return { tab, arrived };
}

/**
 * Copies of blocks for another page ("Save as a page"). Each has an id of its own, also inside a
 * section, or a change to the copy would be made to the original.
 */
export function copiesOf(blocks) {
  const copies = blocks.map((b) => clone(b));   // one by one: a block may be here twice, on its own and in its section
  giveIds(copies, () => uid('blk'));
  for (const b of copies) freeSlicers(b, { blocks: copies });
  return copies;
}

// A slicer that names the blocks it filters ("Choose") named blocks of the page it has left. If none
// of them came along it filters whatever it reaches, as a new one does, rather than nothing.
function freeSlicers(moved, tab) {
  const here = new Set(flattenBlocks(tab.blocks).map((b) => b.id));
  for (const s of flattenBlocks([moved])) {
    const picked = s.type === 'slicer' ? s.config?.targets : null;
    if (Array.isArray(picked) && picked.length && !picked.some((x) => here.has(x))) delete s.config.targets;
  }
}
