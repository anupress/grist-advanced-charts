// How a section lays its cells out once blocks take several of them, and moving a block: within a
// page, to another page, into a section, out of one and between two. Asked for on the Grist community
// forum by someone building printed manuals (3.24.0): "I need to make a 2x1 text block in the 3x1
// section and then a 1x1 image in one row of this section", and moving instead of deleting.
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = (p) => import(pathToFileURL(join(ROOT, 'src', p)).href);
const { laidOutCells, seenIn, cellsFrom, normalizeGrid, flattenBlocks, cellSpan, resizeCells } = await src('data/grid.js');
const { moveBlock, addToCell, takeOut, copiesOf, asSeen } = await src('data/move.js');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('  FAIL ' + msg); } };
const eq = (got, want, msg) => ok(got === want, `${msg} (got ${got}, want ${want})`);

const _ = null;
const B = (id, w = 1, h = 1, order = 0, type = 'text') => {
  const style = { ...(w > 1 ? { colSpan: w } : {}), ...(h > 1 ? { rowSpan: h } : {}), ...(order ? { order } : {}) };
  return { id, type, span: 6, config: {}, ...(Object.keys(style).length ? { style } : {}) };
};
// "TTI" is one row of a section: each letter a cell, the first letter of the block's id, "." empty.
const picture = (config) => {
  const { cols } = normalizeGrid(config);
  const out = [];
  for (const { block, p, w, h } of laidOutCells(config)) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[p + y * cols + x] = block ? block.id[0] : '.';
  return Array.from({ length: Math.ceil(out.length / cols) }, (_x, r) => Array.from({ length: cols }, (_y, c) => out[r * cols + c] || ' ').join('')).join('/');
};
const draws = (cols, rows, cells, want, msg) => eq(picture({ cols, rows, cells }), want, msg);

// ---- the layout ----
draws(3, 1, [B('T', 2), B('I'), _], 'TTI', 'a two-column text and a picture are the one row of a 3 × 1 section');
draws(4, 1, [B('T', 3), B('I'), _, _], 'TTTI', 'and a three-column text with one of a 4 × 1');
draws(3, 1, [B('T', 2), _, B('I')], 'TTI', 'whether the cell the text covers was left empty or not');
draws(3, 1, [B('I'), B('T', 2), _], 'ITT', 'the picture may come first');
draws(3, 1, [_, B('T', 2), B('I')], 'TTI', 'a row with room keeps its blocks: they move left when they have to');
draws(3, 1, [_, _, B('T', 2)], '.TT', 'a wide block in the last column ends there');
draws(3, 2, [B('T', 2), B('I'), _, _, _, _], 'TTI/...', 'the empty cells of other rows stay');
draws(3, 1, [B('A', 2), B('B'), B('C')], 'AAB/C  ', 'without an empty cell the section gets a row more');
draws(4, 2, [_, _, B('X'), B('N', 2), B('A'), B('B'), _, _], '.XNN/AB..', 'a row makes room on its own, the row below is left alone');
draws(3, 2, [B('A'), _, _, B('T', 2), B('I', 2), _], 'ATT/II.', 'two wide blocks in a row use the empty cells of the row above rather than a new one');
draws(3, 2, [B('A', 1, 2), B('B'), B('C'), B('D'), B('E'), _], 'ABC/ADE', 'a tall block uses up the cell under it');
draws(2, 2, [B('A'), _, B('C'), B('D', 1, 2)], 'AD/CD', 'one that would stick out at the bottom moves up where there is room');
draws(2, 1, [B('A'), B('B', 1, 1, -1)], 'BA', '"Order" still puts a block first');
draws(3, 1, [B('A', 9), _, _], 'AAA', 'a span is never wider than the section');
draws(3, 2, [B('a'), B('b'), B('c'), B('d'), _, B('f')], 'abc/d.f', 'a section without spans is drawn as it always was');

// ---- every section, drawn by CSS ----
// The page hands the list to the browser, whose own placement ("row", not dense) must arrive at the
// same cells: each item goes to the first place after the one before it where it fits.
const cssPlaces = (list, cols) => {
  const taken = new Set(), out = [];
  let at = 0;
  for (const { w, h } of list) {
    for (;; at++) {
      if ((at % cols) + w > cols) continue;
      let free = true;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (taken.has(at + y * cols + x)) free = false;
      if (free) break;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) taken.add(at + y * cols + x);
    out.push(at);
  }
  return out;
};
let seed = 7;
const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
const some = (tall) => {
  const cols = 1 + rnd(4), rows = 1 + rnd(4);
  const cells = Array.from({ length: cols * rows }, (_x, i) => (rnd(5) < 3 ? B('b' + i, 1 + (rnd(3) ? 0 : rnd(cols)), tall && !rnd(4) ? 1 + rnd(rows) : 1, rnd(12) ? 0 : rnd(5) - 2) : null));
  return { cols, rows, cells };
};
const bad = { css: 0, lost: 0, plain: 0, index: 0, settle: 0, settleOrder: 0, rows: 0 };
const needs = (l, cols) => Math.max(...l.map((x) => Math.floor(x.p / cols) + x.h));
for (let i = 0; i < 6000; i++) {
  const c = some(i % 2), list = laidOutCells(c), blocks = c.cells.filter(Boolean);
  if (cssPlaces(list, c.cols).join() !== list.map((x) => x.p).join()) bad.css++;
  if (list.filter((x) => x.block).map((x) => x.block.id).sort().join() !== blocks.map((b) => b.id).sort().join()) bad.lost++;
  if (!blocks.some((b) => b.style) && list.some((x) => x.index !== x.p)) bad.plain++;
  if (new Set(list.map((x) => x.index)).size !== list.length || list.some((x) => c.cells[x.index] !== x.block)) bad.index++;
  const settled = { ...c, cells: cellsFrom(seenIn(c), c.cols, c.rows) };
  // Tall blocks in a section that needs more rows than it has have no cells that draw them again.
  if ((!(i % 2) || needs(list, c.cols) <= c.rows) && picture(settled) !== picture(c)) bad.settle++;
  if (settled.cells.some((b) => b?.style && 'order' in b.style)) bad.settleOrder++;
  // Never more rows than the section would need with its blocks simply one after another.
  const one = cssPlaces(blocks.map((b) => cellSpan(b, c.cols, c.rows)), c.cols).map((p, k) => ({ p, h: cellSpan(blocks[k], c.cols, c.rows).h }));
  if (blocks.length && !blocks.some((b) => b.style?.order) && needs(list, c.cols) > Math.max(c.rows, needs(one, c.cols))) bad.rows++;
}
eq(bad.css, 0, 'the browser places every one of 6,000 sections the same way');
eq(bad.lost, 0, 'no block is lost or drawn twice');
eq(bad.plain, 0, 'a section without spans keeps every block in its own cell');
eq(bad.index, 0, 'every place names a cell of its own, and an empty one can be filled');
eq(bad.settle, 0, 'blocks put in the cells they are seen in are drawn the same');
eq(bad.settleOrder, 0, 'and none keeps an "Order"');
eq(bad.rows, 0, 'and none takes more rows than its blocks one after another would');

// ---- moving ----
const section = (id, cols, rows, cells) => ({ id, type: 'grid', span: 12, config: { cols, rows, title: '', gap: 'normal', cells } });
const site = (...pages) => ({ tabs: pages.map((blocks, i) => ({ id: 'p' + (i + 1), title: 'Page ' + (i + 1), blocks })) });
const page = (s, i = 0) => asSeen(s.tabs[i].blocks).map((b) => (b.type === 'grid' ? `[${picture(b.config)}]` : b.id)).join(' ');
const all = (s) => s.tabs.flatMap((t) => flattenBlocks(t.blocks).map((b) => b.id)).sort().join();

{ // on one page
  const s = site([B('a'), B('b'), B('c')]);
  moveBlock(s, 'c', { tab: 'p1', before: 'a' }); eq(page(s), 'c a b', 'to the top of its page');
  moveBlock(s, 'c', { tab: 'p1' }); eq(page(s), 'a b c', 'and back to the end');
  eq(moveBlock(s, 'a', { tab: 'p1', before: 'a' }), null, 'in front of itself is no move');
  eq(moveBlock(s, 'zz', { tab: 'p1' }), null, 'nor is a block that is gone');
  eq(moveBlock(s, 'a', { tab: 'zz' }), null, 'nor a page that is gone');
  eq(page(s), 'a b c', 'and nothing changed');
}
{ // the place clicked counts, whatever "Order" says
  const s = site([B('a'), B('b', 1, 1, -1), B('c')], [B('d', 1, 1, 3)]);
  eq(page(s), 'b a c', 'the page is listed as it is seen');
  moveBlock(s, 'c', { tab: 'p1', before: 'b' }); eq(page(s), 'c b a', 'in front of a block with an order of its own');
  moveBlock(s, 'b', { tab: 'p1' }); eq(page(s), 'c a b', 'a block with an order goes to the end when it is put there');
  moveBlock(s, 'a', { tab: 'p2' }); eq(page(s, 1), 'd a', 'and behind one with a higher order');
}
{ // to another page
  const s = site([B('a'), B('b')], []);
  const r = moveBlock(s, 'b', { tab: 'p2' });
  eq(page(s) + ' | ' + page(s, 1), 'a | b', 'to an empty page');
  ok(r.tab.id === 'p2' && r.arrived.length === 1 && r.arrived[0].block.id === 'b' && r.arrived[0].tab.id === 'p2', 'and says which page it is on now');
  eq(moveBlock(s, 'a', { tab: 'p1' }).arrived.length, 0, 'a move on the same page brings nobody to a new one');
  const t = { tabs: [{ id: 'p1', blocks: [B('a')] }, { id: 'p2' }] };
  moveBlock(t, 'a', { tab: 'p2' }); eq(t.tabs[1].blocks.length, 1, 'a page that never had a list of blocks gets one');
}
{ // between sections: what was asked for
  const s = site([section('g1', 3, 1, [B('T', 2), B('I'), _]), section('g2', 3, 1, [_, _, _])]);
  moveBlock(s, 'I', { grid: 'g2', cell: 2 });
  eq(page(s), '[TT.] [..I]', 'a picture moves to the cell clicked in another section');
  moveBlock(s, 'T', { grid: 'g2', cell: 0 });
  eq(page(s), '[...] [TTI]', 'a two-column text keeps its width where there is room');
  moveBlock(s, 'T', { tab: 'p1', before: 'g1' });
  eq(page(s), 'T [...] [..I]', 'out of the section, onto the page');
  eq(s.tabs[0].blocks[0].span, 6, 'where its own page width counts');
  moveBlock(s, 'T', { grid: 'g1', cell: 1 });
  eq(page(s), '[.TT] [..I]', 'and into a section again');
}
{ // no room for the width
  const s = site([section('g1', 3, 1, [B('T', 2), _, _]), section('g2', 3, 1, [B('A'), _, B('C')])]);
  moveBlock(s, 'T', { grid: 'g2', cell: 1 });
  eq(page(s), '[...] [ATC]', 'a wide block takes one cell where there is no room for it');
  ok(!s.tabs[0].blocks[1].config.cells[1].style, 'and says so in its settings');
}
{ // others keep their row
  const s = site([section('g', 3, 2, [B('A'), _, B('C'), _, _, _]), B('T', 2)]);
  moveBlock(s, 'T', { grid: 'g', cell: 1 });
  eq(page(s), '[ATC/...]', 'nobody is pushed to another row');
  const t = site([section('g', 4, 2, [B('T', 2), _, B('X'), _, B('A'), B('B'), _, _])]);
  moveBlock(t, 'T', { grid: 'g', cell: 3 });
  eq(page(t), '[.XTT/AB..]', 'but blocks of the same row make room');
}
{ // changing places
  const s = site([section('g', 3, 1, [B('T', 2), _, B('I')])]);
  moveBlock(s, 'T', { grid: 'g', cell: 2 });
  eq(page(s), '[ITT]', 'text and picture change places, each with its own width');
  moveBlock(s, 'I', { grid: 'g', cell: 1 });
  eq(page(s), '[TTI]', 'and back');
}
{ // across rows, sections and pages
  const s = site([section('g', 3, 2, [B('N', 2), _, B('Z'), B('A'), B('X'), B('B')])]);
  moveBlock(s, 'N', { grid: 'g', cell: 4 });
  eq(page(s), '[X.Z/ANB]', 'a wide block takes one cell in a full row');
  const t = site([section('g1', 2, 1, [B('A'), B('B')]), B('p')], [section('g2', 2, 1, [B('C'), B('D')])]);
  const r = moveBlock(t, 'B', { grid: 'g2', cell: 0 });
  eq(page(t) + ' | ' + page(t, 1), '[AC] p | [BD]', 'two blocks change places between two pages');
  eq(r.arrived.map((x) => x.block.id + x.tab.id).join(), 'Bp2,Cp1', 'and both are on a new page');
  moveBlock(t, 'p', { grid: 'g1', cell: 0 });
  eq(page(t), '[pC] A', 'a block of the page changes places with one in a cell');
}
{ // what a page means by order and rows is not what a section means
  const s = site([B('a', 1, 2, 5), section('g', 2, 2, [_, _, _, _])]);
  moveBlock(s, 'a', { grid: 'g', cell: 3 });
  eq(page(s), '[../.a]', 'a block that spanned two rows of the page takes one cell');
  ok(!s.tabs[0].blocks[0].config.cells[3].style, 'without the order it had on the page');
}
{ // sections and page breaks stay on the page
  const s = site([section('g1', 2, 1, [B('A'), _]), section('g2', 2, 1, [_, _]), B('k', 1, 1, 0, 'pagebreak')], []);
  eq(moveBlock(s, 'g1', { grid: 'g2', cell: 0 }), null, 'a section does not go into a section');
  eq(moveBlock(s, 'k', { grid: 'g2', cell: 0 }), null, 'nor does a page break');
  moveBlock(s, 'g1', { tab: 'p2' });
  eq(page(s, 1), '[A.]', 'a section moves to another page with what is in it');
  eq(moveBlock(s, 'A', { grid: 'g1', cell: 7 }), null, 'a cell the section does not have is no place');
}
{ // slicers that name the blocks they filter
  const S = (id, targets) => ({ id, type: 'slicer', config: { table: 'T', column: 'c', targets } });
  const s = site([S('s', ['a', 'b']), B('a'), B('b')], [B('c')]);
  moveBlock(s, 's', { tab: 'p2' });
  ok(!('targets' in s.tabs[1].blocks[1].config), 'on another page a slicer filters what it reaches there, not blocks it left');
  const t = site([section('g', 2, 1, [S('s', ['a', 'z']), B('a')]), B('z')], []);
  moveBlock(t, 'g', { tab: 'p2' });
  eq(t.tabs[1].blocks[0].config.cells[0].config.targets.join(), 'a,z', 'unless a block it names came along');
  const u = site([S('s', []), B('a')], [B('c')]);
  moveBlock(u, 's', { tab: 'p2' });
  eq(u.tabs[1].blocks[1].config.targets.length, 0, 'one that filters nothing on purpose still does');
}
{ // Add and Delete in a cell go by what is seen as well
  const g = section('g', 2, 2, [B('a'), B('b', 2), _, _]);
  eq(picture(g.config), 'a./bb', 'a wide block that found no room beside another is seen in the next row');
  addToCell(g, 1, B('x'));
  eq(picture(g.config), 'ax/bb', 'the Add button beside the first one fills that place');
  takeOut(g, 'a');
  eq(picture(g.config), '.x/bb', 'and a Delete leaves the others where they are');
  const h = section('h', 3, 2, [B('a', 2), B('b', 2), B('c', 2), _, _, _]);
  eq(picture(h.config), 'aa./bb./cc ', 'three wide blocks need a row more than the section has');
  addToCell(h, 2, B('x'));
  eq(picture(h.config), 'aax/bb./cc ', 'and Add still fills the place that was clicked');
  takeOut(h, 'b');
  eq(picture(h.config), 'aax/cc.', 'the row that is free again is used');
  const i = section('i', 3, 1, [B('a', 1, 1, 5), _, B('b')]);
  addToCell(i, 0, B('x'));
  eq(picture(i.config), 'xba', 'also where "Order" had changed the places');

  const wrong = { add: 0, others: 0, row: 0, gone: 0 };
  for (let n = 0; n < 4000; n++) {
    const tall = n % 2, c = some(tall), seen = laidOutCells(c), fits = needs(seen, c.cols) <= c.rows;
    const at = (conf) => new Map(laidOutCells(conf).filter((x) => x.block).map((x) => [x.block.id, x.p]));
    for (const e of seen) {
      const s = section('s', c.cols, c.rows, [...c.cells]), was = at(c);
      if (e.block) { takeOut(s, e.block.id); was.delete(e.block.id); } else { addToCell(s, e.p, B('x')); was.set('x', e.p); }
      const now = at(s.config);
      if ([...was.keys()].sort().join() !== [...now.keys()].sort().join()) wrong.gone++;
      if (fits && !e.block && now.get('x') !== e.p) wrong.add++;
      if (fits && [...was].some(([id, p]) => now.get(id) !== p)) wrong.others++;
      if (!fits && !tall && !e.block && Math.floor(now.get('x') / c.cols) !== Math.floor(e.p / c.cols)) wrong.row++;
    }
  }
  eq(wrong.gone, 0, 'filling and emptying every cell of 4,000 sections loses nothing');
  eq(wrong.add, 0, 'a new block is always seen in the cell that was clicked');
  eq(wrong.others, 0, 'and nobody else moves');
  eq(wrong.row, 0, 'in a section that runs over it is at least in the right row');
}
{ // the section's own size: everyone keeps the place they are seen in
  const c = { cols: 2, rows: 2, cells: [B('a'), B('b', 2), _, _] };
  const { cells } = resizeCells(cellsFrom(seenIn(c), 2, 2), 2, 2, 3, 2);
  eq(picture({ cols: 3, rows: 2, cells }), 'a../bb.', 'a column more leaves the wide block in its own row');
}
{ // copies for another page ("Save as a page")
  const S = (id, targets) => ({ id, type: 'slicer', config: { table: 'T', column: 'c', targets } });
  const kid = B('k'), g = section('g', 2, 1, [kid, S('s', ['k', 'z'])]), lone = S('t', ['z']);
  const copies = copiesOf([g, kid, lone]), ids = flattenBlocks(copies).map((b) => b.id);
  eq(new Set([...ids, 'g', 'k', 's', 't']).size, 9, 'every copy has an id of its own, also inside a section and when it is there twice');
  eq(g.config.cells[0], kid, 'the originals are left alone');
  eq(copies[0].config.cells[1].config.targets.join(), [ids[1], ids[3], 'z'].join(), 'a slicer in the copy filters the copies');
  ok(!('targets' in copies[2].config), 'and one whose blocks did not come along filters what it reaches');
  const [w] = copiesOf([{ id: 'w', type: 'widget', config: { url: 'x' } }]), [again] = copiesOf([w]);
  eq(again.config.copyOf.join(), `${w.id},w`, 'an embedded widget knows whose settings it starts with');
}
{ // anything anywhere: nothing lost, and a moved block is seen where it was put
  let lost = 0, elsewhere = 0, others = 0, grown = 0;
  for (let i = 0; i < 4000; i++) {
    const g = (id) => { const c = some(i % 3 === 0); return section(id, c.cols, c.rows, c.cells.map((b) => b && { ...b, id: id + b.id })); };
    const s = site([B('x', 1 + rnd(3)), g('g'), B('y')], [g('h')]);
    const ids = all(s);
    const pool = s.tabs.flatMap((t) => flattenBlocks(t.blocks)).filter((b) => b.type !== 'grid');
    const m = pool[rnd(pool.length)];
    const into = rnd(2) ? 'g' : 'h', grid = s.tabs[into === 'g' ? 0 : 1].blocks.find((b) => b.id === into);
    const spots = laidOutCells(grid.config).filter((c) => c.block?.id !== m.id), spot = spots[rnd(spots.length)];
    if (!spot) continue;
    const { cols, rows } = normalizeGrid(grid.config);
    const rowOf = (conf) => new Map(laidOutCells(conf).filter((c) => c.block).map((c) => [c.block.id, Math.floor(c.p / cols)]));
    const was = rowOf(grid.config), size = (conf) => Math.max(rows, ...laidOutCells(conf).map((c) => Math.floor(c.p / cols) + c.h)), had = size(grid.config);
    const swapped = spot.block?.id;
    if (!moveBlock(s, m.id, { grid: into, cell: spot.p })) { lost++; continue; }
    if (all(s) !== ids) lost++;
    const now = rowOf(grid.config);
    const fits = had === rows;   // a section that already had more blocks than room may still shuffle
    const seen = laidOutCells(grid.config).find((c) => c.block?.id === m.id), row = Math.floor(spot.p / cols), top = Math.floor(seen.p / cols);
    if (fits && !(top <= row && row < top + seen.h)) elsewhere++;
    if (fits && [...was].some(([id, r]) => id !== m.id && id !== swapped && now.get(id) !== r)) others++;
    if (fits && size(grid.config) > rows) grown++;
  }
  eq(lost, 0, '4,000 random moves lose nothing');
  eq(elsewhere, 0, 'the block is seen in the row it was put in');
  eq(others, 0, 'no other block changes its row');
  eq(grown, 0, 'and no section gets a row more');
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
