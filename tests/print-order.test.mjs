// The printout follows the page (3.24.1). A Page break moved in the editor kept its old place on the
// sheet until the widget was opened again, and so did every other block (reported on the Grist
// community forum, 2026-12-23). What nobody changed stays as it was picked or dragged.
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve as _resolve } from 'node:path';
import { readFileSync } from 'node:fs';

const ROOT = _resolve(dirname(fileURLToPath(import.meta.url)), '..');
const R = (p) => pathToFileURL(_resolve(ROOT, p)).href;
// just enough of a browser for the modules to load: nothing here is drawn
globalThis.document = { createElement: () => ({ style: {}, classList: { add() {} }, append() {}, setAttribute() {}, addEventListener() {} }), createTextNode: (t) => ({ t }) };
globalThis.window = globalThis;
const P = await import(R('src/print/printout.js'));
const O = await import(R('src/print/order.js'));
const { moveBlock } = await import(R('src/data/move.js'));

let pass = 0, fail = 0;
const eq = (name, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) pass++; else { fail++; console.log(`  FAIL ${name}\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`); } };

const text = (id, style) => ({ id, type: 'text', span: 12, config: {}, ...(style ? { style } : {}) });
const pagebreak = (id) => ({ id, type: 'pagebreak', span: 12, config: {} });
const section = (id, cols, cells) => ({ id, type: 'grid', span: 12, config: { cols, rows: Math.ceil(cells.length / cols), cells } });
const manual = () => ({ tabs: [
  { id: 'one', blocks: [text('A'), section('S', 3, [text('s1'), null, text('s2')]), text('B'), text('C'), pagebreak('P')] },
  { id: 'two', blocks: [text('D'), section('T', 2, [text('t1'), null]), text('E')] },
] });
const sheet = () => P.selection().join(' ');
// The widget draws the page, the person clicks + on these blocks (Page breaks among them), top to bottom or not.
const start = (config, ids) => { P.clear(); P.followPages(config); for (const id of ids.split(' ')) P.toggle(id, id === 'P'); return config; };
// The person edits a copy and presses Done: the page is drawn again.
const edit = (config, change) => { const next = structuredClone(config); change(next); P.followPages(next); return next; };
const move = (id, to) => (site) => { if (!moveBlock(site, id, to)) throw new Error('did not move: ' + id); };

// ---- nothing was edited: as picked ----
let site = start(manual(), 'C A B');
eq('blocks stay in the order they were picked', sheet(), 'C A B');
P.followPages(structuredClone(site));
eq('also when the page is drawn again, by Refresh for one', sheet(), 'C A B');
P.reorder(['B', 'C', 'A']); P.followPages(structuredClone(site));
eq('or in the order they were dragged into', sheet(), 'B C A');
start(manual(), 'A S B C'); P.toggle('P', true);
eq('a Page break picked last is where it is on the page: at the end', sheet(), 'A S B C P');

// ---- the report: a Page break is moved between two blocks ----
site = start(manual(), 'A S B C P');
site = edit(site, move('P', { tab: 'one', before: 'B' }));
eq('a moved Page break is in its new place', sheet(), 'A S P B C');
site = edit(site, move('P', { tab: 'one', before: 'S' }));
eq('and again', sheet(), 'A P S B C');
site = edit(site, move('C', { tab: 'one', before: 'A' }));
eq('any other block does the same', sheet(), 'C A P S B');
P.toggle('P', true); P.toggle('P', true);
eq('a Page break that is picked again goes back to its place', sheet(), 'C A P S B');

// ---- picked after the page was edited ----
site = start(manual(), 'A S C');
site = edit(site, (s) => s.tabs[0].blocks.splice(1, 0, text('N')));
eq('a new block is not in the printout by itself', sheet(), 'A S C');
P.toggle('N');
eq('picked, it is where it is on the page', sheet(), 'A N S C');
P.toggle('B');
eq('and so is every block from now on', sheet(), 'A N S B C');
P.clear(); P.toggle('C'); P.toggle('A');
eq('a new selection starts afresh, in the order of picking', sheet(), 'C A');

// ---- the order made by hand stays ----
site = start(manual(), 'A S B C P'); P.reorder(['C', 'A', 'S', 'P', 'B']);
site = edit(site, move('B', { tab: 'one', before: 'S' }));
eq('only the moved block changes its place, to its new neighbour', sheet(), 'C A B S P');
site = edit(site, (s) => { s.tabs[0].blocks[0].config.heading = 'Another text'; });
eq('an edited text moves nothing', sheet(), 'C A B S P');

// ---- pages ----
site = start(manual(), 'D E A B');
site = edit(site, move('B', { tab: 'two', before: 'E' }));
eq('a block moved to another page goes to its neighbours there', sheet(), 'D B E A');
site = edit(site, (s) => s.tabs.reverse());
eq('pages in another order leave the printout alone', sheet(), 'D B E A');
site = edit(site, (s) => s.tabs.splice(s.tabs.findIndex((t) => t.id === 'two'), 1));
eq('a deleted page takes its blocks along', sheet(), 'A');
site = edit(site, (s) => { s.tabs[0].blocks = s.tabs[0].blocks.filter((b) => b.id !== 'A'); });
eq('a deleted block is gone, and nothing is left to print', [sheet(), P.count()], ['', 0]);
P.toggle('C'); P.toggle('S');
eq('an empty selection forgets that the page was edited', sheet(), 'C S');

// ---- sections: what is in a picked section prints with it ----
site = start(manual(), 'A S B C');
site = edit(site, move('B', { grid: 'S', cell: 1 }));
eq('a block moved into a picked section does not print twice', sheet(), 'A S C');
site = edit(site, move('s2', { tab: 'one', before: 'C' }));
eq('a block moved out of it stays in the printout', sheet(), 'A S s2 C');
site = edit(site, move('s1', { grid: 'T', cell: 1 }));
eq('also when it goes into a section that was not picked', sheet(), 'A S s2 C s1');
site = start(manual(), 'S T');
site = edit(site, move('s1', { grid: 'T', cell: 1 }));
eq('from one picked section to another: nothing to do', sheet(), 'S T');
site = start(manual(), 's2 s1');
site = edit(site, move('s1', { grid: 'S', cell: 1 }));
eq('two blocks of a section, picked one by one, keep their order', sheet(), 's2 s1');

// The blocks are drawn before the printout follows, so their check marks have to hear about it.
{
  let heard = 0; const off = P.onChange(() => { heard++; });
  site = start(manual(), 'S B'); heard = 0;
  site = edit(site, move('B', { grid: 'S', cell: 1 }));
  eq('a mark that is out of date is drawn again', [sheet(), heard], ['S', 1]);
  P.followPages(structuredClone(site));
  eq('and nothing is drawn twice for no reason', heard, 1);
  off();
}

// ---- "Order" (Layout & style) counts, as on the page ----
site = start(manual(), 'A B C');
site = edit(site, (s) => { s.tabs[0].blocks.find((b) => b.id === 'C').style = { order: -1 }; });
eq('a block that Order puts first is first', sheet(), 'C A B');

// ---- the pieces ----
eq('pages as they are seen', O.pagesOf(manual())[0], { id: 'one', blocks: ['A', 'S', 's1', 's2', 'B', 'C', 'P'], section: { s1: 'S', s2: 'S' } });
eq('one block moved far leaves the others', O.unmoved(['a', 'b', 'c', 'd', 'e'], ['e', 'a', 'b', 'c', 'd']), ['a', 'b', 'c', 'd']);
eq('two that swapped, around what stayed', O.unmoved(['a', 'b', 'c', 'd'], ['d', 'b', 'c', 'a']), ['b', 'c']);
eq('an unknown block goes to the end', O.placed(['a', 'b'], 'x', [{ id: 'p', blocks: ['a', 'b'], section: {} }]), ['a', 'b', 'x']);
eq('no design at all', O.pagesOf(null), []);
// In the order of the page to begin with, the sheet is in the order of the page afterwards, whatever was changed.
{
  let seed = 7, wrong = 0;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const ids = [...'abcdefghijkl'];
  for (let i = 0; i < 400; i++) {
    const was = [{ id: 'p', blocks: ids, section: {} }], next = [...ids];
    for (let k = rnd(5); k >= 0; k--) next.splice(rnd(next.length), 0, ...next.splice(rnd(next.length), 1));
    const picked = ids.filter(() => rnd(3));
    if (O.followed(picked, was, [{ id: 'p', blocks: next, section: {} }]).join() !== next.filter((x) => picked.includes(x)).join()) wrong++;
  }
  eq('400 random edits', wrong, 0);
}

// ---- the page tells the printout ----
const src = readFileSync(_resolve(ROOT, 'src/print/printout.js'), 'utf8');
eq('every time a page is drawn', /export function mountTray\(root, config, provider, onSaveLayout\) \{\s*followPages\(config\);/.test(src), true);
eq('and the button on a Page break says what it is', /toggle\(block\.id, block\.type === 'pagebreak'\)/.test(src), true);

P.clear();
console.log(`print-order: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
