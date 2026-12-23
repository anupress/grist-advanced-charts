// Designs saved before 3.24.0 must look the way they did. That version changed how a section lays its
// cells out, so an old design is converted once, when it is loaded (data/upgrade.js). What the old
// version drew is worked out here on its own: it handed every cell to the browser, empty or not, and
// the browser put each one in the first place after the one before it where it fits.
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = (p) => import(pathToFileURL(join(ROOT, 'src', p)).href);
const { upgradeDesign, SITE_VERSION } = await src('data/upgrade.js');
const { laidOutCells, flattenBlocks } = await src('data/grid.js');
const { TEMPLATES } = await src('data/templates/index.js');
const { DEFAULT_SITE, emptySite } = await src('data/default-site.js');
const { designSignature } = await src('util.js');
const bridge = await src('grist/bridge.js');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('  FAIL ' + msg); } };
const eq = (got, want, msg) => ok(got === want, `${msg} (got ${got}, want ${want})`);
const copy = (x) => JSON.parse(JSON.stringify(x));

const _ = null;
const B = (id, w = 1, h = 1, order = 0) => {
  const style = { ...(w > 1 ? { colSpan: w } : {}), ...(h > 1 ? { rowSpan: h } : {}), ...(order ? { order } : {}) };
  return { id, type: 'text', span: 6, config: {}, ...(Object.keys(style).length ? { style } : {}) };
};
const design = (cols, rows, cells) => ({ version: 1, tabs: [{ id: 'p1', blocks: [{ id: 'g', type: 'grid', span: 12, config: { cols, rows, title: '', gap: 'normal', cells } }] }] });
const config = (d) => d.tabs[0].blocks[0].config;

// `[[id, place], …]` as 3.23.0 drew them, and whether that took more rows than the section has.
const before = ({ cols, rows, cells }) => {
  const list = cells.map((block, i) => ({ block, i, w: block?.style?.colSpan || 1, h: block?.style?.rowSpan || 1, o: block?.style?.order || 0 })).sort((a, b) => a.o - b.o || a.i - b.i);
  const taken = new Set(), at = [];
  let p = 0, over = false;
  for (const { block, w, h } of list) {
    const covers = () => { const out = []; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out.push(p + y * cols + x); return out; };
    while ((p % cols) + w > cols || covers().some((c) => taken.has(c))) p++;
    covers().forEach((c) => taken.add(c));
    if (block) { at.push([block.id, p]); if (Math.floor(p / cols) + h > rows) over = true; }
  }
  return { at: at.join(' '), over };
};
const now = (c) => laidOutCells(c).filter((x) => x.block).map((x) => [x.block.id, x.p]).join(' ');

// ---- by example ----
const stays = (cols, rows, cells, places, msg) => {
  const d = design(cols, rows, [...cells, ...Array(cols * rows - cells.length).fill(_)]);
  eq(before(config(d)).at, places, msg + ': as it was');
  eq(now(config(upgradeDesign(d))), places, msg + ': as it is');
};
stays(3, 2, [B('H', 3), _, B('I')], 'H,0 I,4', 'a picture in the middle under a wide heading');
stays(4, 1, [B('T', 2), _, B('L')], 'T,0 L,3', 'a logo at the far right of a wide text');
stays(3, 2, [B('T', 2), _, B('I')], 'T,0 I,3', 'a picture under a wide text');
stays(3, 2, [B('T', 1, 2), B('A'), _, _, B('B')], 'T,0 A,1 B,5', 'blocks beside a tall one');
stays(2, 2, [B('A'), _, B('B', 1, 1, -1)], 'B,0 A,1', 'an order of their own');
{ // the case the new layout is for
  const d = design(3, 1, [B('T', 2), _, B('I')]), was = JSON.stringify(config(d));
  ok(before(config(d)).over, 'a wide text and a picture used to take two rows of a 3 × 1 section');
  upgradeDesign(d);
  eq(JSON.stringify(config(d)), was, 'such a section is not converted');
  eq(now(config(d)), 'T,0 I,2', 'and closes up to the one row');
}

// ---- every section ----
let seed = 11;
const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
const n = { fitted: 0, changed: 0, over: 0, touched: 0, wouldHave: 0 };
for (let i = 0; i < 6000; i++) {
  const cols = 1 + rnd(4), rows = 1 + rnd(4);
  const cells = Array.from({ length: cols * rows }, (_x, k) => (rnd(5) < 2 ? B('b' + k, 1 + (rnd(2) ? 0 : rnd(cols)), i % 2 && !rnd(4) ? 1 + rnd(rows) : 1, rnd(9) ? 0 : rnd(5) - 2) : null));
  const d = design(cols, rows, cells), was = before(config(d)), raw = JSON.stringify(config(d));
  if (!was.over && now(config(d)) !== was.at) n.wouldHave++;
  upgradeDesign(d);
  if (was.over) { n.over++; if (JSON.stringify(config(d)) !== raw) n.touched++; }
  else { n.fitted++; if (now(config(d)) !== was.at) n.changed++; }
}
ok(n.fitted > 2000 && n.over > 2000 && n.wouldHave > 150, `enough of each kind, and enough that would have changed (${JSON.stringify(n)})`);
eq(n.changed, 0, 'every section whose blocks fitted is drawn as it was');
eq(n.touched, 0, 'and one that had run over is left to the new layout');

// ---- once, and only where there is something to do ----
{
  const plain = design(3, 2, [B('a'), _, B('b'), _, _, B('c')]), was = JSON.stringify(plain.tabs);
  eq(JSON.stringify(upgradeDesign(plain).tabs), was, 'a design without wide or tall blocks stays as it is');
  eq(plain.version, SITE_VERSION, 'but says that it has been looked at');
  const fresh = { ...design(3, 2, [B('H', 3), _, B('I'), _, _, _]), version: SITE_VERSION }, same = JSON.stringify(fresh);
  eq(JSON.stringify(upgradeDesign(fresh)), same, 'a design this version saved is never converted');
  eq(upgradeDesign(null), null, 'no design is no design');
  ok(upgradeDesign({}).version === SITE_VERSION && upgradeDesign({ tabs: [null, { id: 'x' }, { blocks: [null] }] }).tabs.length === 3, 'nor does an odd one stop the page');
}
const starts = [...TEMPLATES.map((t) => t.config), DEFAULT_SITE, emptySite()];
ok(starts.length > 10 && starts.every((t) => t?.tabs?.length), `the designs the widget brings along are here (${starts.length})`);
for (const t of starts) {
  const d = copy(t), was = JSON.stringify(d.tabs);
  d.version = 1;
  const stamp = designSignature(d);
  upgradeDesign(d);
  ok(JSON.stringify(d.tabs) === was, `a template is not changed (${d.header?.title})`);
  eq(designSignature(d), stamp, 'and still counts as the template it was installed from');
}

// ---- pages made with "Save as a page" ----
{
  const S = (id, targets) => ({ id, type: 'slicer', config: { table: 'T', column: 'c', targets } });
  const g = (id, cells) => ({ id, type: 'grid', config: { cols: 2, rows: 1, cells } });
  const d = { version: 1, tabs: [
    { id: 'p1', blocks: [g('g', [B('one'), B('two')]), S('s', ['one', 'two'])] },
    { id: 'tab-x', blocks: [g('g9', [B('one'), S('q', ['one', 's', 'old'])]), B('two')] },
    { id: 'tab-y', blocks: [B('one'), B('one-2')] }] };
  const first = JSON.stringify(d.tabs[0]), again = copy(d);
  upgradeDesign(d);
  const ids = d.tabs.flatMap((t) => flattenBlocks(t.blocks).map((b) => b.id));
  eq(new Set(ids).size, ids.length, 'every block has an id of its own');
  eq(JSON.stringify(d.tabs[0]), first, 'the page the blocks came from is not changed');
  eq(ids.slice(4).join(), 'g9,one-2,q,two-2,one-3,one-2-2', 'the copies get new ids');
  eq(d.tabs[1].blocks[0].config.cells[1].config.targets.join(), 'one-2,s,old', 'and the slicer beside them follows');
  eq(JSON.stringify(upgradeDesign(again)), JSON.stringify(d), 'they are the same on every load, so nothing kept under them is lost');
  const w = () => ({ id: 'w', type: 'widget', config: { url: 'x' } });
  const e = upgradeDesign({ version: 1, tabs: [{ id: 'p1', blocks: [g('g', [w()])] }, { id: 'p2', blocks: [g('h', [w()])] }] }).tabs.map((t) => t.blocks[0].config.cells[0]);
  eq(JSON.stringify(e.map((x) => [x.id, x.config.copyOf])), '[["w",null],["w-2",["w"]]]', 'a doubled embedded widget keeps the settings both had');
}

// ---- where it happens ----
{
  const old = design(3, 2, [B('H', 3), _, B('I'), _, _, _]);
  bridge.rememberConfig(old, 'd1');
  const kept = await bridge.loadConfig('d1');
  eq(kept.version, SITE_VERSION, 'a design that is saved says which version it was made with');
  eq(now(config(kept)), 'H,0 I,3', 'and is taken as it is when it comes back');
}

console.log(`upgrade: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
