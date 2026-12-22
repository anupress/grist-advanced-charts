// Slicer block: the control a reader uses to narrow the rest of the page.
//
// Everything that decides WHAT gets narrowed lives in data/slicer.js and is tested there. This file
// is only the chips: draw the choices, mark the picked ones, and ask the page to redraw when the
// selection changes. The page does the rest by handing every other block a filtered provider.
//
// Two presentations, chosen by how many choices there are unless the author says otherwise. A
// handful of regions is a row of chips you can see all of at once; two hundred clients is a menu.
// Chips are real <button>s with aria-pressed, so keyboard and screen-reader users get the same
// control as everyone else rather than a row of clickable spans.

import { el } from '../util.js';
import { icon } from '../assets/icons.js';
import { getSelection, toggleValue, clearSelection, slicerOptions, resolveFilter, rememberSelection, slicerKey, periodOrder, getRange, setRange, rangeKey, rangeOf, cascadeFor, filteredProvider } from '../data/slicer.js';
import { flattenBlocks } from '../data/grid.js';

import { tr, trn } from '../i18n.js';
const CHIP_LIMIT = 12;   // above this a row of chips stops being scannable and becomes a wall

/**
 * Two inputs for a range, dates or numbers as rangeOf (data/slicer.js) says. `onChange(from, to, wait)`
 * may redraw the page and these inputs with it, so what is being typed is held back until Enter or
 * until the focus leaves both: typing 2026 goes through the years 2, 20 and 202. A day picked in the
 * browser's calendar applies at once. `wait` is how long to hold the redraw: the click that took the
 * focus away has to land first.
 */
export function rangeInputs({ from, to }, onChange, { col = null, disabled = false, label = '' } = {}) {
  const { type, scale } = rangeOf(col) || { type: 'date', scale: 1 };
  const isDate = type === 'date';
  // 0.07 * 100 is 7.000000000000001: rounded well past what anyone types.
  const times = (v, k) => (v === '' || k === 1 ? v : String(Number((Number(v) * k).toFixed(10))));
  const input = (value) => el('input', { type, class: 'ap-slicer__end', value: times(value, scale), disabled, max: isDate ? '9999-12-31' : null, step: isDate ? null : 'any' });
  const a = input(from), b = input(to);
  const typing = new Set();
  let done = rangeKey(from, to), last = null;
  const commit = (wait = 0, entered = false) => {
    // Enter on a side typed halfway says so. On leaving, it reads as empty and the finished side applies.
    const half = entered && [a, b].find((i) => i.validity?.badInput);
    if (half) { half.reportValidity(); return; }
    typing.clear();
    // A start after the end: the side just set wins, and the other opens up.
    if (a.value && b.value && (isDate ? a.value > b.value : Number(a.value) > Number(b.value))) (last === a ? b : a).value = '';
    const ends = [times(a.value, 1 / scale), times(b.value, 1 / scale)];
    if (rangeKey(...ends) === done) return;
    done = rangeKey(...ends);
    onChange(...ends, wait);
  };
  for (const i of [a, b]) {
    i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { last = i; commit(0, true); } else if (e.key !== 'Tab') typing.add(i); });
    i.addEventListener('pointerdown', () => typing.delete(i));
    i.addEventListener('change', () => { last = i; if (!typing.has(i)) commit(); });
  }
  const unit = scale === 100 ? ' (%)' : '';
  const wrap = el('div', { class: 'ap-slicer__range', role: 'group', 'aria-label': label }, [
    el('label', {}, [el('span', { text: isDate ? tr('Start date') : tr('Minimum') + unit }), a]),
    el('label', {}, [el('span', { text: isDate ? tr('End date') : tr('Maximum') + unit }), b]),
  ]);
  wrap.addEventListener('focusout', (e) => { if (wrap.isConnected && !wrap.contains(e.relatedTarget)) commit(200); });
  return wrap;
}

export function renderSlicer(block, ctx) {
  const c = block.config || {};
  // Choices always come from the UNFILTERED table, or the menu would shrink to what is already
  // picked and there would be no way to widen a selection again.
  const base = ctx.provider?.baseProvider || ctx.provider;
  const table = c.table || ctx.config?.dataTable;
  const column = c.column;
  const live = !!ctx.slicers;          // absent in the editor, where the block is a preview
  const multi = c.multi !== false && !c.required;
  const id = slicerKey(block);

  const card = el('div', { class: 'ap-card ap-slicer', dataset: { blockId: block.id } });

  const col = column ? (base.columns(table) || []).find((x) => x.id === column) : null;
  const title = c.label || col?.label || column || tr('Filter');
  const selected = getSelection(id);

  if (!table || !column) {
    card.append(
      el('div', { class: 'ap-slicer__head' }, [el('div', { class: 'ap-slicer__title', text: title })]),
      el('div', { class: 'ap-qr__empty', text: tr('Choose a table and a column to filter by.') }),
    );
    return card;
  }

  // With `remember` on, every change (a cleared one included) is kept on this device.
  const apply = () => { if (c.remember && live) rememberSelection(id); ctx.slicers?.refresh?.(block); };

  // The column name as a label; the choices follow on the same row.
  card.append(el('div', { class: 'ap-slicer__head' }, [
    el('div', { class: 'ap-slicer__title' }, [icon('filter', 'ap-slicer__icon'), el('span', { text: title })]),
  ]));

  // The row count is the feedback that a filter applied. Without it the only sign was other blocks
  // changing somewhere further down the page, which a reader could easily miss — or misread as
  // the page being wrong. Counted on the slicer's own table with its own selection, so it is exact.
  const allRows = base.records(table) || [];
  // Set to offer only what fits the others: the choices and counts come from the rows they leave.
  const tab = c.cascade ? (ctx.config?.tabs || []).find((t) => flattenBlocks(t.blocks).some((b) => b.id === block.id)) : null;
  const choices = filteredProvider(base, cascadeFor(block, tab));
  const scoped = choices === base ? allRows : (choices.records(table) || []);
  let shown = scoped.length;
  if (selected.size) {
    const pred = resolveFilter({ table, column, values: selected, range: !!c.range }, table, base.columns(table) || [], base);
    if (pred) shown = scoped.filter(pred).length;
  }
  const tail = el('div', { class: 'ap-slicer__tail' }, [
    c.showCounts === false ? null : el('div', { class: 'ap-slicer__status', role: 'status', 'aria-live': 'polite' },
      selected.size || scoped.length < allRows.length
        ? [el('strong', { text: String(shown) }), el('span', { text: ' ' + trn('of {count} row', 'of {count} rows', allRows.length) })]
        : [el('span', { text: trn('All {count} row', 'All {count} rows', allRows.length) })]),
    selected.size && !c.required
      ? el('button', {
          class: 'ap-slicer__clear', type: 'button',
          'aria-label': tr('Clear the {title} filter', { title: title }),
          onClick: () => { clearSelection(id); apply(); },
        }, [icon('close', 'ap-slicer__icon'), el('span', { text: tr('Clear') + (selected.size > 1 ? ` (${selected.size})` : '') })])
      : null,
  ]);

  if (c.range) {
    card.append(rangeInputs(getRange(id), (from, to, wait) => { setRange(id, from, to); if (wait) setTimeout(apply, wait); else apply(); }, { col, disabled: !live, label: title }), tail);
    if (c.hint) card.append(el('div', { class: 'ap-slicer__hint', text: c.hint }));
    return card;
  }

  // The picked values are always offered, even ones the data no longer has, so whatever is
  // narrowing the page can be seen and unticked.
  let options = slicerOptions(choices, table, column, { keep: selected, ...(c.required ? { limit: Infinity } : {}) });
  // Always one value (a week, a year): newest first, since that is where the page opens, and the
  // newest 200 rather than the 200 most frequent, which in a year of daily rows were the oldest.
  if (c.required) {
    const order = periodOrder(col);
    options = options.sort((a, b) => order(b, a)).filter((o, i) => i < 200 || selected.has(o.key));
  }
  const style = c.style === 'chips' || c.style === 'dropdown' ? c.style : (options.length > CHIP_LIMIT ? 'dropdown' : 'chips');

  if (!options.length) {
    card.append(el('div', { class: 'ap-qr__empty', text: scoped.length < allRows.length ? tr('No choices fit the other filters.') : tr('No values in this column yet.') }));
    return card;
  }

  if (style === 'chips') {
    const row = el('div', { class: 'ap-slicer__chips', role: 'group', 'aria-label': title });
    for (const o of options) {
      const on = selected.has(o.key);
      row.append(el('button', {
        class: 'ap-chip ap-slicer__chip' + (on ? ' is-active' : '') + (o.missing ? ' is-missing' : ''), type: 'button',
        'aria-pressed': on ? 'true' : 'false', disabled: !live,
        title: o.missing ? tr('No rows have this value now') : null,
        dataset: { value: o.key },
        onClick: () => { if (on && c.required) return; toggleValue(id, o.key, { multi }); apply(); },
      }, [
        el('span', { text: o.label }),
        c.showCounts !== false ? el('span', { class: 'ap-slicer__count', text: String(o.count) }) : null,
      ]));
    }
    card.append(row);
  } else {
    // A native <select>: the one control every browser, keyboard and assistive tech already knows,
    // which matters more than a prettier custom menu for a list that can run to hundreds.
    const sel = el('select', {
      class: 'ap-slicer__select', multiple: multi, size: multi ? String(Math.min(8, options.length)) : null,
      'aria-label': title, disabled: !live,
    }, [
      !multi && !c.required ? el('option', { value: '', text: tr('All ({options})', { options: options.length }), selected: !selected.size }) : null,
      ...options.map((o) => el('option', {
        value: o.key, selected: selected.has(o.key),
        text: o.missing ? tr('{label} (not in the data now)', { label: o.label }) : (c.showCounts !== false ? tr('{label} ({count})', { label: o.label, count: o.count }) : o.label),
      })),
    ]);
    sel.addEventListener('change', () => {
      const picked = [...sel.selectedOptions].map((op) => op.value).filter((v) => v !== '');
      // setSelection semantics through the same door as chips, so single/multi behave alike.
      clearSelection(id);
      for (const v of picked) toggleValue(id, v, { multi: true });
      apply();
    });
    card.append(sel);
  }

  card.append(tail);
  if (c.hint) card.append(el('div', { class: 'ap-slicer__hint', text: c.hint }));
  if (c.follow && !ctx.sheet) card.append(el('div', { class: 'ap-slicer__hint', text: tr('Follows the row selected in Grist.') }));
  return card;
}
