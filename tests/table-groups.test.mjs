// Groups, subtotals, a total row and colors by value in a data table (3.27.0).
//   the figures   what a group is, in which order they come, what stands in its heading
//   the pages     a heading comes with its first row, and a folded group counts as one line
//   the reader    folds, searches, sorts, and finds the table again after an edit in the document
//   the file      every row names its group; a table of subtotals gives one line for each
//   the paper     every group is open, and the page planner keeps a heading with its rows
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve as _resolve } from 'node:path';

const ROOT = _resolve(dirname(fileURLToPath(import.meta.url)), '..');
const R = (p) => pathToFileURL(_resolve(ROOT, p)).href;
let pass = 0, fail = 0;
const eq = (name, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) pass++; else { fail++; console.log(`  FAIL ${name}\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`); } };
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log(`  FAIL ${name}`); } };

const { all, fire } = await import(R('tests/page.mjs'));
const { groupTable, figuresOf, figureText, firstTotal, holdsNumbers, unitsOf, linesOf } = await import(R('src/stats/table-groups.js'));
const { colorRules, movesWithToday } = await import(R('src/data/own-rows.js'));
const { renderLiveTable, hasChoiceColors } = await import(R('src/render/livetable.js'));

const ref = (id, label) => ({ id, label });
const COLS = [
  { id: 'Day', label: 'Day', type: 'Date', widgetOptions: { dateFormat: 'DD.MM.YYYY' } },
  { id: 'Project', label: 'Project', type: 'Text' },
  { id: 'State', label: 'State', type: 'Choice', widgetOptions: { choices: ['Open', 'Late', 'Paid'], choiceOptions: { Late: { fillColor: '#FF0000', textColor: '#FFFFFF' }, Paid: { fillColor: '#d3f9d8' } } } },
  { id: 'Amount', label: 'Amount', type: 'Numeric', widgetOptions: { numMode: 'currency', currency: 'EUR', decimals: 2 } },
  { id: 'Share', label: 'Share', type: 'Numeric', widgetOptions: { numMode: 'percent' } },
  { id: 'Pieces', label: 'Pieces', type: 'Int' },
  { id: 'Done', label: 'Done', type: 'Bool' },
];
const ROWS = [
  { id: 1, Day: '2026-01-15', Project: 'Roof', State: 'Paid', Amount: 0.1, Share: 0.2, Pieces: 1, Done: true },
  { id: 2, Day: '2026-03-02', Project: 'Kitchen', State: 'Open', Amount: 0.2, Share: 0.4, Pieces: 2, Done: false },
  { id: 3, Day: '2025-12-30', Project: 'Roof', State: 'Late', Amount: 200, Share: null, Pieces: 4, Done: false },
  { id: 4, Day: '', Project: '', State: 'Odd', Amount: null, Share: 0.3, Pieces: 2, Done: true },
  { id: 5, Day: '2026-03-20', Project: 'roof 10', State: 'Open', Amount: 50, Share: 0.1, Pieces: 1, Done: false },
  { id: 6, Day: '2026-03-31', Project: 'roof 9', State: 'Open', Amount: 7, Share: 0.1, Pieces: 1, Done: true },
];
const col = (id) => COLS.find((c) => c.id === id);
const group = (id, more = {}) => groupTable(ROWS, { col: col(id), cols: COLS, ...more });
const names = (groups) => groups.map((g) => `${g.name}:${g.rows.map((r) => r.id).join('')}`);
const plain = (s) => String(s).replace(/[\s  ]+/g, ' ').trim();

// ---- the groups ----
eq('text: A to Z with numbers by size, the blank ones last', names(group('Project')), ['Kitchen:2', 'Roof:13', 'roof 9:6', 'roof 10:5', 'Project: (blank):4']);
eq('turned round, the blank ones stay last', names(group('Project', { order: 'desc' })), ['roof 10:5', 'roof 9:6', 'Roof:13', 'Kitchen:2', 'Project: (blank):4']);
eq('a Choice column goes by its list in Grist, a stray value after it', names(group('State')), ['Open:256', 'Late:3', 'Paid:1', 'Odd:4']);
eq('dates by month', group('Day', { period: 'month' }).map((g) => [g.key, g.rows.length]), [['2025-12', 1], ['2026-01', 1], ['2026-03', 3], ['', 1]]);
eq('a month without a date is a group of its own, last', names(group('Day', { period: 'month' })).at(-1), 'Day: (blank):4');
eq('by quarter', names(group('Day', { period: 'quarter' })).slice(0, 2), ['Q4 2025:3', 'Q1 2026:1256']);
eq('by day, written as the column shows them', names(group('Day')).slice(0, 2), ['30.12.2025:3', '15.01.2026:1']);
eq('a period on a column that is none is ignored by the unit check', names(group('Day', { period: 'nonsense' })).length, 6);
eq('a toggle says what of', names(group('Done')), ['Done: No:235', 'Done: Yes:146']);
eq('numbers by size', names(group('Pieces')), ['Pieces: 1:156', 'Pieces: 2:24', 'Pieces: 4:3']);
const sums = [{ id: 'Amount', agg: 'sum' }];
eq('largest total first', names(group('Project', { order: 'by:Amount', totals: sums })), ['Roof:13', 'roof 10:5', 'roof 9:6', 'Kitchen:2', 'Project: (blank):4']);
eq('the total it goes by was removed: back to A to Z', names(group('Project', { order: 'by:Share', totals: sums }))[0], 'Kitchen:2');
eq('most rows first, equals A to Z', names(group('Project', { order: 'rows' })), ['Roof:13', 'Kitchen:2', 'roof 9:6', 'roof 10:5', 'Project: (blank):4']);
const same = [{ id: 1, Who: ref(7, 'Miller') }, { id: 2, Who: ref(9, 'Miller') }, { id: 3, Who: ref(7, 'Miller') }];
eq('two customers of one name are two groups', groupTable(same.map((r) => ({ ...r, Who: r.Who.id })), { col: { id: 'Who', label: 'Who', type: 'Ref:People' }, cols: [{ id: 'Who', label: 'Who', type: 'Ref:People' }] }).map((g) => g.rows.length), [2, 1]);
eq('a word in a number column stands behind the numbers', groupTable([12, 'n/a', 3, 'none', 40, 7].map((N, i) => ({ id: i + 1, N })), { col: { id: 'N', label: 'N', type: 'Numeric' }, cols: [{ id: 'N', label: 'N', type: 'Numeric' }] }).map((g) => g.key), ['3', '7', '12', '40', 'n/a', 'none']);

// ---- the figures ----
const figures = (rows, totals) => figuresOf(rows, totals, COLS);
eq('0.1 and 0.2 make 0.3', figures(ROWS.slice(0, 2), sums), { Amount: 0.3 });
eq('an average leaves out the empty ones', figures(ROWS.slice(0, 3), [{ id: 'Share', agg: 'avg' }]), { Share: 0.3 });
eq('nothing to add up is 0, nothing to average is none', figures([ROWS[3]], [{ id: 'Amount', agg: 'sum' }]).Amount, 0);
eq('and none is a dash', [figures([ROWS[3]], [{ id: 'Amount', agg: 'max' }]).Amount, figureText(null, col('Amount'), 'max')], [null, '—']);
eq('text is counted, not added', figures(ROWS, [{ id: 'Project', agg: 'countd' }]), { Project: 4 });
ok('money stays money', /^(€200\.30|200,30 €)$/.test(plain(figureText(200.3, col('Amount'), 'sum'))));
ok('a whole number can have half an average', /^1[.,]83/.test(figureText(11 / 6, col('Pieces'), 'avg')));
eq('a count is no money', figureText(3, col('Amount'), 'count'), '3');
eq('a new total: a percentage is averaged', firstTotal(col('Share')), 'avg');
eq('money is added up', firstTotal(col('Amount')), 'sum');
eq('years, numbers and places are not', ['Year', 'Jahr', 'Année', 'No.', 'Lat', 'PLZ', 'ID'].map((label) => firstTotal({ id: 'x', label, type: 'Int' })), ['', '', '', '', '', '', '']);
ok('a formula column of numbers can be added up', holdsNumbers({ id: 'F', type: 'Any' }, [{ F: 1 }, { F: null }, { F: 2.5 }]));
ok('one with words in it cannot', !holdsNumbers({ id: 'F', type: 'Any' }, [{ F: 1 }, { F: 'n/a' }]));
ok('nor an empty one', !holdsNumbers({ id: 'F', type: 'Any' }, [{ F: null }]));

// ---- pages ----
const G = group('State'), units = unitsOf(G, (g) => g.name !== 'Late');
eq('rows count, a folded group counts as one', units.map((u) => u.id), ['r2', 'r5', 'r6', 'gLate', 'r1', 'r4']);
const line = (l) => (l.row ? l.row.id : l.group.name + (l.more ? '+' : ''));
eq('a heading stands before its first row', linesOf(units.slice(0, 2)).map(line), ['Open', 2, 5]);
eq('and again where the page before broke it', linesOf(units.slice(2, 5)).map(line), ['Open+', 6, 'Late', 'Paid', 1]);
eq('without groups the lines are the rows', linesOf(ROWS.map((row) => ({ row }))).length, 6);

// ---- drawing ----
const provider = (rows = ROWS) => ({ columns: () => COLS, records: () => rows });
let made = 0;
const draw = (config, ctx = {}, id = 'b' + made++) => renderLiveTable({ id, type: 'livetable', config: { table: 'Jobs', columns: ['Project', 'State', 'Amount'], ...config } }, { provider: provider(), edit: null, config: {}, ...ctx });
const text = (n) => plain(all(n).flatMap((x) => [x.textContent, ...x.children.filter((k) => k.nodeType === 3).map((k) => k.textContent)]).filter((s) => String(s).trim()).join(' '));
const rowsOf = (card, tag = 'TBODY') => (all(card).find((x) => x.tagName === tag)?.children || []);
const heads = (card) => card.querySelectorAll('.ap-livetable__groupname').map((n) => n.textContent);
const click = (n) => n.fire('click');
const GROUPED = { group: { column: 'State' }, totals: { Amount: 'sum' } };

const card = draw(GROUPED);
eq('one heading for each group, and the total', heads(card), ['Open', 'Late', 'Paid', 'Odd', 'Total']);
eq('headings and rows', rowsOf(card).length, 4 + 6);
ok('the heading has the figure', /57[.,]20/.test(text(rowsOf(card)[0])));
ok('the last row has them all', /257[.,]30/.test(text(rowsOf(card, 'TFOOT')[0])) && /6 rows/.test(text(rowsOf(card, 'TFOOT')[0])));
eq('the name takes the columns before the first figure', rowsOf(card)[0].children.map((c) => c.attrs.colspan || c.tagName), ['2', 'TD']);
eq('a table without any of it has no such row', [draw({}).querySelectorAll('.ap-livetable__group').length, rowsOf(draw({}), 'TFOOT').length], [0, 0]);
eq('a group column that is gone is no group', heads(draw({ group: { column: 'Gone' } })), []);
eq('a total of a column that is not shown is no total', rowsOf(draw({ totals: { Pieces: 'sum' } }), 'TFOOT').length, 0);
eq('an unknown function neither', rowsOf(draw({ totals: { Amount: 'nonsense' } }), 'TFOOT').length, 0);
ok('an average says so', /Average/.test(text(rowsOf(draw({ totals: { Amount: 'avg' } }), 'TFOOT')[0])));
ok('no rows, no total row', rowsOf(draw(GROUPED, { provider: provider([]) }), 'TFOOT').length === 0);

// folding
const button = (c, name) => c.querySelectorAll('.ap-livetable__fold').find((b) => all(b).some((x) => x.textContent === name));
click(button(card, 'Open'));
eq('folded: the heading stays, the rows go', rowsOf(card).length, 4 + 3);
eq('and says so to a screen reader', button(card, 'Open').attrs['aria-expanded'], 'false');
ok('the keyboard stays on it', document.activeElement === button(card, 'Open'));
click(button(card, 'Open'));
eq('and open again', rowsOf(card).length, 10);
const shut = draw({ ...GROUPED, group: { column: 'State', show: 'folded' } });
eq('opens folded', rowsOf(shut).length, 4);
click(shut.querySelector('.ap-livetable__foldall'));
eq('all at once', rowsOf(shut).length, 10);
fire('beforeprint'); eq('on paper a folded table is open', rowsOf(card).length, 10); fire('afterprint');
const only = draw({ ...GROUPED, group: { column: 'State', show: 'totals' } });
eq('only the groups: no rows and nothing to fold', [rowsOf(only).length, only.querySelectorAll('.ap-livetable__fold').length, only.querySelectorAll('.ap-livetable__foldall').length], [4, 0, 0]);
fire('beforeprint'); eq('on paper neither', rowsOf(only).length, 4); fire('afterprint');
const paper = draw({ ...GROUPED, group: { column: 'State', show: 'folded' }, pageSize: 3 }, { sheet: true });
eq('a printout has every row and no buttons', [rowsOf(paper).length, paper.querySelectorAll('.ap-livetable__fold').length], [10, 0]);

// searching
const find = async (c, v) => { const b = c.querySelector('.ap-livetable__search'); b.value = v; b.fire('input'); await new Promise((r) => setTimeout(r, 180)); };
await find(shut, 'kitchen');
eq('a search opens the group of its hit', [heads(shut), rowsOf(shut).length], [['Open', 'Total'], 2]);
await find(shut, 'late');
eq('and finds a group by its name', heads(shut), ['Late', 'Total']);
ok('the total is that of the hits', /200[.,]00/.test(text(rowsOf(shut, 'TFOOT')[0])));
await find(shut, 'zzz');
ok('nothing found: no headings, no total', heads(shut).length === 0 && /No matching rows/.test(text(rowsOf(shut)[0])));

// what a reader did stays when somebody else saves a row
const edited = [...ROWS, { id: 7, Day: '2026-04-01', Project: 'Garden', State: 'Open', Amount: 5, Pieces: 1, Done: false }];
const first = draw({ ...GROUPED, pageSize: 2 }, {}, 'same');
click(button(first, 'Open'));
click(first.querySelector('.ap-livetable__next'));
const again = draw({ ...GROUPED, pageSize: 2 }, { provider: provider(edited) }, 'same');
eq('the page and the folded group are kept', [again.querySelector('.ap-livetable__pageno').textContent, heads(again)], ['2 / 2', ['Paid', 'Odd', 'Total']]);
eq('other settings start over', draw({ ...GROUPED, pageSize: 3 }, { provider: provider(edited) }, 'same').querySelector('.ap-livetable__pageno').textContent, '1 / 3');
await find(first, 'roof');
eq('so does the search', draw({ ...GROUPED, pageSize: 2 }, {}, 'same').querySelector('.ap-livetable__search').value === 'roof', false);

// ---- colors ----
const today = '2026-03-10', jobs = provider();
const hits = (rule) => { const [r] = colorRules({ type: 'livetable', config: { table: 'Jobs', rules: [rule] } }, jobs, today); return r ? ROWS.filter(r.hit).map((x) => x.id) : null; };
eq('values', hits({ column: 'State', is: 'one', values: ['Late', 'Odd'], color: '#ffd6d6' }), [3, 4]);
eq('a range of numbers', hits({ column: 'Amount', is: 'between', values: ['..10'], color: '#ffd6d6' }), [1, 2, 6]);
eq('before today moves with the calendar', hits({ column: 'Day', is: 'period', values: ['past'], color: '#ffd6d6' }), [1, 2, 3]);
eq('empty', hits({ column: 'Day', is: 'empty', values: [], color: '#ffd6d6' }), [4]);
eq('a rule nobody finished colors nothing', hits({ column: 'State', is: 'one', values: [], color: '#ffd6d6' }), null);
eq('a rule of a column that is gone neither', hits({ column: 'Gone', is: 'one', values: ['x'], color: '#ffd6d6' }), []);
ok('a table with such a rule is drawn again tomorrow', movesWithToday({ type: 'livetable', config: { rules: [{ column: 'Day', is: 'period', values: ['past'] }] } }));
ok('others are not', !movesWithToday({ type: 'livetable', config: { rules: [{ column: 'State', is: 'one', values: ['Late'] }] } }) && !movesWithToday({ type: 'chart', config: { rules: [{ column: 'Day', is: 'period', values: ['past'] }] } }));

const tinted = (c) => rowsOf(c).map((tr) => tr.children.map((td, i) => (td.classList.contains('is-tinted') ? i : '')).join('')).join('|');
eq('a rule colors its own cell', tinted(draw({ rules: [{ column: 'State', is: 'one', values: ['Late'], color: '#ffd6d6' }] })), '||1|||');
eq('or the whole row', tinted(draw({ rules: [{ column: 'State', is: 'one', values: ['Late'], color: '#ffd6d6', row: true }] })), '||012|||');
eq('and the whole row where its column is not shown', tinted(draw({ rules: [{ column: 'Pieces', is: 'one', values: ['4'], color: '#ffd6d6' }] })), '||012|||');
eq('sorted, the color goes with its row', tinted(draw({ defaultSort: { column: 'Amount', dir: 'desc' }, rules: [{ column: 'State', is: 'one', values: ['Late'], color: '#ffd6d6', row: true }] })).split('|').findIndex(Boolean), 0);
const orderOf = (config) => rowsOf(draw({ columns: ['Pieces', 'Project', 'Day', 'Share'], ...config })).map((tr) => tr.children.map((td) => td.textContent || '-'));
for (const [column, at] of [['Share', 3], ['Day', 2], ['Project', 1]]) for (const dir of ['asc', 'desc']) {
  eq(`sorted by ${column}, ${dir}: the empty cell comes last`, orderOf({ defaultSort: { column, dir } }).findIndex((r) => r[at] === '-'), 5);
}
eq('cells picked by their place still work', tinted(draw({ highlights: [{ ranges: 'A1,C2', color: '#1b3a5c' }] })), '0|2||||');

// the colors of a Choice column
ok('a column with colors in Grist', hasChoiceColors(col('State')) && !hasChoiceColors(col('Project')));
ok('one with choices and no colors', !hasChoiceColors({ type: 'Choice', widgetOptions: { choices: ['a'] } }));
ok('a color that is none is no color', !hasChoiceColors({ type: 'Choice', widgetOptions: { choiceOptions: { a: { fillColor: 'url(x)' } } } }));
eq('off unless asked for', draw({}).querySelectorAll('.ap-livetable__choice').length, 0);
eq('on: every filled cell of that column', draw({ choiceColors: true }).querySelectorAll('.ap-livetable__choice').map((n) => n.textContent), ['Paid', 'Open', 'Late', 'Odd', 'Open', 'Open']);

// ---- the file ----
let saved = null;
globalThis.Blob = class { constructor(parts) { saved = parts.join(''); } };
globalThis.URL.createObjectURL = () => 'blob:x'; globalThis.URL.revokeObjectURL = () => {};
const file = (c) => { saved = null; click(c.querySelector('.ap-livetable__csv')); const t = saved.replace(/^\uFEFF/, '').trim(); return (/^[^\r]*;/.test(t) ? t.replaceAll(',', '.').replaceAll(';', ',') : t).split('\r\n'); };   // German computers write ; and a decimal comma
eq('without groups the file is as it was', file(draw({}))[0], 'Project,State,Amount');
eq('a group column that is not shown comes along', file(draw({ group: { column: 'Pieces' } })).slice(0, 2), ['Pieces,Project,State,Amount', '1,Roof,Paid,0.1']);
eq('a folded table gives every row', file(draw({ group: { column: 'State', show: 'folded' } })).length, 7);
eq('only the groups: a line for each, with its figures', file(draw({ group: { column: 'State', show: 'totals' }, totals: { Amount: 'sum' } })), ['State,Rows,Amount', 'Open,3,57.2', 'Late,1,200', 'Paid,1,0.1', 'Odd,1,0']);

// ---- on paper ----
const css = readFileSync(_resolve(ROOT, 'src/styles/site.css'), 'utf8');
const print = css.slice(css.indexOf('@media print'));
ok('the total row stands once, at the end', /\.ap-livetable__table tfoot[^{]*\{[^}]*display:\s*table-row-group/.test(print));
ok('a heading does not end a page', /\.ap-livetable__group[^{]*\{[^}]*break-after:\s*avoid/.test(print));

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
