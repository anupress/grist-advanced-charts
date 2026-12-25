// Dates by week, month, quarter or year (3.26.0): the calendar behind it, what a chart and a breakdown
// make of it, and what a new chart starts with. Asked for in the business test of 25 December 2026:
// two years of invoices were 651 bars, one per day, and a month needed a helper column in Grist.
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve as _resolve } from 'node:path';

const ROOT = _resolve(dirname(fileURLToPath(import.meta.url)), '..');
const R = (p) => pathToFileURL(_resolve(ROOT, p)).href;
const P = await import(R('src/stats/periods.js'));
const { groupAggregate } = await import(R('src/stats/aggregate.js'));
const { computeBreakdown } = await import(R('src/render/breakdown.js'));

let pass = 0, fail = 0;
const eq = (name, got, want) => {
  if (JSON.stringify(got) === JSON.stringify(want)) pass++;
  else { fail++; console.log(`  FAIL ${name}\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`); }
};

console.log('the calendar');
eq('a day is a day, with or without a time', [P.dayOf('2026-12-25'), P.dayOf('2026-12-25T10:00')], ['2026-12-25', '2026-12-25']);
eq('anything else is none', ['', null, 'TBC', '2026-12', '2026-02-31', '2026-12-255', 20261225, ['L', 1]].map(P.dayOf), Array(8).fill(null));
// Every one of these is a known ISO 8601 week.
eq('weeks run Monday to Sunday and may belong to the other year',
  ['2026-12-20', '2026-12-21', '2026-12-31', '2027-01-03', '2027-01-04', '2024-12-30', '2023-01-01'].map((d) => P.periodKey(d, 'week')),
  ['2026-W51', '2026-W52', '2026-W53', '2026-W53', '2027-W01', '2025-W01', '2022-W52']);
eq('month, quarter, year', ['month', 'quarter', 'year'].map((u) => P.periodKey('2026-12-25', u)), ['2026-12', '2026-Q4', '2026']);
eq('and back to their days', ['2026-W53', '2028-02', '2026-Q4', '2026'].map(P.periodDays),
  [['2026-12-28', '2027-01-03'], ['2028-02-01', '2028-02-29'], ['2026-10-01', '2026-12-31'], ['2026-01-01', '2026-12-31']]);
eq('every one between two', P.periodsBetween('2026-11', '2027-02', 'month'), ['2026-11', '2026-12', '2027-01', '2027-02']);
eq('a year typed as 26 makes no list of 24,000 months', P.periodsBetween('0026-12', '2026-12', 'month'), null);
eq('the year is named when there are two', [P.periodNames(['2026-11', '2026-12']).short, P.periodNames(['2025-12', '2026-01']).short, P.periodNames(['2025-W52', '2026-W01']).short],
  [['Nov', 'Dec'], ['Dec 25', 'Jan 26'], ['W52/25', 'W1/26']]);
eq('whole in the tooltip', P.periodNames(['2026-12', '2026-Q4', '2026', '—']).long, ['December 2026', 'Q4 2026', '2026', '—']);

console.log('a chart');
const COLS = [{ id: 'Date', type: 'Date' }, { id: 'Amount', type: 'Numeric' }, { id: 'Shop', type: 'Text' }];
const rows = [
  { Date: '2026-03-09', Amount: 5, Shop: 'North' }, { Date: '2025-12-30', Amount: 10, Shop: 'North' }, { Date: '2026-01-02', Amount: 20, Shop: 'South' },
  { Date: '2026-01-30', Amount: 4, Shop: 'North' }, { Date: null, Amount: 3, Shop: 'South' }, { Date: 'TBC', Amount: 1, Shop: 'North' },
];
const chart = (o) => { const g = groupAggregate(rows, { dims: ['Date'], measures: ['Amount'], agg: 'sum', cols: COLS, ...o }); return [g.categories, ...g.series.map((s) => s.data)]; };
eq('without a period every date stays on its own, as before', chart({}), [['2025-12-30', '2026-01-02', '2026-01-30', '2026-03-09', 'TBC', '—'], [10, 20, 4, 5, 1, 3]]);
eq('by month, the empty one included, rows without a date at the end', chart({ period: 'month' }), [['2025-12', '2026-01', '2026-02', '2026-03', '—'], [10, 24, 0, 5, 4]]);
eq('an empty month has no average', chart({ period: 'month', agg: 'avg' })[1], [10, 12, null, 5, 2]);
eq('nor after renaming a group', chart({ period: 'month', agg: 'avg', labels: { 'Jan 26': 'New year' } }), [['2025-12', 'New year', '2026-02', '2026-03', '—'], [10, 12, null, 5, 2]]);
eq('renamed by any of its names', ['2026-01', 'Jan 26', 'January 2026'].map((n) => chart({ period: 'month', labels: { [n]: 'X' } })[0][1]), ['X', 'X', 'X']);
eq('a pie gets no slice of nothing', chart({ period: 'month', fillPeriods: false })[0], ['2025-12', '2026-01', '2026-03', '—']);
eq('quarters and years', [chart({ period: 'quarter' }), chart({ period: 'year' })], [[['2025-Q4', '2026-Q1', '—'], [10, 29, 4]], [['2025', '2026', '—'], [10, 29, 4]]]);
eq('weeks cross the new year', chart({ period: 'week' })[0].slice(0, 6), ['2026-W01', '2026-W02', '2026-W03', '2026-W04', '2026-W05', '2026-W06']);
eq('largest first, when asked for', chart({ period: 'month', order: 'value' }), [['2026-01', '2025-12', '2026-03', '—'], [24, 10, 5, 4]]);
eq('an order typed for another column does not mix up the months', chart({ period: 'month', order: 'custom', customOrder: ['2026-03'] })[0][0], '2025-12');
eq('a limit keeps the newest', chart({ period: 'month', limit: 3 }), [['2026-02', '2026-03', '—'], [0, 5, 4]]);
eq('...and pools what went before in front of them', chart({ period: 'month', limit: 3, otherLabel: 'Earlier' }), [['Earlier', '2026-02', '2026-03', '—'], [34, 0, 5, 4]]);
eq('without a period a limit still keeps the first', chart({ limit: 2 })[0], ['2025-12-30', '2026-01-02']);
eq('a period on a column of words does nothing', groupAggregate(rows, { dims: ['Shop'], measures: ['Amount'], cols: COLS, period: 'month' }).categories, ['North', 'South']);
eq('nor does one nobody knows', chart({ period: 'decade' })[0].length, 6);
const both = groupAggregate(rows, { dims: ['Shop', 'Date'], measures: ['Amount'], cols: COLS, seriesPeriod: 'year' });
eq('the second column by year, oldest first', both.series.map((s) => [s.name, s.data]), [['2025', [10, 0]], ['2026', [9, 20]], ['—', [1, 3]]]);
const split = groupAggregate(rows, { dims: ['Date', 'Shop'], measures: ['Amount'], cols: COLS, period: 'quarter' });
eq('months with a second column', [split.categories, ...split.series.map((s) => [s.name, s.data])], [['2025-Q4', '2026-Q1', '—'], ['North', [10, 9, 1]], ['South', [0, 20, 3]]]);

console.log('a breakdown');
const list = (o) => { const b = computeBreakdown(rows, 'Date', { col: COLS[0], ...o }); return { shown: b.shown.map(([n, c]) => `${n} ${c}`), other: b.otherCount, empty: b.empty, top: b.top, groups: b.groups }; };
eq('by month, in the order of time', list({ period: 'month' }), { shown: ['Dec 25 1', 'Jan 26 2', 'Feb 26 0', 'Mar 26 1', '— 1'], other: 0, empty: 1, top: 'Jan 26', groups: 4 });
eq('the newest ones, the rest is earlier', [list({ period: 'month', limit: 3 }).shown, list({ period: 'month', limit: 3 }).other], [['Feb 26 0', 'Mar 26 1', '— 1'], 3]);
eq('largest first', list({ period: 'month', order: 'value' }).shown, ['Jan 26 2', 'Dec 25 1', 'Mar 26 1', '— 1']);
eq('without a period, as before', list({}).shown.length, 5);

console.log('what a new chart starts with');
const daily = (n, stepDays = 1) => Array.from({ length: n }, (_, i) => ({ D: P.addDays('2024-01-01', i * stepDays) }));
eq('a month of days stays days, half a year goes by week, two by month, ten by year',
  [daily(31), daily(120), daily(700), daily(500, 8)].map((r) => P.fittingPeriod(r, 'D')), [null, 'week', 'month', 'year']);
eq('a legend gets a dozen at most', [daily(9), daily(300), daily(700), daily(500, 8)].map((r) => P.fittingPeriod(r, 'D', 12)), [null, 'month', 'quarter', 'year']);
eq('a text column of days can be grouped, a column of words cannot', [P.holdsDays({ id: 'D', type: 'Text' }, daily(3)), P.holdsDays({ id: 'D', type: 'Text' }, [{ D: 'May' }]), P.holdsDays({ id: 'D', type: 'Text' }, []), P.holdsDays({ id: 'D', type: 'DateTime:Europe/Berlin' }, [])], [true, false, false, true]);

console.log('periods that move');
const T = '2026-12-25';   // a Friday
const range = (...v) => { const r = P.movingRange(v, T); return r && `${r.from}..${r.to}`; };
eq('this week, month, quarter, year', ['week', 'month', 'quarter', 'year'].map((v) => range(v)), ['2026-12-21..2026-12-27', '2026-12-01..2026-12-31', '2026-10-01..2026-12-31', '2026-01-01..2026-12-31']);
eq('last and next', ['week-1', 'month-1', 'quarter-1', 'year-1', 'week+1', 'month+1'].map((v) => range(v)),
  ['2026-12-14..2026-12-20', '2026-11-01..2026-11-30', '2026-07-01..2026-09-30', '2025-01-01..2025-12-31', '2026-12-28..2027-01-03', '2027-01-01..2027-01-31']);
eq('a number of days, today included', [range('last', '30'), range('next', '7'), range('last', '1'), range('last')], ['2026-11-26..2026-12-25', '2026-12-25..2026-12-31', '2026-12-25..2026-12-25', '2026-11-26..2026-12-25']);
eq('open ends', [range('today'), range('past'), range('future'), range('older', '30')], ['2026-12-25..2026-12-25', '..2026-12-24', '2026-12-25..', '..2026-11-24']);
eq('one this version does not know', range('fortnight'), null);
const before = (v, today = T, soFar = true) => { const r = P.rangeBefore(v, { today, soFar }); return r && `${r.from}..${r.to}`; };
eq('a running period is compared with the same days of the one before', [before(['month']), before(['week']), before(['quarter']), before(['year'])],
  ['2026-11-01..2026-11-25', '2026-12-14..2026-12-18', '2026-07-01..2026-09-25', '2025-01-01..2025-12-25']);
eq('...the whole one when it already holds days to come', before(['month'], T, false), '2026-11-01..2026-11-30');
eq('the last of a month against a shorter one', [before(['month'], '2026-03-31'), before(['year'], '2024-02-29'), before(['quarter'], '2026-05-31')], ['2026-02-01..2026-02-28', '2023-01-01..2023-02-28', '2026-01-01..2026-02-28']);
eq('a finished one against the one before it', [before(['month-1']), before(['last', '7']), before(['today'])], ['2026-10-01..2026-10-31', '2026-12-12..2026-12-18', '2026-12-24..2026-12-24']);
eq('nothing comes before "before today"', ['past', 'future', 'older', 'next', 'week+1'].map((v) => before([v])), [null, null, null, null, null]);

console.log(`\nperiods: ${pass} passed, ${fail} failed\n`);
process.exitCode = fail ? 1 : 0;
