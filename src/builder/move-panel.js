// The Move panel: a page as a list of its blocks, with every place the block can go as something to
// click. Dragging covers the order of one page; it cannot reach another page, and it does not say
// where in a section a block would land. What a move does is data/move.js.

import { el } from '../util.js';
import { openDrawer, closeDrawer, field, selectInput, ghostBtn } from './ui.js';
import { blockLabel } from './block-catalog.js';
import { asSeen } from '../data/move.js';
import { normalizeGrid, laidOutCells, fitsInCell } from '../data/grid.js';
import { tr } from '../i18n.js';

const nameOf = (b) => { const { name, kind } = blockLabel(b); return name || kind; };

/** `onMove` gets the place that was clicked, as `moveBlock` takes it. */
export function openMovePanel({ site, block, tabId, onMove }) {
  const mine = (b) => b?.id === block.id;
  const tag = () => el('span', { class: 'ap-move__tag', text: tr('This block') });
  const place = (cls, to, say, children, size) => el('button', { class: cls, type: 'button', title: say, 'aria-label': say, style: size, onClick: () => onMove(to) }, children);

  const head = (b) => {
    const { name, kind } = blockLabel(b);
    return [el('span', { class: 'ap-move__name', text: name || kind }), mine(b) ? tag() : name ? el('span', { class: 'ap-move__kind', text: kind }) : null];
  };
  const gap = (tab, next) => place('ap-move__gap', { tab, before: next?.id },
    next ? tr('Move here, before “{name}”', { name: nameOf(next) }) : tr('Move here, at the end of the page'), [el('span', { text: tr('Move here') })]);

  function section(grid) {
    const { cols } = normalizeGrid(grid.config);
    const open = fitsInCell(block);
    const cells = laidOutCells(grid.config).map(({ block: b, p, w, h }) => {
      const size = { gridColumn: `span ${w}`, gridRow: `span ${h}` };
      const name = b && el('span', { class: 'ap-move__name', text: nameOf(b) });
      if (mine(b)) return el('div', { class: 'ap-move__cell is-this', style: size }, [name, tag()]);
      if (!open) return el('div', { class: 'ap-move__cell', style: size }, [name]);
      const to = { grid: grid.id, cell: p };
      if (b) return place('ap-move__cell', to, tr('Swap with “{name}”', { name: nameOf(b) }), [name, el('span', { class: 'ap-move__go', text: tr('Swap') })], size);
      return place('ap-move__cell is-free', to, tr('Move here, column {col}, row {row}', { col: (p % cols) + 1, row: Math.floor(p / cols) + 1 }), [el('span', { class: 'ap-move__go', text: tr('Move here') })], size);
    });
    return el('div', { class: 'ap-move__section' + (mine(grid) ? ' is-this' : '') }, [
      el('div', { class: 'ap-move__item' }, head(grid)),
      el('div', { class: 'ap-move__cells', style: { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` } }, cells),
    ]);
  }

  const list = el('div', { class: 'ap-move' });
  const paint = (id) => {
    const blocks = asSeen((site.tabs || []).find((t) => t.id === id)?.blocks);
    const rows = [];
    blocks.forEach((b, i) => {
      // Right before or after itself is where it already is.
      if (!mine(b) && !mine(blocks[i - 1])) rows.push(gap(id, b));
      rows.push(b.type === 'grid' ? section(b) : el('div', { class: 'ap-move__item' + (mine(b) ? ' is-this' : '') }, head(b)));
    });
    if (!blocks.length || !mine(blocks[blocks.length - 1])) rows.push(gap(id, null));
    if (!rows.some((r) => r.matches('button') || r.querySelector('button'))) rows.push(el('p', { class: 'ap-muted ap-move__none', text: tr('There is no other place yet. Add a section or a page first.') }));
    list.replaceChildren(...rows);
  };
  paint(tabId);

  const drawer = openDrawer({
    title: tr('Move block'),
    body: [
      el('p', { class: 'ap-muted ap-move__intro', text: tr('Choose a place for “{name}”.', { name: nameOf(block) }) }),
      site.tabs.length > 1 ? field(tr('Page'), selectInput(site.tabs.map((t) => ({ value: t.id, label: t.title || tr('Untitled page') })), tabId, paint)) : null,
      list,
    ].filter(Boolean),
    footer: [ghostBtn(tr('Cancel'), () => closeDrawer())],
  });
  // On a long page the list opens where the block is, not at the top.
  const here = list.querySelector('.is-this');
  if (here) drawer.body.scrollTop = here.getBoundingClientRect().top - drawer.body.getBoundingClientRect().top - drawer.body.clientHeight / 2;
}
