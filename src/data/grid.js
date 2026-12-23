// A Grid block holds other blocks in cells: `cols` across, `rows` down, one block or nothing per
// cell, row-major. These are the pure helpers for that shape, shared by the renderer, the editor,
// and every place that walks a page's blocks — which, once blocks can live inside blocks, is the
// list of places that would quietly miss them: slicer reach, table priming on a live document,
// "add to printout", the editor's find-by-id, template mapping, the integrity test.
//
// One level only. A grid cannot hold a grid; the chooser inside a cell does not offer one, and the
// renderer treats one as an empty cell. Nested layout puzzles are what the page grid is for.

export const GRID_MIN = 1;
export const GRID_MAX = 4;
export const GRID_GAPS = ['compact', 'normal', 'roomy'];

export const clampDim = (n, fallback) => {
  const v = Math.round(Number(n));
  return Number.isFinite(v) ? Math.min(GRID_MAX, Math.max(GRID_MIN, v)) : fallback;
};

export const emptyCells = (cols, rows) => Array.from({ length: cols * rows }, () => null);

/** A grid config with its dimensions clamped and its cell list exactly cols × rows long. */
export function normalizeGrid(config) {
  const c = config || {};
  const cols = clampDim(c.cols, 3);
  const rows = clampDim(c.rows, 2);
  const want = cols * rows;
  const cells = (Array.isArray(c.cells) ? c.cells : []).slice(0, want)
    .map((b) => (b && typeof b === 'object' && b.type && fitsInCell(b) ? b : null));
  while (cells.length < want) cells.push(null);
  return { ...c, cols, rows, cells, gap: GRID_GAPS.includes(c.gap) ? c.gap : 'normal' };
}

/**
 * The cells after a change of size. A block keeps its row and column when both still exist;
 * blocks whose cell went away move into the first free cells, in order; whatever still does not
 * fit is returned as `dropped` so the editor can say so before it happens.
 */
export function resizeCells(cells, oldCols, oldRows, newCols, newRows) {
  const out = emptyCells(newCols, newRows);
  const homeless = [];
  (cells || []).forEach((b, i) => {
    if (!b) return;
    const r = Math.floor(i / oldCols), c = i % oldCols;
    if (r < newRows && c < newCols) out[r * newCols + c] = b;
    else homeless.push(b);
  });
  const dropped = [];
  for (const b of homeless) {
    const free = out.indexOf(null);
    if (free >= 0) out[free] = b; else dropped.push(b);
  }
  return { cells: out, dropped };
}

/** How many columns and rows a cell's block takes (`style.colSpan`, `style.rowSpan`): at least one, never more than there are. */
export function cellSpan(block, cols, rows) {
  const n = (v, max) => Math.min(max, Math.max(1, Math.round(Number(v)) || 1));
  return { w: n(block?.style?.colSpan, cols), h: n(block?.style?.rowSpan, rows) };
}

/** A section holds any block but another section and a page break. */
export const fitsInCell = (block) => !!block && block.type !== 'grid' && block.type !== 'pagebreak';

// "Order" (Layout & style): lower numbers come first, everything else keeps its place.
export const orderOf = (block) => Math.round(Number(block?.style?.order)) || 0;
export const inOrder = (cells) => cells.map((block, index) => ({ block, index }))
  .sort((a, b) => orderOf(a.block) - orderOf(b.block) || a.index - b.index);

/**
 * The cells the way they are drawn: `{ index, block, w, h, p }` in reading order. `index` is the
 * place in `config.cells`, `p` the place on screen, and `block` is null for an empty cell.
 *
 * A block that takes more than one cell uses up the empty ones around it, so a two-column text and a
 * one-column picture are the one row of a 3 × 1 section. Until 3.24.0 every empty cell was drawn as
 * well, and the one the text had covered started a second row.
 *
 * The blocks of a row stay in it, in their order and as near to their own cells as it goes, while
 * they fit side by side. One that does not fit goes to the next row, before that row's own. When this
 * needs more rows than the section has, two other ways are tried and the first with the fewest rows
 * is drawn: a tall block moved up so that it ends inside the section, and all blocks one after
 * another. CSS places the list the same way by itself, because every empty cell to the left of a
 * block is in it too.
 */
export function laidOutCells(config) {
  const { cols, rows, cells } = normalizeGrid(config);
  const items = inOrder(cells).flatMap(({ block, index }, home) => (block
    ? [{ block, index, ...cellSpan(block, cols, rows), row: Math.floor(home / cols), col: home % cols }] : []));

  const flow = (list) => {
    const taken = new Set();
    const free = (row, col, { w, h }) => {
      if (col < 0 || col + w > cols) return false;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (taken.has((row + y) * cols + col + x)) return false;
      return true;
    };
    // Columns for these blocks side by side in this row, or null when they do not fit: from the left
    // as far as each block's own column, then back from the right where that ran out of room.
    const beside = (row, some) => {
      const at = [];
      let from = 0;
      for (const it of some) {
        let c = Math.max(from, it.col);
        while (c < cols && !free(row, c, it)) c++;
        at.push(c);
        from = c + it.w;
      }
      let to = cols;
      for (let i = some.length - 1; i >= 0; i--) {
        let c = Math.min(at[i], to - some[i].w);
        while (c >= 0 && !free(row, c, some[i])) c--;
        if (c < 0) return null;
        at[i] = to = c;
      }
      return at;
    };
    const placed = [];
    let waiting = [], last = rows;
    for (let row = 0; row < rows || waiting.length; row++) {
      const here = [...waiting, ...list.filter((it) => it.row === row)];
      let n = here.length, at;
      while (!(at = beside(row, here.slice(0, n)))) n--;
      at.forEach((c, i) => {
        const { block, index, w, h } = here[i];
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) taken.add((row + y) * cols + c + x);
        placed.push({ index, block, w, h, p: row * cols + c });
        last = Math.max(last, row + h);
      });
      waiting = here.slice(n).map((it) => ({ ...it, col: 0 }));
    }
    return { placed, taken, last };
  };

  let made = flow(items);
  if (made.last > rows) {
    const up = items.map((it) => ({ ...it, row: Math.min(it.row, rows - it.h) })).sort((a, b) => a.row - b.row || a.col - b.col);
    for (const other of [up, items.map((it) => ({ ...it, row: 0, col: 0 }))]) {
      const next = flow(other);
      if (next.last < made.last) made = next;
    }
  }

  // The empty cells left over, each with a free place of config.cells to fill: its own where it can be.
  const spare = new Set(cells.flatMap((b, i) => (b ? [] : [i])));
  const free = Array.from({ length: cols * rows }, (_, p) => p).filter((p) => !made.taken.has(p)).slice(0, spare.size);
  const own = new Set(free.filter((p) => spare.delete(p)));
  const empty = free.map((p) => {
    let index = p;
    if (!own.has(p)) { [index] = spare; spare.delete(index); }
    return { index, block: null, w: 1, h: 1, p };
  });
  return [...made.placed, ...empty].sort((a, b) => a.p - b.p);
}

const plain = (block) => {
  if (!block?.style || !('order' in block.style)) return block;
  const { order, ...style } = block.style;
  const { style: _, ...rest } = block;
  return Object.keys(style).length ? { ...rest, style } : rest;
};

/**
 * `cells` that draw these blocks where they are said to be: `places` is a list of `{ block, p }`, in
 * reading order. Each block goes in the cell of its place. One below the last row, in a section that
 * needs more rows than it has, goes in the last row, as near to its own column as the others allow.
 * No "Order" is left, so that a change to one block leaves the others where they are.
 */
export function cellsFrom(places, cols, rows) {
  const out = emptyCells(cols, rows);
  let at = -1;
  places.forEach(({ block, p }, i) => {
    const want = p < out.length ? p : out.length - cols + (p % cols);
    at = Math.max(at + 1, Math.min(want, out.length - (places.length - i)));   // leaving a cell for each one after it
    out[at] = plain(block);
  });
  return out;
}

/** The blocks of a section with the place each is seen in, in reading order. */
export const seenIn = (config) => laidOutCells(config).filter((x) => x.block);

/** The blocks inside a grid, in cell order, empties skipped. */
export function gridChildren(block) {
  return block?.type === 'grid' && Array.isArray(block.config?.cells) ? block.config.cells.filter(Boolean) : [];
}

/**
 * A page's blocks as one flat list: each top-level block, followed by the blocks inside it if it
 * is a grid. The same objects, not copies, so a caller that edits a block's config in place still
 * edits the real one.
 */
export function flattenBlocks(blocks) {
  const out = [];
  for (const b of blocks || []) {
    if (!b) continue;
    out.push(b);
    for (const child of gridChildren(b)) out.push(child);
  }
  return out;
}

/**
 * New ids for these blocks and for the ones inside their sections; `idFor(old)` says which. A slicer
 * that names the blocks it filters follows them, and an embedded widget, whose own settings are kept
 * under its block's id, knows which ones to start with.
 */
export function giveIds(blocks, idFor) {
  const all = flattenBlocks(blocks), now = new Map();
  for (const b of all) {
    const old = b.id;
    b.id = idFor(old);
    now.set(old, [...(now.get(old) || []), b.id]);
    if (b.id !== old && (b.type === 'widget' || b.type === 'embed')) b.config = { ...b.config, copyOf: [old, ...(b.config?.copyOf || [])] };
  }
  for (const b of all) if (Array.isArray(b.config?.targets)) b.config.targets = b.config.targets.flatMap((id) => now.get(id) || [id]);
}

/**
 * Where a block lives: at the top level (`parent` null, `index` into the list) or inside a grid
 * (`parent` the grid, `index` the cell). Null when it is nowhere in the list.
 */
export function findBlockIn(blocks, id) {
  const list = blocks || [];
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    if (!b) continue;
    if (b.id === id) return { block: b, parent: null, index: i };
    const cells = b.type === 'grid' && Array.isArray(b.config?.cells) ? b.config.cells : [];
    for (let j = 0; j < cells.length; j++) {
      if (cells[j] && cells[j].id === id) return { block: cells[j], parent: b, index: j };
    }
  }
  return null;
}
