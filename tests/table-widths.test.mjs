// Long text on more lines, and the width of columns in a data table (3.28.0).
//   as before    a table without these settings is drawn as it was: one line per cell, cut off
//   more lines   a long text wraps; a short one, a number and a date stay on their line
//   the widths   in characters, for the column names too; a number or a date is never cut off
//   the paper    a table prints and fits as every other: these rules are for the screen
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve as _resolve } from 'node:path';

const ROOT = _resolve(dirname(fileURLToPath(import.meta.url)), '..');
const R = (p) => pathToFileURL(_resolve(ROOT, p)).href;
let pass = 0, fail = 0;
const eq = (name, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) pass++; else { fail++; console.log(`  FAIL ${name}\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`); } };
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log(`  FAIL ${name}`); } };

const { all } = await import(R('tests/page.mjs'));
const { renderLiveTable } = await import(R('src/render/livetable.js'));
const { adaptTemplateToTable } = await import(R('src/data/provider.js'));
(await import(R('src/util.js'))).setLocale('en-US', 'USD');

const LONG = 'The cooling water pump leaks at the lower flange.\nOrder a new seal first.';
const COLS = [
  { id: 'Task', label: 'Task', type: 'Text' },
  { id: 'State', label: 'State', type: 'Choice', widgetOptions: { choices: ['Open'], choiceOptions: { Open: { fillColor: '#d3f9d8' } } } },
  { id: 'Cost', label: 'Cost', type: 'Numeric', widgetOptions: { numMode: 'currency', decimals: 2 } },
  { id: 'Due', label: 'Due', type: 'Date' },
];
const ROWS = [
  { id: 1, Task: LONG, State: 'Open', Cost: 1234.5, Due: '2026-12-31' }, { id: 2, Task: '', State: '', Cost: null, Due: '' },
  { id: 3, Task: 'Sixteen letters.', State: 'Open', Cost: 1234567890.12, Due: '2026-12-31' }, { id: 4, Task: 'Seventeen letters', State: 'Open', Cost: 1, Due: '' },
  { id: 5, Task: 'Two\nlines', State: 'Open', Cost: 1, Due: '' },
];
let made = 0;
const draw = (config, ctx = {}) => renderLiveTable({ id: 'w' + made++, type: 'livetable', config: { table: 'Jobs', columns: ['Task', 'State', 'Cost', 'Due'], ...config } },
  { provider: { columns: () => COLS, records: () => ROWS }, edit: null, config: {}, ...ctx });
const tds = (card) => all(card).filter((n) => n.tagName === 'TD');
const ths = (card) => all(card).filter((n) => n.tagName === 'TH');
const rows = (card) => ROWS.map((r, i) => tds(card).slice(i * 4, i * 4 + 4));
const cls = (nodes) => nodes.map((n) => n.className);
const width = (n) => n.style['--ap-w'] || '';
const title = (n) => n.attrs.title || '';
const marks = (card) => [all(card).find((n) => /ap-livetable__scroll/.test(n.className)), all(card).find((n) => n.tagName === 'TABLE')].map((n) => n.className);

// ---- as before ----
const plain = draw({});
eq('without settings the cells and names have no mark', [cls(rows(plain)[0]), cls(ths(plain))], [['', '', 'is-num', ''], ['is-sortable', 'is-sortable', 'is-sortable is-num', 'is-sortable']]);
eq('and no width', [...tds(plain), ...ths(plain)].some(width), false);
eq('the whole text is in the tooltip', title(tds(plain)[0]), LONG);
eq('the table is not marked', marks(plain), ['ap-livetable__scroll', 'ap-livetable__table']);
eq('empty settings are none', [marks(draw({ longText: '', widths: {} })), cls(rows(draw({ widths: {} }))[0])], [['ap-livetable__scroll', 'ap-livetable__table'], ['', '', 'is-num', '']]);

// ---- more lines ----
const wrapped = draw({ longText: 'wrap' });
eq('the table is marked', marks(wrapped), ['ap-livetable__scroll is-wrapping', 'ap-livetable__table is-wrapping']);
eq('only a text of more than 16 characters is long, or one with a line break', rows(wrapped).map((r) => r[0].className), ['is-long', '', '', 'is-long', 'is-long']);
const one = (Task, config) => tds(draw(config, { provider: { columns: () => COLS, records: () => [{ id: 1, Task }] } }))[0].className;
const LINK = 'https://example.org/' + 'a'.repeat(40);
eq('a word stays whole, a web address may break', ['Die Gebäudeautomationsanlage im Keller', LINK].map((t) => one(t, { longText: 'wrap' })), ['is-long', 'is-long is-endless']);
eq('on paper too, in a column of a set width', [one(LINK, { widths: { Task: 12 } }), one(LINK, {})], ['is-sized is-capped is-endless', '']);
eq('a number and a date are not', rows(wrapped).flatMap((r) => cls(r.slice(1))).filter((c) => /is-long/.test(c)), []);
eq('the text is all there, line breaks included', rows(wrapped)[0][0].textContent, LONG);
eq('what stands there in full needs no tooltip', tds(wrapped).map(title).join(''), '');
const chips = rows(draw({ longText: 'wrap', choiceColors: true, widths: { State: 3 } }))[0][1];
eq('colored choices wrap as well', [chips.className, chips.children.map((n) => [n.className, n.textContent])], ['is-sized is-long', [['ap-livetable__choice', 'Open']]]);

// ---- the widths ----
const sized = draw({ widths: { Task: 20, Cost: 6, Due: 5 } });
eq('the names of the columns take them too', ths(sized).map(width), ['20ch', '', '6ch', '5ch']);
eq('in every row', rows(sized).map((r) => r.map(width).join()), Array(5).fill('20ch,,6ch,5ch'));
eq('a text is cut off there, a number and a date are not', cls(rows(sized)[0]), ['is-sized is-capped', '', 'is-num is-sized', 'is-sized']);
eq('the tooltip has the whole of it', title(tds(sized)[0]), LONG);
const both = draw({ longText: 'wrap', widths: { Task: 20, Cost: 6 } });
eq('with both, a text longer than its column wraps in it', rows(both).map((r) => r[0].className), ['is-sized is-long', 'is-sized', 'is-sized', 'is-sized', 'is-sized is-long']);
eq('and nothing is cut off', tds(both).some((n) => /is-capped/.test(n.className)), false);
eq('nonsense is no width', ths(draw({ widths: { Task: 0, State: -4, Cost: null, Due: 'wide' } })).map(width), ['', '', '', '']);
const tinted = tds(draw({ widths: { Task: 20 }, highlights: [{ ranges: 'A1', color: '#fff3b0' }] }))[0];
eq('a highlighted cell keeps its color', [tinted.style.backgroundColor, width(tinted), tinted.className], ['#fff3b0', '20ch', 'is-tinted is-sized is-capped']);
eq('without the sort buttons as well', ths(draw({ sortable: false, widths: { Task: 20 } })).map((n) => [n.className, width(n)])[0], ['is-sized', '20ch']);

// ---- moved to another table ----
const p = { defaultTable: () => 'Jobs', tables: () => [{ id: 'Jobs' }], columns: () => COLS };
const moved = adaptTemplateToTable({ tabs: [{ blocks: [{ type: 'livetable', config: { table: 'Jobs', columns: ['Task'], longText: 'wrap', widths: { Task: 20, Gone: 9 } } }] }] }, p).tabs[0].blocks[0].config;
eq('the width of a column that is not there goes', [moved.widths, moved.longText], [{ Task: 20 }, 'wrap']);

// ---- the paper ----
const css = readFileSync(_resolve(ROOT, 'src/styles/site.css'), 'utf8');
const own = css.split('\n').filter((l) => /is-capped|td\.is-long \{|thead th\.is-sized/.test(l));
eq('what cuts, breaks or sets a least width is for the screen', own.length >= 3 && own.filter((l) => !/pre-line !important/.test(l)).every((l) => /^  .*:where\(:not\(\.ap-sheet \*\)\)/.test(l)), true);
ok('the line breaks somebody typed are kept on paper too', /\.ap-livetable__table\.is-wrapping td\.is-long \{ white-space: pre-line !important; \}/.test(css));
ok('a number stays on one line on the screen', /\n\.ap-livetable__table td \{[^}]*white-space: nowrap/.test(css));

console.log(`table-widths: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
