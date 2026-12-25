// Orchestrates the whole site: header + tabbed body + footer. Tabs switch in-page with no
// reload; charts mount lazily the first time their tab becomes visible (so they get a real size).

import { el, clear, fromHTML } from '../util.js';
import { applyTheme, applyDesign } from '../theme/apply.js';
import { buildHeader } from './header.js';
import { buildFooter } from './footer.js';
import { renderBlock, mountCharts } from './blocks.js';
import { buildHero } from './hero.js';
import { mountMaps, resizeMapsIn } from './map.js';
import { mountCounters } from './counter.js';
import { mountAttachmentImages } from './media-mount.js';
import { mountCountdowns } from './countdown.js';
import { mountCalendars } from './calendar.js';
import { mountFree } from './free.js';
import { mountWidgets } from './widget.js';
import { resizeChartsIn, wireGlobalResize } from '../charts/echarts-adapter.js';
import { icon } from '../assets/icons.js';
import { selectButton, mountTray } from '../print/printout.js';
import { isPrintable } from '../print/printable.js';
import { stackBeforePrinting } from '../print/stack.js';
import { slicersFor, filteredProvider, applySlicerDefaults, applyFollow, settleCascades, slicerKey } from '../data/slicer.js';
import { flattenBlocks } from '../data/grid.js';
import { bindTokens, pageVars, fillText } from '../data/record.js';

import { tr, trn } from '../i18n.js';
export function renderSite(opts) {
  const { root, config, provider } = opts;
  const edit = opts.edit || null;
  const editing = !!edit?.active;

  applyTheme(config.theme, root);
  applyDesign(config.design, root);
  wireGlobalResize();
  clear(root);
  root.classList.toggle('is-editing', editing);

  let activeTabId = (config.tabs?.[0]?.id) || null;
  const panels = new Map();
  // %Column values per page, from the record its slicers pick (data/record.js)
  const pageWords = new Map();
  const mounted = new Set();

  const header = buildHeader(config, {
    editing, activeTabId, onNav: showTab, onEdit: opts.onEnterEdit,
    onEditHeader: edit?.onEditHeader, onEditFooter: edit?.onEditFooter,
    mode: root.getAttribute('data-mode') || 'light', onToggleTheme: opts.onToggleTheme,
    onRefresh: opts.onRefresh,
  });

  const main = el('main', { class: 'ap-main' });
  for (const tab of config.tabs || []) {
    const panel = buildPanel(tab);
    panels.set(tab.id, panel);
    if (tab.id !== activeTabId) panel.hidden = true;
    main.append(panel);
  }
  if (!config.tabs?.length) main.append(el('div', { class: 'ap-container' }, [
    el('div', { class: 'ap-empty', text: editing || opts.onEnterEdit ? tr('No tabs yet. Click Edit to add your first tab.') : tr('No tabs yet.') })]));

  const footer = buildFooter(config, { editing, onNav: showTab, onEditFooter: edit?.onEditFooter });

  root.append(header, main, footer);
  paintWords(activeTabId);
  stackBeforePrinting();

  // mount charts of the initial tab after layout settles. setTimeout (not rAF) so it still
  // fires when the page is backgrounded (e.g. an inactive Grist tab / headless preview).
  setTimeout(() => mountTab(activeTabId), 0);

  function buildPanel(tab, lead = null) {
    // Before any block reads its rows: a slicer's defaults (or the reader's remembered choice)
    // have to be in place, or the first paint would show the whole table and then jump. A slicer
    // following Grist's selected row takes its value, and one offering only what fits the others
    // drops a choice they no longer leave.
    applySlicerDefaults(tab, { readerChoice: !editing, provider });
    applyFollow(tab, opts.selectedRow?.(), provider);
    settleCascades(tab, provider, lead);
    const vars = pageVars(tab, provider);
    pageWords.set(tab.id, vars);
    const children = [];
    const heroInfo = tab.hero ? buildHero(heroWith(tab, vars), { editing, onEditHero: edit?.onEditHero }) : null;
    if (heroInfo?.fullWidth) children.push(heroInfo.el); // full-width slider, edge to edge

    const container = el('div', { class: 'ap-container' });
    if (heroInfo && !heroInfo.fullWidth) container.append(heroInfo.el); // gradient banner inside

    const grid = el('div', { class: 'ap-grid' });
    // onNav lives at the top level (not inside `edit`) so Button/Icon "jump to page" links work
    // for regular viewers too, not just while editing.
    // pickButton is only handed over on a live, non-editing page: in edit mode the block already
    // carries its own controls, and someone arranging a design is not the person assembling a
    // printout. Passed as a factory so blocks.js never has to import the printout module.
    const shared = { config, onNav: showTab, tabId: tab.id, brandName: fillText(config.header?.title, vars),
      // An embedded frame (HTML/CSS/JS, Widget) prints as a blank rectangle, so it gets no control.
      pickButton: editing ? null : (b) => (isPrintable(b) ? selectButton(b) : null),
      // What a slicer calls when its selection changes. Only on a live page: in the editor the
      // slicer is a preview of a control, and redrawing the tab under the author mid-edit would be
      // the block fighting the person configuring it.
      slicers: editing ? null : { refresh: (slicer) => refreshTabs(tab.id, slicerKey(slicer)) },
      edit: editing ? {
        active: true, onEditBlock: edit?.onEditBlock, onMoveBlock: edit?.onMoveBlock, onDeleteBlock: edit?.onDeleteBlock, onAddInGrid: edit?.onAddInGrid } : null };
    // A block inside a Grid block is narrowed by the same slicers, on its own terms: a chart of
    // Sales in a cell answers the Region chips exactly as it would on the page.
    shared.cellContext = (child) => ({ ...shared, nested: true, provider: filteredProvider(provider, slicersFor(child, tab)) });
    // Each block gets its own provider, narrowed by whichever slicers on this tab reach it. With
    // nothing selected that is the real provider itself, so a page with no slicers pays nothing.
    for (const block of tab.blocks || []) {
      const ctx = { ...shared, provider: filteredProvider(provider, slicersFor(block, tab)) };
      grid.append(renderBlock(bindTokens(block, vars), ctx));
    }
    if (editing) grid.append(addBlockTile(tab.id, edit));
    container.append(grid);
    children.push(container);
    return el('section', { class: 'ap-tabpanel', dataset: { tab: tab.id } }, children);
  }

  // A page's hero may name the record's columns too ("Manual for %Name").
  function heroWith(tab, vars) {
    const h = tab.hero;
    if (!JSON.stringify([tab.title, h.title, h.subtitle, h.slides]).includes('%')) return tab;
    const say = (s) => fillText(s, vars);
    return { ...tab, hero: { ...h, title: say(h.title || tab.title), subtitle: say(h.subtitle),
      slides: h.slides?.map((s) => s && { ...s, title: say(s.title), subtitle: say(s.subtitle) }) } };
  }

  // The header and footer are one for the whole site, so they say what the page shown is about.
  function paintWords(id) {
    const vars = pageWords.get(id) || {};
    let changed = false;
    const paint = (node, text) => { if (node && typeof text === 'string' && text.includes('%')) { node.textContent = fillText(text, vars); changed = true; } };
    paint(root.querySelector('.ap-brand__name'), config.header?.title);
    paint(root.querySelector('.ap-brand__slogan'), config.header?.slogan);
    paint(root.querySelector('.ap-footer__meta'), config.footer?.text);
    if (changed) header.apRefit?.();
  }

  function addBlockTile(tabId, edit) {
    const tile = el('div', { class: 'ap-block', dataset: { span: '4' } }, [
      el('button', { class: 'ap-addblock', onClick: () => edit.onAddBlock?.(tabId) }, [icon('plus'), tr('Add Section')]),
    ]);
    return tile;
  }

  // A choice shared between pages (slicerKey) redraws every page that shows it, not only this one.
  function refreshTabs(id, key) {
    for (const t of config.tabs || []) {
      if (t.id === id || flattenBlocks(t.blocks).some((b) => b.type === 'slicer' && slicerKey(b) === key)) refreshTab(t.id, key);
    }
  }

  /**
   * Redraw one tab in place, after a slicer changes what its blocks should show.
   *
   * The whole panel is rebuilt rather than patched, because that is the only way every block gets
   * a provider reflecting the new selection — and the blocks were built to be rebuilt; it is what
   * the editor does on every change. The scroll position is kept, because a reader who clicked a
   * chip halfway down the page should still be halfway down the page.
   */
  function refreshTab(id, lead) {
    const tab = (config.tabs || []).find((t) => t.id === id);
    const old = panels.get(id);
    if (!tab || !old) return;
    const scroller = root.closest('.ap-scroll') || document.scrollingElement || document.documentElement;
    const y = scroller.scrollTop;
    const fresh = buildPanel(tab, lead);
    fresh.hidden = old.hidden;
    old.replaceWith(fresh);
    panels.set(id, fresh);
    scroller.scrollTop = y;
    if (id === activeTabId) { paintWords(id); setTimeout(() => mountTab(id), 0); }
  }

  function showTab(id) {
    if (!panels.has(id)) return;
    activeTabId = id;
    for (const [tid, panel] of panels) panel.hidden = (tid !== id);
    header.querySelectorAll('.ap-nav__link').forEach((a) =>
      a.classList.toggle('is-active', a.dataset.tab === id));
    header.querySelector('#ap-nav')?.classList.remove('is-open');
    paintWords(id);
    setTimeout(() => mountTab(id), 0);
  }

  function mountTab(id) {
    const panel = panels.get(id);
    if (!panel) return;
    // Each mount is isolated. These are decorations on top of markup that is already on the page,
    // and they run in a fixed order, so one throwing used to take every later one with it — a
    // page whose map library had not loaded lost its charts, its counters and its calendar too,
    // for a reason none of them had anything to do with.
    const step = (fn, what) => { try { fn(panel); } catch (e) { console.warn(`[ANUPRESS] ${what} failed to mount`, e); } };
    const go = () => {
      step(mountCharts, 'charts'); step(resizeChartsIn, 'chart resize');
      step(mountMaps, 'maps'); step(resizeMapsIn, 'map resize');
      step(mountCounters, 'counters'); step(mountAttachmentImages, 'images');
      step(mountCountdowns, 'countdowns'); step(mountCalendars, 'calendars');
      step(mountWidgets, 'nested widgets'); step(mountFree, 'labels');
    };
    go();
    setTimeout(go, 120);
    // Tell blocks that pause work while off-screen that they are back. A calendar stops polling
    // when its page is hidden (see mountCalendars) and uses this to catch up at once, instead of
    // showing data that could be a poll cycle out of date.
    setTimeout(() => panel.querySelectorAll('.ap-calendar').forEach((c) => c.dispatchEvent(new CustomEvent('ap:shown'))), 130);
    mounted.add(id);
  }

  // The running count of collected blocks. Only on a viewing page: in edit mode the printout
  // affordance is absent, so a tray counting nothing would be furniture.
  if (!editing) { try { mountTray(root, config, provider, opts.onSaveLayout); } catch (e) { console.warn('[ANUPRESS] printout tray failed', e); } }

  return {
    showTab,
    getActiveTab: () => activeTabId,
    refreshActive: () => mountTab(activeTabId),
  };
}
