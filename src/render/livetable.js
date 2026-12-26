// Live Data Table block: a client-side searchable/sortable/paginated browser over a table's raw
// rows. Rows are already primed by the time blocks render (see data/provider.js's
// tablesInConfig), so — unlike Counter/Image/Testimonials — this needs no lazy-mount pass; all
// its interactivity (search/sort/page) is self-contained DOM event wiring set up once here.

import { el, debounce, formatCellValue, isStructuredType, showCell } from '../util.js';
import { AGGREGATIONS, COUNTING, isBlank } from '../stats/aggregate.js';
import { groupTable, figuresOf, figureText, unitsOf, linesOf } from '../stats/table-groups.js';
import { cellValues } from '../data/slicer.js';
import { colorRules } from '../data/own-rows.js';
import { icon, brandLogo } from '../assets/icons.js';
import { isDateColumn } from '../grist/dates.js';
import { downloadCsv } from './table-csv.js';
import { printOne } from './print-one.js';
import { fitOnPaper } from '../print/fit.js';

import { tr, trn } from '../i18n.js';
// Tolerates the separators people actually have in their data — "1,200", "$1,200", "45%", "(300)"
// for a negative in accounting style. parseFloat stopped at the first comma and read "1,200" as 1.
function toNumber(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return isFinite(v) ? v : null;
  let s = String(v).trim();
  const parenNegative = /^\((.*)\)$/.exec(s);
  if (parenNegative) s = '-' + parenNegative[1];
  s = s.replace(/[^0-9.eE+-]/g, '');
  const n = parseFloat(s);
  return isFinite(n) ? n : null;
}

// Spreadsheet-style column letters -> 0-indexed column position ("A"->0, "Z"->25, "AA"->26).
function colLetterToIndex(letters) {
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

// "A1:A9, B3, B4:B7, C1" -> Set of "col,row" keys (both 0-indexed). Column = position among the
// table's *currently shown* columns (left to right); row = position in the table's natural,
// as-loaded order — not the current sorted/searched view — so a highlight stays attached to the
// same data cell even after a viewer sorts or searches, instead of jumping to whatever row now
// happens to sit in that visual slot.
export function parseCellRanges(text) {
  const cells = new Set();
  for (const part of String(text || '').split(',').map((s) => s.trim()).filter(Boolean)) {
    const m = part.match(/^([A-Za-z]+)(\d+)(?::([A-Za-z]+)(\d+))?$/);
    if (!m) continue;
    const c1 = colLetterToIndex(m[1]), r1 = parseInt(m[2], 10) - 1;
    const c2 = m[3] ? colLetterToIndex(m[3]) : c1;
    const r2 = m[4] ? parseInt(m[4], 10) - 1 : r1;
    const cMin = Math.min(c1, c2), cMax = Math.max(c1, c2), rMin = Math.min(r1, r2), rMax = Math.max(r1, r2);
    for (let c = cMin; c <= cMax; c++) for (let r = rMin; r <= rMax; r++) cells.add(c + ',' + r);
  }
  return cells;
}

// A highlight only ever set a background, leaving the cell to inherit the theme's text colour.
// That reads fine in light mode and is close to invisible in dark, where near-white text lands on
// a pale pastel swatch. Deriving the foreground from the swatch's OWN luminance fixes it for both
// modes and for any colour a user picks, rather than hard-coding a dark-mode palette that would
// still break the moment someone chose a dark highlight.
//
// Relative luminance per WCAG 2.x; the 0.45 split is a little above the formal 0.179 crossover
// because these swatches are pastels and dark ink on them reads better than white.
export function readableOn(bg) {
  const raw = String(bg || '').trim().replace(/^#/, '');
  const hex = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw;
  if (!/^[0-9a-f]{6}$/i.test(hex)) return null; // named colour or rgb() — leave the text alone
  const chan = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lin = (c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const L = 0.2126 * lin(chan[0]) + 0.7152 * lin(chan[1]) + 0.0722 * lin(chan[2]);
  return L > 0.45 ? '#161923' : '#f7f8fc';
}

// Later groups paint over earlier ones where ranges overlap — simple "layers" model, matches
// how a user would expect a second highlight added afterward to take visual precedence.
function buildHighlightMap(highlights) {
  const map = new Map();
  for (const h of highlights || []) {
    if (!h?.ranges) continue;
    const color = h.color || '#fff3b0';
    for (const key of parseCellRanges(h.ranges)) map.set(key, color);
  }
  return map;
}

// The colours a Choice column has in Grist (3.27.0), as { fill, ink }, or null for a choice without one.
const HEX = /^#[0-9a-f]{3,8}$/i;
function choiceColor(col, value) {
  const all = col.widgetOptions?.choiceOptions;
  const own = all && Object.prototype.hasOwnProperty.call(all, value) ? all[value] : null;
  if (!HEX.test(own?.fillColor || '')) return null;
  return { fill: own.fillColor, ink: HEX.test(own.textColor || '') ? own.textColor : readableOn(own.fillColor) || '#161923' };
}
/** Does any choice of this column have a colour in Grist? */
export const hasChoiceColors = (col) => /^Choice/i.test(col?.type || '') && Object.keys(col.widgetOptions?.choiceOptions || {}).some((v) => choiceColor(col, v));

// Longer than any word: a web address, a key. It may break anywhere, or it would take the room of the other columns.
const ENDLESS = /[^ \t\n-]{29,}/;

// What readers did to a table: the search, the order, the page, the groups they folded. Kept outside the
// block, because every edit in the document draws the page again, and a search or a folded group was gone
// each time somebody else saved a row (free.js does the same with its row). A table whose settings have
// changed starts over.
const kept = new Map();

export function renderLiveTable(block, ctx) {
  const c = block.config || {};
  const allCols = ctx.provider.columns(c.table) || [];
  // In the order they were picked (3.10.0): Product, Origin, Price reads as chosen, not in the
  // table's own column order. Ids the table no longer has are skipped.
  const cols = c.columns?.length ? c.columns.map((id) => allCols.find((col) => col.id === id)).filter(Boolean) : allCols;
  // maxRows caps the table at the top N. Nothing sets it in a normal design — it exists for the
  // printable layout, where "the top 20 by value" is a document and all 3,000 rows is a phone
  // book. Applied before search and sort so the cap means "the first N of the table", which is
  // what someone picking a row count is actually asking for.
  const maxRows = Number(c.maxRows) > 0 ? Number(c.maxRows) : 0;
  const sourceRows = ctx.provider.records(c.table) || [];
  const allRows = maxRows ? sourceRows.slice(0, maxRows) : sourceRows;
  // The printable layout's sheet shows the page as it will print: every row, and no pager, search
  // box or buttons (a printed page has nothing to click; the Print table and Export CSV buttons
  // used to show there, reported on the Grist community forum, December 2026).
  const onSheet = !!ctx.sheet;
  const searchable = c.searchable !== false && !onSheet;
  const sortable = c.sortable !== false && !onSheet;
  const pageSize = onSheet ? Math.max(1, allRows.length) : Math.max(1, Number(c.pageSize) || 10);
  const highlightMap = buildHighlightMap(c.highlights);
  // Row identity in "natural" (as-loaded) order, keyed by object reference — stable across
  // sort/search since those only filter/reorder this same array, never clone its row objects.
  const naturalRow = new Map(allRows.map((r, i) => [r, i]));
  const isLivePage = ctx.edit === null && !onSheet;

  // Groups, totals and colours by value (3.27.0). A group column the table no longer has is no group.
  const groupCol = allCols.find((col) => col.id === c.group?.column) || null;
  const show = c.group?.show || 'open';   // open | folded | totals, the last one without the rows
  const totals = cols.map((col) => ({ id: col.id, agg: c.totals?.[col.id] })).filter((t) => AGGREGATIONS.some((a) => a.id === t.agg));
  const aggOf = new Map(totals.map((t) => [t.id, t.agg]));
  const rules = colorRules(block, ctx.provider);
  const shownIds = new Set(cols.map((col) => col.id));
  const colored = new Set(c.choiceColors ? cols.filter(hasChoiceColors).map((col) => col.id) : []);
  // Long text on more lines, and the width of columns in characters (3.28.0). Without them a cell stays what
  // it was: one line, cut off with "…".
  const wraps = c.longText === 'wrap';
  const widthOf = (col) => (c.widths?.[col.id] > 0 ? Number(c.widths[col.id]) : 0);
  const sizeOf = (col) => (widthOf(col) ? { '--ap-w': widthOf(col) + 'ch' } : null);

  const sign = JSON.stringify(c);
  let state = isLivePage ? kept.get(block.id) : null;
  if (state?.sign !== sign) {
    state = { sign, query: '', sortCol: c.defaultSort?.column || null, sortDir: c.defaultSort?.dir || 'asc', page: 0, first: null, turned: new Set(), found: new Set() };
    if (isLivePage) kept.set(block.id, state);
  }
  state.printing = false;

  // `turned` holds the groups that are not as the page opened them. A search opens them all, or its hits
  // would hide in folded groups, and has a set of its own.
  const turned = () => (state.query ? state.found : state.turned);
  // Nobody can open a group on paper, so there every one is open, as the answers of an Accordion are.
  const isOpen = (group) => show !== 'totals' && (state.printing || onSheet || (show === 'folded' && !state.query) === turned().has(group.key));
  const canFold = () => !!groupCol && show !== 'totals' && !state.printing && !onSheet;

  function visibleRows() {
    let rows = allRows;
    if (state.query) {
      const q = state.query.toLowerCase();
      // Match what the reader can see, not the value underneath it. Searching the raw value meant
      // typing "Yes" found nothing in a column showing Yes/No, and typing the "204,972" printed on
      // screen found nothing either. Both are the same bug: a search box that does not agree with
      // the table above it. The raw value is still matched too, so a stored code stays findable.
      const looked = groupCol && !shownIds.has(groupCol.id) ? [...cols, groupCol] : cols;
      const inName = new Set(groupCol ? groupsOf(rows).filter((g) => g.name.toLowerCase().includes(q)).flatMap((g) => g.rows) : []);
      rows = rows.filter((r) => inName.has(r) || looked.some((col) => {
        const raw = String(r[col.id] ?? '').toLowerCase();
        if (raw.includes(q)) return true;
        return showCell(r[col.id], col).toLowerCase().includes(q);
      }));
    }
    if (state.sortCol) rows = [...rows].sort(comparatorFor(state.sortCol, state.sortDir === 'desc' ? -1 : 1));
    return rows;
  }

  // Readers sort the rows inside the groups. Sorting by the group's own column turns the groups round.
  function groupsOf(rows) {
    const order = state.sortCol === groupCol.id ? (state.sortDir === 'desc' ? 'desc' : null) : c.group.order;
    return groupTable(rows, { col: groupCol, period: c.group.period, order, totals, cols: allCols });
  }

  // Sorting used to try parseFloat on each value and fall back to a string compare. That reads
  // "2026-11-30" as the number 2026, so every date in a year compared equal and sorting by date --
  // the most likely thing anyone does here -- silently did nothing. It also read "1,200" as 1,
  // sorting a formatted thousand below 35. Deciding once per COLUMN from its declared type, rather
  // than per value, fixes both and makes the comparator consistent instead of mixing two orderings
  // within one sort.
  function comparatorFor(colId, dir) {
    const col = allCols.find((c) => c.id === colId) || null;
    const type = col?.type || '';
    // Blanks go to the end either way. Until 3.27.0 the direction turned them round as well, and a table
    // sorted largest first began with its empty rows.
    const blankLast = (av, bv) => (av === bv ? 0 : av ? 1 : -1);

    if (isDateColumn(type)) {
      // Dates arrive as 'YYYY-MM-DD', which sorts correctly as text — but only once blanks are
      // separated out, and only comparing whole strings rather than a numeric prefix.
      return (a, b) => {
        const av = String(a[colId] ?? ''), bv = String(b[colId] ?? '');
        if (!av || !bv) return blankLast(!av, !bv);
        return (av < bv ? -1 : av > bv ? 1 : 0) * dir;
      };
    }

    if (/^(Numeric|Int|Currency)/i.test(type)) {
      return (a, b) => {
        const an = toNumber(a[colId]), bn = toNumber(b[colId]);
        if (an == null || bn == null) return blankLast(an == null, bn == null);
        return (an - bn) * dir;
      };
    }

    // Text and anything untyped. `numeric: true` gives a natural order, so "item 2" precedes
    // "item 10" and version-ish strings behave, without the old numeric/string split.
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
    // A reference holds a row id, so comparing the raw cell sorts by insertion order wearing a
    // column heading's clothes. Sorting on what the reader can actually see is the only order that
    // looks like sorting to them.
    const isRef = isStructuredType(type);
    const text = (r) => (isRef ? formatCellValue(r[colId], col) : String(r[colId] ?? ''));
    return (a, b) => {
      const av = text(a), bv = text(b);
      if (!av || !bv) return blankLast(!av, !bv);
      return collator.compare(av, bv) * dir;
    };
  }

  // Numbers belong on the right, where their digits line up and a column can be scanned for
  // magnitude. It matters most on paper, where there is no scrolling to help. Declared before
  // theadRow below, which calls headerCell() immediately — a const is in its temporal dead zone
  // until its own line runs, so declaring it after would throw on the first render.
  const isNumeric = (type) => /^(Numeric|Int|Currency)/i.test(type || '');
  const numCols = new Set(allCols.filter((col) => isNumeric(col.type)).map((col) => col.id));

  const tbody = el('tbody');
  const tfoot = totals.length ? el('tfoot') : null;
  const pager = el('div', { class: 'ap-livetable__pager' });
  const theadRow = el('tr', {}, cols.map((col) => headerCell(col)));

  // A sortable header used to be a <th> with a click handler: mouse-only, absent from the tab
  // order, and with nothing telling a screen reader which column was sorted or which way. The
  // control is a real <button> now, so it is focusable and operable by Enter/Space for free, and
  // the <th> carries aria-sort, which is the attribute assistive tech actually reads for this.
  // scope="col" ties the header to its column in a block whose whole point is tabular data.
  function headerCell(col) {
    const label = el('span', { text: col.label });
    const numCls = (numCols.has(col.id) ? ' is-num' : '') + (widthOf(col) ? ' is-sized' : '');
    if (!sortable) return el('th', { scope: 'col', class: numCls.trim() || null, style: sizeOf(col) }, [label]);

    const btn = el('button', { type: 'button', class: 'ap-livetable__sortbtn' },
      [label, icon('chevron', 'ap-livetable__sorticon')]);
    btn.addEventListener('click', () => {
      if (state.sortCol === col.id) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
      else { state.sortCol = col.id; state.sortDir = 'asc'; }
      state.page = 0;
      redraw();
    });
    return el('th', { scope: 'col', class: 'is-sortable' + numCls, style: sizeOf(col) }, [btn]);
  }

  // ---- a group's heading and the total row ----
  // The name takes the columns up to the first figure. Where the first column has one, both share its cell.
  function figureRow(cls, label, figures) {
    const at = cols.findIndex((col) => aggOf.has(col.id)), lead = at < 0 ? cols.length : Math.max(1, at);
    const figure = (col) => {
      if (!aggOf.has(col.id)) return [];
      const agg = aggOf.get(col.id), text = figureText(figures[col.id], col, agg);
      // A sum needs no word under its column. Anything else does, or an average reads like one.
      return [agg === 'sum' ? null : el('span', { class: 'ap-livetable__fn', text: AGGREGATIONS.find((a) => a.id === agg).label }), el('span', { class: 'ap-livetable__figure', text })];
    };
    return el('tr', { class: cls }, [
      el('th', { scope: 'row', colspan: String(lead) }, at === 0 ? [el('div', { class: 'ap-livetable__both' }, [label, el('span', {}, figure(cols[0]))])] : [label]),
      ...cols.slice(lead).map((col) => el('td', { class: numCols.has(col.id) ? 'is-num' : null }, figure(col))),
    ]);
  }
  const countOf = (n) => trn('{count} row', '{count} rows', n);
  const named = (name, count) => el('span', { class: 'ap-livetable__grouptext' }, [el('span', { class: 'ap-livetable__groupname', text: name }), ' ', el('span', { class: 'ap-livetable__groupcount', text: count })]);
  function groupRow({ group, more }) {
    const count = countOf(group.rows.length), words = named(group.name, more ? tr('{rows}, continued', { rows: count }) : count);
    const open = isOpen(group);
    const label = !canFold() ? el('div', { class: 'ap-livetable__grouplabel' }, [words])
      : el('button', { type: 'button', class: 'ap-livetable__grouplabel ap-livetable__fold', dataset: { key: group.key }, 'aria-expanded': open ? 'true' : 'false', onClick: () => fold(group.key) },
        [icon('chevron', 'ap-livetable__foldicon'), words]);
    return figureRow('ap-livetable__group' + (open ? '' : ' is-folded'), label, group.figures);
  }
  function fold(key) {
    const set = turned();
    if (!set.delete(key)) set.add(key);
    redraw(key);
    // The button that was pressed is a new one now. The keyboard stays on it.
    [...tbody.querySelectorAll('.ap-livetable__fold')].find((b) => b.dataset.key === key)?.focus();
  }

  function rowCells(r) {
    const rowN = naturalRow.get(r);
    // Later rules paint over earlier ones, and a cell picked by its place over them all.
    const hits = rules.filter((rule) => rule.hit(r));
    return cols.map((col, ci) => {
      const byRule = hits.filter((rule) => rule.row || rule.column === col.id || !shownIds.has(rule.column)).pop();
      const hl = (highlightMap.size && rowN != null ? highlightMap.get(ci + ',' + rowN) : null) || byRule?.color;
      let style = null;
      if (hl) {
        style = { backgroundColor: hl };
        const fg = readableOn(hl);
        if (fg) style.color = fg; // keeps the text legible against the swatch in either mode
      }
      const shown = showCell(r[col.id], col);
      const chips = colored.has(col.id) && !isBlank(r[col.id]) ? cellValues(r[col.id]).map(String) : null;
      // Half a number is a wrong number, and half a date a wrong date: no width cuts them off or breaks them.
      const width = widthOf(col), whole = numCols.has(col.id) || isDateColumn(col.type);
      const long = wraps && !whole && (shown.length > (width || 16) || shown.includes('\n'));
      const cls = [numCols.has(col.id) ? 'is-num' : '', hl ? 'is-tinted' : '', width ? 'is-sized' : '',
        width && !wraps && !whole ? 'is-capped' : '', long ? 'is-long' : '',
        (wraps || width) && !whole && ENDLESS.test(shown) ? 'is-endless' : ''].filter(Boolean).join(' ');
      // A choice without a colour gets a plain chip, as in Grist, or it would stand askew under the others.
      return el('td', { class: cls || null, title: wraps ? null : shown, style: width ? { ...style, ...sizeOf(col) } : style, text: chips ? null : shown }, (chips || []).map((v) => {
        const paint = choiceColor(col, v);
        return el('span', { class: 'ap-livetable__choice', text: v, style: paint ? { backgroundColor: paint.fill, color: paint.ink } : {} });
      }));
    });
  }

  /** `at` names the group that was just folded or opened: the page goes where its heading is. */
  function redraw(at = null) {
    const rows = visibleRows();
    const groups = groupCol ? groupsOf(rows) : null;
    const units = groups ? unitsOf(groups, isOpen) : rows.map((row) => ({ row, id: 'r' + row.id }));
    const totalPages = Math.max(1, Math.ceil(units.length / pageSize));
    // Drawn again, a table stays with the row its page began with, or starts over where that row is gone.
    if (state.first != null && at == null) { state.page = Math.floor(Math.max(0, units.findIndex((u) => u.id === state.first)) / pageSize); state.first = null; }
    state.page = Math.min(state.page, totalPages - 1);
    // On paper the pager is meaningless — there is nothing to click — so printing gets every row.
    // The print stylesheet could only ever style what was in the DOM, and that was one page of
    // ten, so "Print / Save as PDF" on a 200-row ledger produced a ten-row document that looked
    // deliberate. Search is still honoured: printing a filtered view prints the filtered rows.
    const onPage = (n) => units.slice(n * pageSize, (n + 1) * pageSize);
    if (at != null && !onPage(state.page).some((u) => u.group.key === at)) state.page = Math.floor(units.findIndex((u) => u.group.key === at) / pageSize);
    const lines = linesOf(state.printing ? units : onPage(state.page));

    tbody.replaceChildren(...(lines.length
      ? lines.map((line) => (line.row ? el('tr', {}, rowCells(line.row)) : groupRow(line)))
      : [el('tr', {}, [el('td', { class: 'ap-muted', colspan: String(cols.length || 1), text: tr('No matching rows.') })])]));
    if (tfoot) {
      tfoot.replaceChildren(...(rows.length ? [figureRow('ap-livetable__total', el('div', { class: 'ap-livetable__grouplabel' }, [named(tr('Total'), countOf(rows.length))]), figuresOf(rows, totals, allCols))] : []));
    }

    const anyOpen = groups?.some(isOpen);
    pager.replaceChildren(
      el('span', { class: 'ap-muted', text: groups ? tr('{rows} in {groups}', { rows: countOf(rows.length), groups: trn('{count} group', '{count} groups', groups.length) }) : countOf(rows.length) }),
      ...(groups?.length > 1 && canFold() ? [el('button', { class: 'ap-btn ap-btn--ghost ap-btn--sm ap-livetable__foldall', type: 'button', text: anyOpen ? tr('Fold all') : tr('Unfold all'),
        onClick: () => {
          const set = turned(), byDefault = !(show === 'folded' && !state.query);
          set.clear();
          if (byDefault === anyOpen) for (const g of groups) set.add(g.key);
          state.page = 0;
          redraw();
          pager.querySelector('.ap-livetable__foldall')?.focus();
        } })] : []),
      el('div', { class: 'ap-row' }, [
        el('button', { class: 'ap-btn ap-btn--icon ap-btn--sm ap-livetable__prev', 'aria-label': tr('Previous page'), disabled: state.page <= 0,
          onClick: () => { state.page--; redraw(); } }, [icon('chevron')]),
        el('span', { class: 'ap-livetable__pageno', text: `${state.page + 1} / ${totalPages}` }),
        el('button', { class: 'ap-btn ap-btn--icon ap-btn--sm ap-livetable__next', 'aria-label': tr('Next page'), disabled: state.page >= totalPages - 1,
          onClick: () => { state.page++; redraw(); } }, [icon('chevron')]),
      ]),
    );

    [...theadRow.children].forEach((th, i) => {
      const isSorted = cols[i]?.id === state.sortCol;
      th.classList.toggle('is-sorted', isSorted);
      if (isSorted) th.dataset.dir = state.sortDir; else delete th.dataset.dir;
      // aria-sort belongs on the header cell, not the button, and only the sorted one carries it.
      if (isSorted) th.setAttribute('aria-sort', state.sortDir === 'desc' ? 'descending' : 'ascending');
      else if (sortable) th.setAttribute('aria-sort', 'none');
    });
    // On the first page a table stays at its start, wherever its first row goes.
    if (!state.printing) state.keep = state.page ? units[state.page * pageSize]?.id ?? null : null;
  }

  const searchInput = searchable ? el('input', { class: 'ap-input ap-livetable__search', type: 'search', placeholder: tr('Search…') }) : null;
  if (searchInput) {
    // Debounced: redrawing on every keystroke re-filtered and re-sorted the whole table per
    // character, which is felt on any table big enough to want a search box in the first place.
    const apply = debounce(() => { state.query = searchInput.value; state.found.clear(); state.page = 0; redraw(); }, 120);
    searchInput.value = state.query;
    searchInput.addEventListener('input', apply);
  }

  state.first = state.keep ?? null;
  redraw();

  // A heading for "Print table", and for nothing else.
  //
  // Printing the page around this table produced three sheets of dashboard — hero, charts and all,
  // with the chart canvases rasterised in — when what was wanted was the ledger. Isolating the
  // table fixes that but leaves a bare grid with no indication of what it is, so the printed sheet
  // gets a header of its own: the same mark and name the site header shows, the table's title, and
  // when it was run. A ledger that leaves the building has to say what it is and when it was true.
  //
  // A page or a printout says so itself. There the table prints what the reader sees, its title and
  // its rows. Until 3.24.1 every table in a printed manual came with "1 row · 23 Dec 2026" above it,
  // and one without a title with the name of its Grist table, neither of which the preview had
  // shown (asked about on the Grist community forum, December 2026).
  const brand = ctx.config?.header || {};
  const reportHead = !isLivePage ? null : el('div', { class: 'ap-livetable__report' }, [
    el('div', { class: 'ap-livetable__reportbrand' }, [
      el('span', { class: 'ap-livetable__reportlogo' },
        [brand.logoData ? el('img', { src: brand.logoData, alt: '' }) : brandLogo(34)]),
      el('span', { class: 'ap-livetable__reportname', text: ctx.brandName ?? brand.title ?? '' }),
    ]),
    el('div', { class: 'ap-livetable__reportmeta' }, [
      el('div', { class: 'ap-livetable__reporttitle', text: c.title || c.table || tr('Report') }),
      el('div', { class: 'ap-livetable__reportdate' }),
    ]),
  ]);
  // The search box stays off the paper, so a page printed while someone is searching has to say why
  // rows are missing.
  const searched = searchInput ? el('div', { class: 'ap-livetable__searched' }) : null;
  const stampReport = () => {
    const filtered = state.query ? tr('filtered on “{query}”', { query: state.query }) : '';
    if (searched) searched.textContent = filtered;
    if (!reportHead) return;
    const d = new Date();
    const when = `${d.getDate()} ${[tr('Jan'), tr('Feb'), tr('Mar'), tr('Apr'), tr('May'), tr('Jun'), tr('Jul'), tr('Aug'), tr('Sep'), tr('Oct'), tr('Nov'), tr('Dec')][d.getMonth()]} ${d.getFullYear()}`;
    reportHead.querySelector('.ap-livetable__reportdate').textContent =
      [trn('{count} row', '{count} rows', visibleRows().length), filtered, when].filter(Boolean).join(' · ');
  };

  const printBtn = isLivePage
    ? el('button', {
        class: 'ap-btn ap-btn--soft ap-btn--sm ap-livetable__print', type: 'button',
        title: tr('Prints this table on its own — every row, without the rest of the page'),
      }, [icon('download'), el('span', { text: tr('Print table') })])
    : null;
  const csvBtn = isLivePage
    ? el('button', {
        class: 'ap-btn ap-btn--soft ap-btn--sm ap-livetable__csv', type: 'button',
        title: tr('Downloads every row shown here, after search and filters, as a CSV file'),
      }, [icon('csv'), el('span', { text: tr('Export CSV') })])
    : null;
  // every page of the table, as searched and sorted on screen
  if (csvBtn) csvBtn.addEventListener('click', () => downloadCsv(c.title || c.table, ...csvRows()));

  // The rows as the groups have them. On the page a heading names the group; in the file every row has
  // to, so its column comes along. A table of subtotals gives a line for each group instead.
  function csvRows() {
    const rows = visibleRows();
    if (!groupCol) return [cols, rows];
    const groups = groupsOf(rows);
    if (show !== 'totals') return [shownIds.has(groupCol.id) ? cols : [groupCol, ...cols], groups.flatMap((g) => g.rows)];
    const figures = totals.map(({ id, agg }) => {
      const col = cols.find((x) => x.id === id), word = AGGREGATIONS.find((a) => a.id === agg).label;
      return { id, label: agg === 'sum' ? col.label : `${col.label} (${word})`, type: 'Numeric', widgetOptions: COUNTING.has(agg) ? null : col.widgetOptions };
    });
    return [[{ id: '#name', label: groupCol.label, type: 'Text' }, { id: '#rows', label: tr('Rows'), type: 'Int' }, ...figures],
      groups.map((g) => ({ '#name': g.name, '#rows': g.rows.length, ...g.figures }))];
  }

  const table = el('table', { class: 'ap-livetable__table' + (wraps ? ' is-wrapping' : '') + (canFold() ? ' has-folds' : show === 'totals' ? ' is-summary' : '') }, [el('thead', {}, [theadRow]), tbody, tfoot]);
  const card = el('div', { class: 'ap-card ap-livetable', dataset: { blockId: block.id } }, [
    reportHead,
    (c.title || searchInput || printBtn) ? el('div', { class: 'ap-livetable__head' + (c.title ? '' : ' is-untitled') }, [
      c.title ? el('div', { class: 'ap-livetable__title', text: c.title }) : el('span'),
      searchInput,
      printBtn ? el('div', { class: 'ap-livetable__actions' }, [printBtn, csvBtn]) : null,
    ]) : null,
    searched,
    el('div', { class: 'ap-livetable__scroll' + (wraps ? ' is-wrapping' : '') }, [table]),
    onSheet ? null : pager,
  ]);

  if (printBtn) printBtn.addEventListener('click', () => printOne(card));

  // Expand to every row for the duration of the print, then put the pager back.
  //
  // The listeners are on window because that is where the events fire, and they un-register
  // themselves once the card leaves the document — a tab switch or a re-render would otherwise
  // leave one behind per table, redrawing detached nodes on every subsequent print.
  const onBefore = () => {
    if (!card.isConnected) { window.removeEventListener('beforeprint', onBefore); window.removeEventListener('afterprint', onAfter); return; }
    state.printing = true; redraw();
    stampReport(); // the row count and the timestamp are only true at the moment of printing
    fitOnPaper(table); // every row counts: the longest word can be on the last page
  };
  const onAfter = () => {
    if (!card.isConnected) { window.removeEventListener('beforeprint', onBefore); window.removeEventListener('afterprint', onAfter); return; }
    state.printing = false; redraw();
  };
  window.addEventListener('beforeprint', onBefore);
  window.addEventListener('afterprint', onAfter);
  card._apPrintAll = { onBefore, onAfter }; // exposed for the tests

  return card;
}
