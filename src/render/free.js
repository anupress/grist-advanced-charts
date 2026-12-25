// Label or form block: one page per row of a table, at its real size, with a pager through the rows
// and its own print buttons. Drawing is free/draw.js, printing print/free-print.js.

import { el, rowLabel, showCell } from '../util.js';
import { icon } from '../assets/icons.js';
import { normalizeFree, namesIn, placeInRun, sheetPlan, labelsFor, sortRows, num, PRINT_MAX } from '../free/model.js';
import { drawPage, fitPages, pageValues } from '../free/draw.js';
import { layOut, settle, problemsIn, printHost } from '../print/free-print.js';
import { mountAttachmentImages } from './media-mount.js';

import { tr, trn } from '../i18n.js';

// Which row each block shows. Kept outside the block: live data redraws a page every few seconds, and
// someone who has paged to row 12 must not land on row 1 again.
const places = new Map();

/** The rows a layout prints, in its order. [null] for a layout without a table: one page, no row. */
export function freeRows(config, free, provider) {
  if (!free.table) return [null];
  const rows = provider.records(free.table) || [];
  if (config?.rowId != null) {   // one copy of a printout that repeats over this table
    const row = rows.find((r) => r.id === config.rowId) || (provider.baseProvider?.records(free.table) || []).find((r) => r.id === config.rowId);
    return row ? [row] : [];
  }
  const col = (provider.columns(free.table) || []).find((c) => c.id === free.sortColumn);
  return sortRows(rows, col ? (r) => (/^(Ref|Choice)/.test(col.type || '') ? showCell(r[col.id], col) : r[col.id]) : null, free.sortDesc);
}

/** How a row is called in a list of problems. */
export const rowName = (row, columns) => (row ? String(rowLabel(row, columns) ?? '') || '#' + row.id : tr('This page'));

export function renderFree(block, ctx) {
  const c = block.config || {}, free = normalizeFree(c), { provider } = ctx;
  const columns = free.table ? provider.columns(free.table) || [] : [];
  const rows = freeRows(c, free, provider), base = c.vars || {};
  const root = el('div', { class: 'ap-card ap-free' + (ctx.sheet ? ' ap-free--sheet' : ''), dataset: { blockId: block.id } });
  const say = (text) => el('div', { class: 'ap-free__empty', text });

  if (!free.items.length && !free.back) { root.append(say(tr('Nothing on this page yet. Open the block and choose “Open the designer”.'))); return root; }
  if (!rows.length) { root.append(say(tr('No rows to show. Once the table has some, there is one page for each.'))); return root; }

  let at = Math.max(0, rows.findIndex((r) => r && r.id === places.get(block.id)));
  const frame = el('div', { class: 'ap-free__frame', style: { width: `min(100%, ${free.w}mm)`, aspectRatio: `${free.w} / ${free.h}`, '--ap-free-w': free.w + 'mm' } });
  const stage = el('div', { class: 'ap-free__stage' }, [frame]);
  // A page shows the numbers it is printed with, also where rows come several times. A printout takes each once.
  const place = () => ({ ...placeInRun(rows, at, free.copiesColumn), ...(ctx.sheet ? { n: at, total: rows.length } : {}) });
  const draw = () => {
    frame.replaceChildren(drawPage(free, { provider, columns, row: rows[at], values: pageValues(rows[at], columns, { base, provider, items: free.items, ...place() }) }));
  };
  draw();
  if (ctx.sheet) { root.append(stage); return root; }

  // ---- the bar: which row, and printing ----
  const plan = sheetPlan(free.w, free.h, free.sheet);
  const { all } = labelsFor(rows, free.copiesColumn, 0);
  const box = el('input', { class: 'ap-input ap-free__no', type: 'number', min: '1', max: String(rows.length), value: String(at + 1), 'aria-label': tr('Row') });
  const start = el('input', { class: 'ap-input ap-free__no', type: 'number', min: '1', max: String(plan?.per || 1), value: '1' });
  // Without a table there is one page: on a sheet of labels it fills the rest of the sheet, or as many as asked for.
  const count = !free.table && plan ? el('input', { class: 'ap-input ap-free__no', type: 'number', min: '1', max: String(PRINT_MAX), value: String(plan.per) }) : null;
  let typed = false;
  count?.addEventListener('change', () => { typed = true; });
  start.addEventListener('change', () => { if (count && !typed) count.value = String(plan.per + 1 - Math.floor(num(start.value, 1, 1, plan.per))); });
  const go = (n) => {
    at = Math.min(rows.length - 1, Math.max(0, n));
    if (rows[at]) places.set(block.id, rows[at].id);
    box.value = String(at + 1); back.disabled = at === 0; next.disabled = at === rows.length - 1;
    draw(); fitPages(frame); mountAttachmentImages(frame); sayOne();
  };
  const step = (ic, title, by) => el('button', { class: 'ap-btn ap-btn--icon ap-btn--sm', type: 'button', title, 'aria-label': title, onClick: () => go(at + by) }, [icon(ic)]);
  const back = step('arrowLeft', tr('Previous row'), -1), next = step('arrowRight', tr('Next row'), 1);
  back.disabled = at === 0; next.disabled = at === rows.length - 1;
  box.addEventListener('change', () => go(num(box.value, at + 1) - 1));

  const notice = el('div', { class: 'ap-free__notice', role: 'status', hidden: true });
  // "Parcel 1 of 3" comes in threes: such a page is printed with its copies. Any other one is printed once.
  const counted = !!free.copiesColumn && namesIn(free.items).some((n) => n === 'copy' || n === 'copies');
  const times = () => (counted ? place().copies : 1);
  const print = async (btn, which, one) => {
    const label = btn.lastElementChild, was = label.textContent;
    btn.disabled = true; label.textContent = tr('Preparing…'); notice.hidden = true;
    const run = layOut({ free, provider, columns, rows: which, base, start: num(start.value, 1), copies: !one || times() > 1, ...(one ? { from: place().n, of: place().total } : {}) });   // one page keeps the number it shows
    try { await settle(run.host); } finally { btn.disabled = false; label.textContent = was; sayOne(); }
    const bad = problemsIn(run.host);
    if (!bad.length) { printHost(run); return; }
    // Asked before the paper is used, not found on it.
    const close = () => { run.host.remove(); notice.hidden = true; };
    const names = new Set(bad.map((p) => p.row?.id));
    notice.replaceChildren(
      el('div', { class: 'ap-free__lead' }, [icon('warning'), el('span', { text: trn('{count} row would not print right:', '{count} rows would not print right:', names.size) })]),
      el('ul', {}, bad.slice(0, 5).map((p) => el('li', {}, [
        p.row && rows.length > 1 ? el('button', { type: 'button', class: 'ap-free__jump', text: rowName(p.row, columns), onClick: () => go(rows.indexOf(p.row)) }) : el('b', { text: rowName(p.row, columns) }),
        ': ' + p.say]))),
      bad.length > 5 ? el('div', { text: tr('and {n} more', { n: bad.length - 5 }) }) : '',
      el('div', { class: 'ap-row' }, [
        el('button', { type: 'button', class: 'ap-btn ap-btn--sm', text: tr('Print anyway'), onClick: () => { notice.hidden = true; printHost(run); } }),
        el('button', { type: 'button', class: 'ap-btn ap-btn--sm ap-btn--ghost', text: tr('Cancel'), onClick: close })]));
    notice.hidden = false;
  };
  const printBtn = (text, title, which, one = false) => {
    const b = el('button', { type: 'button', class: 'ap-btn ap-btn--soft ap-btn--sm', title }, [icon('download'), el('span', { text })]);
    b.addEventListener('click', () => print(b, which(), one));
    return b;
  };
  const many = rows.length > 1 || all > 1;
  const oneBtn = many && (rows.length > 1 || !counted) ? printBtn('', '', () => [rows[at]], true) : null;
  function sayOne() {
    if (!oneBtn) return;
    oneBtn.lastElementChild.textContent = times() > 1 ? tr('Print this one × {count}', { count: times() }) : tr('Print this one');
    oneBtn.title = times() > 1 ? tr('Prints every copy of the page you see') : tr('Prints the page you see, once');
  }
  sayOne();
  const sheets = plan ? Math.ceil(Math.min(all, PRINT_MAX) / plan.per) : 0;
  const allText = all > PRINT_MAX ? tr('Print the first {count}', { count: PRINT_MAX }) : tr('Print all {count}', { count: all });
  root.append(
    el('div', { class: 'ap-free__bar', onClick: (e) => e.stopPropagation() }, [   // in the editor a click on a block opens its settings
      free.title ? el('div', { class: 'ap-free__title', text: free.title }) : null,
      rows.length > 1 ? el('div', { class: 'ap-free__pager' }, [back, box, el('span', { text: tr('of {count}', { count: rows.length }) }), next]) : null,
      el('div', { class: 'ap-free__print' }, [
        plan ? el('label', { class: 'ap-free__start' }, [el('span', { text: tr('Start at label') }), start, el('span', { text: tr('of {count}', { count: plan.per }) })]) : null,
        count ? el('label', { class: 'ap-free__start' }, [el('span', { text: tr('Copies') }), count]) : null,
        many ? oneBtn : printBtn(tr('Print'), '', () => (count ? Array(Math.floor(num(count.value, 1, 1, PRINT_MAX))).fill(null) : rows), !!count),
        many && all > 0 ? printBtn(allText, plan ? trn('On {count} sheet', 'On {count} sheets', sheets) : tr('One page per label'), () => rows) : null,
      ]),
    ]),
    notice, stage);
  return root;
}

/** Fits the texts of every label under `scope`: after the page is shown, and again when a page opens. */
export const mountFree = (scope) => fitPages(scope || document);
