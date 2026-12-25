// Label or form (3.25.0): the arithmetic behind a page measured in millimetres.
//
// Asked for on the Grist community forum by someone who prints manuals and labels. Under test: where
// the labels of a sheet lie (checked against the margins printed on the packages), moving, turning and
// snapping, what a text says for a row, which rows are printed how often, and that a saved design with
// nonsense in it still opens.

import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve as _resolve } from 'node:path';

const ROOT = _resolve(dirname(fileURLToPath(import.meta.url)), '..');
const R = (p) => pathToFileURL(_resolve(ROOT, p)).href;
globalThis.location = { search: '?language=en' };
const M = await import(R('src/free/model.js'));
const { bindTokens } = await import(R('src/data/record.js'));
const { tablesInConfig, adaptConfigToTable } = await import(R('src/data/provider.js'));
const { ownRows } = await import(R('src/data/own-rows.js'));

let pass = 0, fail = 0;
const eq = (name, got, want) => {
  if (JSON.stringify(got) === JSON.stringify(want)) pass++;
  else { fail++; console.log(`  FAIL ${name}\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`); }
};
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log(`  FAIL ${name}`); } };
const near = (name, got, want, by = 0.02) => ok(`${name}: ${got} is not ${want}`, Math.abs(got - want) <= by);

// ---- sheets of labels ----------------------------------------------------------------------------
{
  const at = (id) => { const s = M.SHEETS.find((x) => x.id === id); return M.sheetPlan(s.lw, s.lh, { ...M.PAPER[s.paper], cols: s.cols, rows: s.rows, gapX: s.gapX, gapY: s.gapY }); };
  for (const [id, per, left, top] of [['a4-3x8', 24, 0, 0.5], ['a4-3x7', 21, 7.25, 15.15], ['a4-2x7', 14, 4.65, 15.15], ['a4-2x4', 8, 4.65, 13.1], ['a4-5x13', 65, 4.75, 10.7], ['us-3x10', 30, 4.76, 12.7], ['us-2x5', 10, 3.97, 12.7]]) {
    const p = at(id);
    eq(id + ' labels', p.per, per); near(id + ' left margin', p.spots[0].x, left); near(id + ' top margin', p.spots[0].y, top); ok(id + ' fits its paper', p.fits);
  }
  const p = at('a4-3x7');
  near('the second label is one label and one gap further', p.spots[1].x - p.spots[0].x, 66); near('the next row starts one label lower', p.spots[3].y - p.spots[0].y, 38.1);
  const moved = M.sheetPlan(63.5, 38.1, { w: 210, h: 297, cols: 3, rows: 7, gapX: 2.5, shiftX: 1.5, shiftY: -0.5 });
  near('moved right for the printer', moved.spots[0].x, 8.75); near('and up', moved.spots[0].y, 14.65);
  ok('too many labels for the paper is said', !M.sheetPlan(100, 60, { w: 210, h: 297, cols: 3, rows: 4 }).fits);
  eq('no sheet, no plan', M.sheetPlan(50, 30, null), null);
}

// ---- which rows, how often, from which place on the sheet -------------------------------------------
{
  const rows = [{ id: 1, N: 2 }, { id: 2, N: 0 }, { id: 3, N: 1 }, { id: 4, N: null }, { id: 5, N: -3 }];
  eq('each row once', M.labelsFor(rows, null).labels.map((r) => r.id), [1, 2, 3, 4, 5]);
  eq('as often as the copies column says', M.labelsFor(rows, 'N').labels.map((r) => r.id), [1, 1, 3]);
  eq('each says which copy it is, of how many', M.labelsFor(rows, 'N').nth, [[1, 2], [2, 2], [1, 1]]);
  eq('before it is printed, a page shows the number it will have', [0, 2].map((at) => M.placeInRun(rows, at, 'N')), [{ n: 0, total: 3, copy: 1, copies: 2 }, { n: 2, total: 3, copy: 1, copies: 1 }]);
  eq('...without copies its place in the rows, and alone it is the only one', [M.placeInRun(rows, 3, null), M.placeInRun([], 0, 'N')], [{ n: 3, total: 5, copy: 1, copies: 1 }, { n: 0, total: 1, copy: 1, copies: 1 }]);
  const many = M.labelsFor([{ id: 1, N: 5000 }], 'N', 10);
  eq('never more than the cap, and the rest is counted', [many.labels.length, many.all], [10, 5000]);
  const plan = M.sheetPlan(100, 60, { w: 210, h: 297, cols: 2, rows: 2 });
  const pages = M.ontoSheets(['a', 'b', 'c'], plan, 3);
  eq('from the third place on, and onto the next sheet', pages.map((p) => p.map((x) => x.label)), [['a', 'b'], ['c']]);
  eq('in the third and fourth place', pages[0].map((x) => [x.x, x.y]), plan.spots.slice(2).map((s) => [s.x, s.y]));
  eq('a start beyond the sheet is its last place', M.ontoSheets(['a'], plan, 99)[0][0].x, plan.spots[3].x);
  eq('an empty start is the first place', M.ontoSheets(['a'], plan, '')[0][0].x, plan.spots[0].x);
  const s = [{ id: 1, v: 10 }, { id: 2, v: 9 }, { id: 3, v: null }, { id: 4, v: 100 }];
  eq('numbers by size, empty ones last', M.sortRows(s, (r) => r.v).map((r) => r.id), [2, 1, 4, 3]);
  eq('largest first, empty ones still last', M.sortRows(s, (r) => r.v, true).map((r) => r.id), [4, 1, 2, 3]);
  eq('words by name, numbers in them by size', M.sortRows([{ v: 'Bin 10' }, { v: 'bin 2' }], (r) => r.v).map((r) => r.v), ['bin 2', 'Bin 10']);
}

// ---- places ------------------------------------------------------------------------------------------
{
  const i = { x: 10, y: 20, w: 40, h: 10, rot: 0 };
  eq('pulled at the right', M.resizeBox(i, 'e', 5, 3), { x: 10, y: 20, w: 45, h: 10 });
  eq('pulled at the top left, the bottom right stays', M.resizeBox(i, 'nw', -5, -2), { x: 5, y: 18, w: 45, h: 12 });
  eq('never through itself', M.resizeBox(i, 'e', -100, 0).w, M.ITEM_MIN);
  eq('a corner that keeps the proportions', M.resizeBox(i, 'se', 40, 0, true), { x: 10, y: 20, w: 80, h: 20 });
  // Turned a quarter, its right side points down: pulled down it grows, and the other end stays.
  const t = { ...i, rot: 90 }, b = M.bounds(t), c = M.bounds({ ...t, ...M.resizeBox(t, 'e', 0, 10) });
  near('turned: the upper end stays', c.y, b.y); near('turned: 10 mm longer', c.h, b.h + 10); near('turned: not moved sideways', c.x, b.x);
  const slant = { ...i, rot: 30 }, e = M.resizeBox(slant, 'e', 5 * Math.cos(Math.PI / 6), 5 * Math.sin(Math.PI / 6));
  near('at 30 degrees, pulled along its own direction', e.w, 45); eq('and no higher', e.h, 10);
  eq('angles stay between -180 and 180', [370, -190, 180, 'x', 90.04].map(M.turn), [10, 170, 180, 0, 90]);

  const page = { w: 100, h: 60 };
  const s = M.snap({ x: 29.6, y: 5, w: 40, h: 10 }, [], page, 1);
  near('settles on the middle of the page', 29.6 + s.dx, 30); eq('with a guide there', s.guides, [{ axis: 'x', at: 50 }]);
  eq('settles on another element', M.snap({ x: 12.5, y: 40, w: 5, h: 5 }, [{ x: 13, y: 2, w: 20, h: 8, rot: 0 }], page, 1).guides[0], { axis: 'x', at: 13 });
  eq('nothing near, nothing moves', M.snap({ x: 20, y: 20, w: 7, h: 7 }, [], page, 1), { dx: 0, dy: 0, guides: [] });

  const three = [{ id: 'a', x: 0, y: 0, w: 10, h: 10, rot: 0 }, { id: 'b', x: 12, y: 5, w: 10, h: 10, rot: 0 }, { id: 'c', x: 50, y: 9, w: 10, h: 10, rot: 0 }];
  const ids = (...l) => new Set(l);
  eq('one element lines up with the page', M.alignItems(three, ids('a'), 'right', page).get('a'), { x: 90, y: 0 });
  eq('several line up with each other', [...M.alignItems(three, ids('a', 'b', 'c'), 'bottom', page).values()].map((p) => p.y), [9, 9, 9]);
  eq('same gaps, first and last stay', [...M.spreadItems(three, ids('a', 'b', 'c'), 'x').values()].map((p) => p.x), [0, 25, 50]);
  eq('two have no gaps to share out', M.spreadItems(three, ids('a', 'b'), 'x').size, 0);
  const order = (where, ...l) => M.restack(three, ids(...l), where).map((x) => x.id).join('');
  eq('stacking', [order('front', 'a'), order('back', 'c'), order('up', 'a'), order('down', 'c'), order('up', 'b', 'c'), order('up', 'c')], ['bca', 'cab', 'bac', 'acb', 'abc', 'abc']);

  const put = M.nextSpot([{ x: 5, y: 5, w: 90, h: 10, rot: 0 }], 20, 10, page);
  eq('a new element goes under what is there', [put.x, put.y], [5, 16.5]);
  const gap = M.nextSpot([{ x: 0, y: 0, w: 60, h: 60, rot: 0 }], 20, 10, page);
  ok('on a page used to the bottom it goes into the first gap', gap.x >= 61 && gap.x + 20 <= 100 && gap.y < 10);
}

// ---- texts -------------------------------------------------------------------------------------------
{
  const v = { Name: 'Pump **X**', Phone: '', Mail: null, City: 'Bonn' };
  eq('part of a text in bold, a value keeps its own stars', M.textParts('Type: **%Name**!', v), [{ text: 'Type: ', bold: false }, { text: 'Pump **X**', bold: true }, { text: '!', bold: false }]);
  eq('one ** alone is two stars', M.textParts('5 ** 2', v), [{ text: '5 ** 2', bold: false }]);
  eq('lines whose columns are empty go, others stay', M.dropEmptyLines('Phone: %Phone\n%Mail %City\n\nThe end', v), '%Mail %City\n\nThe end');
  eq('bold that starts in such a line still starts', M.dropEmptyLines('**%Phone\n%City**', v), '**%City**');
  eq('a word that is no column', M.strayTokens('%Name %Nmae 100% 5%25', v), ['Nmae']);
  // through a reference: "%Customer.Street" is one name when the values have it
  const c = { ...v, Customer: 'Ada', 'Customer.Street': 'Hof 1', 'Customer.Zip': '', 'Customer.City': '' };
  eq('the street of the customer', M.textParts('%Customer.Street, %Customer.Thanks %Name.', c).map((p) => p.text).join(''), 'Hof 1, Ada.Thanks Pump **X**.');
  eq('its empty lines go too', M.dropEmptyLines('%Customer\n%Customer.Street\n%Customer.Zip %Customer.City', c), '%Customer\n%Customer.Street');
  eq('a column the other table does not have is said, after a reference only', [M.strayTokens('%Customer.Stret %Name.Stret %Customer.\n%Customer.2', c, ['Customer']), M.strayTokens('%Customr.Street', c, ['Customer'])], [['Customer.Stret'], ['Customr']]);
  eq('stars in a value count when asked for', M.textParts('Contains: %List', { List: 'sugar, **WHEAT** flour, **MILK**' }, { stars: true }), [{ text: 'Contains: sugar, ', bold: false }, { text: 'WHEAT', bold: true }, { text: ' flour, ', bold: false }, { text: 'MILK', bold: true }]);
  eq('...an odd one stays, and bold ends with its value', M.textParts('%A %B', { A: '**x** ** y', B: 'z' }, { stars: true }), [{ text: 'x', bold: true }, { text: ' ** y z', bold: false }]);
  eq('...inside a bold part everything is bold', M.textParts('**%A!**', { A: 'a **b**' }, { stars: true }).map((p) => p.bold), [true, true, true]);
  eq('the names a layout uses', M.namesIn([{ text: '%Customer.Street %copy' }, { kind: 'image', column: 'Product.Photo' }]), ['Customer.Street', 'copy', 'Product.Photo']);
  eq('...and of its own table', M.usedColumns([{ text: '%Customer.Street %copy of %copies' }, { kind: 'image', column: 'Product.Photo' }]), ['Customer', 'Product']);
  eq('the columns a layout names', M.usedColumns([{ text: '%Name on %today' }, { value: 'https://x/%SKU' }, { column: 'Photo' }, { on: { column: 'Done' }, when: { column: 'Name' } }]), ['Name', 'SKU', 'Photo', 'Done']);
}

// ---- conditions --------------------------------------------------------------------------------------
{
  const row = { Done: true, Off: false, N: 0, T: 'Yes', E: '', L: ['L', 'red', 'big'], None: ['L'], D: null };
  const is = (column, op, value) => M.holds({ column, op, value }, row, { T: 'Yes', L: 'red, big' });
  eq('has a value', ['Done', 'Off', 'N', 'T', 'E', 'L', 'None', 'D', 'gone'].map((c) => is(c, 'has')), [true, false, false, true, false, true, false, false, false]);
  eq('is empty is the opposite', ['Done', 'Off', 'E', 'gone'].map((c) => is(c, 'empty')), [false, true, true, true]);
  eq('is, in any case; one word of a list; a tick in words', [is('T', 'is', 'yes'), is('L', 'is', 'red'), is('L', 'is', 'blue'), is('Done', 'is', 'yes'), is('Off', 'is', 'true')], [true, true, false, true, false]);
  eq('is not', [is('T', 'not', 'yes'), is('T', 'not', 'no')], [false, true]);
  ok('no condition always holds', M.holds(null, row, {}));
}

// ---- what is saved, and what comes back ------------------------------------------------------------------
{
  for (const junk of [null, {}, { items: 'x' }, { items: [null, 5, { kind: 'rocket' }, {}], w: 'abc', h: -4, sheet: 7 }, { w: 1e9, h: 0, sheet: { cols: 0, rows: 1e6 } }]) {
    const f = M.normalizeFree(junk);
    ok('junk opens: ' + JSON.stringify(junk), f.w >= M.PAGE_MIN && f.w <= M.PAGE_MAX && f.h >= M.PAGE_MIN && Array.isArray(f.items) && f.items.every((i) => M.KINDS.includes(i.kind) && i.id));
  }
  eq('two elements never share an id', new Set(M.normalizeFree({ items: [{ id: 'a' }, { id: 'a' }, {}] }).items.map((i) => i.id)).size, 3);
  const nasty = M.normalizeItem({ kind: 'text', color: 'red;background:url(x)', bg: 'url(x)' });
  eq('a colour is a hex code or nothing', [nasty.color, nasty.bg], ['#000000', null]);
  for (const kind of M.KINDS) {
    const i = M.normalizeItem({ ...M.newItem(kind, { w: 85, h: 55 }), id: 'k', x: 3.25, rot: 90, when: { column: 'A', op: 'is', value: '1' } });
    eq(kind + ' comes back as it was saved', M.normalizeItem(JSON.parse(JSON.stringify(M.slimItem(i)))), i);
    ok(kind + ' fits on a small page', (() => { const n = M.newItem(kind, { w: 40, h: 20 }); return n.w <= 40 && n.h <= 20; })());
  }
  const small = M.slimItem(M.normalizeItem({ id: 'a', kind: 'text', least: 6.6, stars: true }));
  eq('a smallest size and stars are kept', [small.least, small.stars, M.normalizeItem({ kind: 'table', least: '6,5' }).least, M.normalizeItem({ kind: 'text' }).least], [6.6, true, 6.5, null]);
  eq('a plain element is saved in a few words', M.slimItem(M.normalizeItem({ id: 'a', kind: 'text', text: 'Hi', x: 1, y: 2, w: 3, h: 4 })), { id: 'a', kind: 'text', x: 1, y: 2, w: 3, h: 4, text: 'Hi' });

  const cols = [{ id: 'Photo', type: 'Attachments' }, { id: 'Price', type: 'Numeric' }, { id: 'Name', label: 'Product', type: 'Text' }, { id: 'SKU', type: 'Text' }];
  const s = M.starterItems(cols, { w: 85, h: 55 });
  eq('a first layout: a text large, the next columns under it', [s[0].text, s[1].text], ['%Name', 'Price: %Price\nSKU: %SKU']);
  for (const [w, h] of [[85, 55], [57, 32], [58, 40], [30, 15], [210, 297]]) ok(`it stays on ${w} x ${h}`, M.starterItems(cols, { w, h }).every((i) => i.x >= 0 && i.x + i.w <= w + 0.01 && i.y + i.h <= h + 0.01));
  eq('no columns, nothing on it', M.starterItems([], { w: 85, h: 55 }), []);
}

// ---- in the widget -----------------------------------------------------------------------------------------
{
  const block = { id: 'l', type: 'free', config: { table: 'Orders', items: [{ kind: 'text', text: '%Name' }, { kind: 'table', table: 'Lines' }] } };
  const site = { tabs: [{ id: 't', blocks: [{ id: 'g', type: 'grid', config: { cells: [block, null] } }] }] };
  eq('its table and the table inside it are loaded', tablesInConfig(site).sort(), ['Lines', 'Orders']);
  const bound = bindTokens(block, { Name: 'Aria' });
  eq('a printout and the slicers hand their values on', bound.config.vars.Name, 'Aria'); eq('its texts stay templates', bound.config.items[0].text, '%Name');
  const provider = { defaultTable: () => 'Mine', tables: () => [{ id: 'Mine' }], columns: () => [{ id: 'Title', type: 'Text' }, { id: 'Pages', type: 'Int' }], records: () => [{ id: 1, Title: 'A' }, { id: 2, Title: 'B' }] };
  const moved = adaptConfigToTable(site, provider).tabs[0].blocks[0].config.cells[0].config;
  eq('on a table with none of its columns it starts over', [moved.table, moved.items[0].text], ['Mine', '%Title']);
  const same = adaptConfigToTable({ tabs: [{ id: 't', blocks: [{ id: 'f', type: 'free', config: { table: 'X', w: 50, h: 30, items: [{ kind: 'text', text: '%Title %Gone' }] } }] }] }, provider).tabs[0].blocks[0].config;
  eq('on one that has some of them it stays as it was designed', same.items, [{ kind: 'text', text: '%Title %Gone' }]);
  eq('it keeps to its own rows', ownRows({ type: 'free', config: { table: 'Mine', only: { column: 'Title', is: 'one', values: ['B'] } } }, provider).records('Mine').map((r) => r.id), [2]);
}

console.log(`free-layout: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
