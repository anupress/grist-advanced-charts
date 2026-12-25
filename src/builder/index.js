// Edit-mode controller. Holds a working copy of the site config, re-renders the site in edit
// mode after every change, and exposes panels for theme, header, footer, tabs and blocks.

import { el, clone, uid, toast, designSignature } from '../util.js';
import { icon, brandLogo } from '../assets/icons.js';
import { renderSite } from '../render/site.js';
import { applyTheme, applyDesign } from '../theme/apply.js';
import { PALETTES, FONT_PAIRS } from '../theme/palettes.js';
import * as bridge from '../grist/bridge.js';
import { tablesInConfig } from '../data/provider.js';
import { openBlockEditor } from './block-editor.js';
import { newBlock } from './new-block.js';
import { findBlockIn, flattenBlocks, emptyCells } from '../data/grid.js';
import { moveBlock, addToCell, takeOut } from '../data/move.js';
import { joinChosenSlicers } from '../data/slicer.js';
import { openGuidedWizard } from './wizard.js';
import { openBlockChooser } from './chooser.js';
import { openMovePanel } from './move-panel.js';
import { openTemplatePicker } from './template-picker.js';
import { makeBlocksSortable, makeTabsSortable, makePagesSortable } from './dnd.js';
import { openDrawer, closeDrawer, field, textInput, selectInput, checkboxRow, segmented, colorInput, subhead, divider, primaryBtn, ghostBtn } from './ui.js';
import { heroEditorBody } from './hero-editor.js';
import { pictureOf } from './imageutil.js';
import { VERSION, WHATS_NEW_URL } from '../version.js';
import { emptySite } from '../data/default-site.js';

import { tr, trn } from '../i18n.js';
let working, provider, live, root, onExit, activeTabId, dirty = false;

// ---------------- History (undo / redo) ----------------
// Every change the editor makes already goes through mark(); the snapshot taken after it is one
// step in this list. Session-scoped on purpose: it lives while the editor is open and is cleared
// when Done closes it, so "undo" means "since I started editing", which is what people mean by
// it. Entries hold the design as JSON — a copy no later edit can reach into.
const HISTORY_MAX = 100;
let history = [], cursor = -1, savedCursor = 0;
let markContext = tr('Change');          // the label a panel's many small marks fall back to
let markTimer = null, pendingLabel = null;

export function openBuilder(opts) {
  working = clone(opts.config);
  provider = opts.provider; live = !!opts.live; root = opts.root; onExit = opts.onExit;
  // On the page that was showing when Edit was pressed. It always opened on the first one, so
  // "Cafés, Edit, Add Section" put the new block on the Overview (the Glutbohne case study, 3.10.12).
  activeTabId = (opts.tabId && (working.tabs || []).some((t) => t.id === opts.tabId)) ? opts.tabId : (working.tabs?.[0]?.id || null);
  dirty = false;
  history = [{ label: tr('Opened the editor'), at: Date.now(), json: JSON.stringify(working) }];
  cursor = 0; savedCursor = 0; markContext = tr('Change');
  document.removeEventListener('keydown', onHistoryKey);
  document.addEventListener('keydown', onHistoryKey);
  rerender();
}

// Called after a change to `working`. The snapshot is taken on the next tick, so a caller that
// marks before its last assignment still gets the finished state, and a burst of marks from one
// gesture (typing a title, dragging a slider) collapses into one step.
function mark(label = markContext) {
  dirty = true;
  pendingLabel = label;
  if (markTimer) return;
  markTimer = setTimeout(() => { markTimer = null; pushHistory(pendingLabel); }, 0);
}
function pushHistory(label) {
  const json = JSON.stringify(working);
  const now = Date.now();
  const cur = history[cursor];
  if (cur && cur.json === json) return;   // marked, but nothing actually changed
  // The same kind of change again within a moment is the same step — unless that step is the
  // saved one, which must stay exactly what was saved.
  if (cur && cur.label === label && now - cur.at < 1500 && cursor !== savedCursor && cursor === history.length - 1) {
    history[cursor] = { label, at: now, json };
  } else {
    history = history.slice(0, cursor + 1);
    history.push({ label, at: now, json });
    if (history.length > HISTORY_MAX) { history.shift(); savedCursor = Math.max(-1, savedCursor - 1); }
    cursor = history.length - 1;
  }
  syncHistoryButtons();
}
function goTo(i) {
  if (i < 0 || i >= history.length || i === cursor) return;
  cursor = i;
  working = JSON.parse(history[i].json);
  if (!(working.tabs || []).some((t) => t.id === activeTabId)) activeTabId = working.tabs?.[0]?.id || null;
  dirty = cursor !== savedCursor;
  applyTheme(working.theme, root);
  applyDesign(working.design, root);
  closeDrawer();
  rerender();
}
const undo = () => goTo(cursor - 1);
const redo = () => goTo(cursor + 1);
function syncHistoryButtons() {
  root.querySelectorAll('.ap-editbar [data-history]').forEach((b) => {
    b.disabled = b.dataset.history === 'undo' ? cursor <= 0 : cursor >= history.length - 1;
  });
}
function onHistoryKey(e) {
  if (!(e.ctrlKey || e.metaKey)) return;
  if (e.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
  const k = String(e.key).toLowerCase();
  if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
  else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
}
const timeAgo = (t) => {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 10) return tr('just now');
  if (s < 60) return tr('{s} s ago', { s: s });
  const m = Math.round(s / 60);
  if (m < 60) return tr('{m} min ago', { m: m });
  return new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};
function openHistoryPanel() {
  const rows = history.map((h, i) => ({ h, i })).reverse().map(({ h, i }) => el('button', {
    class: 'ap-hist' + (i === cursor ? ' is-current' : '') + (i > cursor ? ' is-ahead' : ''), type: 'button',
    'aria-current': i === cursor ? 'step' : null,
    onClick: () => { goTo(i); openHistoryPanel(); },
  }, [
    el('span', { class: 'ap-hist__label', text: h.label }),
    el('span', { class: 'ap-hist__meta', text: [timeAgo(h.at), i === savedCursor ? 'saved' : null, i === cursor ? 'current' : null].filter(Boolean).join(' · ') }),
  ]));
  openDrawer({
    title: tr('History'),
    body: [
      el('p', { class: 'ap-muted', style: { fontSize: '13px', marginBottom: '12px' },
        text: tr('Every change since you opened the editor, newest first. Click a step to go back to it; the steps after it stay here until you make a new change. Undo is Ctrl+Z, redo Ctrl+Y. The list is cleared when you leave the editor.') }),
      el('div', { class: 'ap-histlist' }, rows),
    ],
    footer: [ghostBtn(tr('Close'), () => closeDrawer())],
  });
}
const findTab = (id) => (working.tabs || []).find((t) => t.id === id);
// Where a block is: on a tab's page list, or in a cell of a Grid block on that tab (then `parent`
// is the grid and `idx` the cell).
function findBlock(blockId) {
  for (const tab of working.tabs || []) {
    const hit = findBlockIn(tab.blocks, blockId);
    if (hit) return { tab, idx: hit.index, block: hit.block, parent: hit.parent };
  }
  return null;
}
// Put the edited block where the old one is now. The page can still be clicked while a panel is open,
// and a Delete or a drag there gives other blocks other places. One deleted meanwhile stays deleted.
function replaceBlock(blockId, nb) {
  const found = findBlock(blockId); if (!found) return;
  if (found.parent) found.parent.config.cells[found.idx] = nb;
  else found.tab.blocks[found.idx] = nb;
}

function rerender() {
  const api = renderSite({
    root, config: working, provider,
    onToggleTheme: () => {
      const next = (root.getAttribute('data-mode') === 'dark') ? 'light' : 'dark';
      working.theme = { ...(working.theme || {}), mode: next };
      applyTheme(working.theme, root); mark(tr('Switched light and dark')); rerender();
    },
    edit: {
      active: true,
      onEditHeader: openHeaderPanel,
      onEditFooter: openFooterPanel,
      onEditHero: openHeroEditor,
      onEditBlock: editBlock,
      onMoveBlock: chooseNewPlace,
      onDeleteBlock: deleteBlock,
      onAddBlock: chooseNewBlock,
      onAddInGrid: addBlockInGrid,
    },
  });
  root.prepend(buildEditBar());
  if (activeTabId) api.showTab(activeTabId);
  // keep activeTab in sync when user clicks nav
  root.querySelectorAll('.ap-nav__link').forEach((a) => a.addEventListener('click', () => { activeTabId = a.dataset.tab; }));
  setupDnd();
}

function setupDnd() {
  root.querySelectorAll('.ap-tabpanel .ap-grid').forEach((grid) => {
    const tabId = grid.closest('.ap-tabpanel')?.dataset.tab;
    makeBlocksSortable(grid, (orderIds) => {
      const tab = findTab(tabId); if (!tab) return;
      tab.blocks.sort((a, b) => orderIds.indexOf(a.id) - orderIds.indexOf(b.id));
      mark(tr('Reordered blocks'));
    });
  });
  const nav = root.querySelector('#ap-nav');
  makeTabsSortable(nav, (orderIds) => { working.tabs.sort((a, b) => orderIds.indexOf(a.id) - orderIds.indexOf(b.id)); mark(tr('Reordered pages')); });
}

// Everything that configures the SITE lives behind one button; the bar keeps only the two actions
// that end the session. Five separate buttons made the bar the busiest thing on screen and put
// "Templates" — which replaces the entire design — one stray click from "Save & Publish".
function buildEditBar() {
  const hist = (kind, title) => el('button', {
    class: 'ap-btn ap-btn--icon ap-btn--sm', type: 'button', title, 'aria-label': title,
    dataset: { history: kind }, disabled: kind === 'undo' ? cursor <= 0 : cursor >= history.length - 1,
    onClick: kind === 'undo' ? undo : redo,
  }, [icon(kind)]);
  return el('div', { class: 'ap-editbar' }, [
    el('div', { class: 'ap-editbar__brand' }, [ brandLogo(24), el('span', { class: 'ap-editbar__tag', text: tr('EDITING') }) ]),
    el('div', { class: 'ap-row' }, [
      hist('undo', tr('Undo (Ctrl+Z)')),
      hist('redo', tr('Redo (Ctrl+Y)')),
      barBtn('history', tr('History'), openHistoryPanel),
      barBtn('settings', tr('Settings'), openSettingsPanel),
      ghostBtnWhite(tr('Done'), finish),
      primaryWhite(tr('Save & Publish'), save),
    ]),
  ]);
}

// The settings menu. Each row opens the panel that used to sit on the bar; every one of them
// replaces the drawer it was opened from, so Back is not needed to get between them.
const SETTINGS_ITEMS = [
  { ic: 'palette', title: tr('Theme & colors'), desc: tr('Palette, font pairing, light or dark'), open: () => openThemePanel() },
  { ic: 'sliders', title: tr('Design'), desc: tr('Corners, spacing, shadows and card style'), open: () => openDesignPanel() },
  { ic: 'layout', title: tr('Pages'), desc: tr('Add, rename, reorder or remove pages'), open: () => openTabsPanel() },
  { ic: 'type', title: tr('Header'), desc: tr('Site name, logo and the navigation menu'), open: () => openHeaderPanel() },
  { ic: 'menu', title: tr('Footer'), desc: tr('Footer text, links and the credit line'), open: () => openFooterPanel() },
  { ic: 'copy', title: tr('Templates'), desc: tr('Install a starting point, or start from scratch'), open: () => openTemplatesPanel() },
  { ic: 'dashboards', title: tr('Dashboards'), desc: tr('Several dashboards in one document, one per widget'), open: () => openDashboardsPanel() },
];

function openSettingsPanel() {
  openDrawer({
    title: tr('Settings'),
    body: [
      el('p', { class: 'ap-muted', style: { fontSize: '13px', marginBottom: '12px' },
        text: tr('Everything that applies to the whole site. Blocks are edited on the page itself.') }),
      el('div', { style: { display: 'grid', gap: '10px' } }, SETTINGS_ITEMS.map((s) => {
        const tile = el('button', { class: 'ap-addtile' }, [
          el('span', { class: 'ap-addtile__icon' }, [icon(s.ic)]),
          el('div', { class: 'ap-addtile__text' }, [
            el('div', { class: 'ap-addtile__title' }, [el('span', { text: s.title })]),
            el('div', { class: 'ap-addtile__desc', text: s.desc }),
          ]),
        ]);
        tile.addEventListener('click', s.open);
        return tile;
      })),
      // The build in use, where a person answering "which version do you see?" can find it, and
      // beside it what each release changed: releases arrive by themselves, so nothing asks first.
      el('p', { class: 'ap-muted ap-version', style: { fontSize: '12px', marginTop: '16px' } }, [
        `Advanced Charts v${VERSION} · `,
        el('a', { href: WHATS_NEW_URL, target: '_blank', rel: 'noopener noreferrer', text: tr('What changed') }),
      ]),
    ],
    footer: [ghostBtn(tr('Close'), () => closeDrawer())],
  });
}
// Every settings panel is now reached THROUGH the settings menu, so each one offers the way back
// as well as the way out. Without it, changing a colour and then wanting to change a corner meant
// closing the drawer and reopening Settings from the bar.
const settingsFooter = () => [
  ghostBtn(tr('Back'), () => openSettingsPanel()),
  primaryBtn(tr('Done'), 'check', () => { closeDrawer(); rerender(); }),
];

// ---------------- Dashboards ----------------
// Each widget instance shows one dashboard; a document can hold several (grist/dashboards.js).
// Switching changes what THIS widget shows and nothing else: other widgets keep theirs, and the
// design being left is kept first — published on a live document, remembered for the session in
// the demo — so a switch never costs work.
const dashLabel = (d) => (d.id === 'site' ? tr('The main dashboard') : `id ${d.id}`);
const blankSite = () => { const s = emptySite(); if (working?.theme) s.theme = clone(working.theme); return s; };

async function keepCurrentDesign() {
  if (dirty && live) await save();
  else if (!live) bridge.rememberConfig(cleanConfig());
}

async function switchDashboard(id) {
  const list = await bridge.listDashboards();
  const target = list.find((d) => d.id === id);
  if (!target) { toast(tr('That dashboard no longer exists.'), 'err'); return openDashboardsPanel(); }
  await keepCurrentDesign();
  await bridge.setDashboard(id);
  const cfg = (await bridge.loadConfig(id)) || blankSite();
  if (live) { try { await provider.prime?.(tablesInConfig(cfg, provider)); } catch (e) { console.warn('[ANUPRESS] could not load the dashboard\'s tables', e); } }
  working = clone(cfg);
  activeTabId = working.tabs?.[0]?.id || null;
  // A fresh session: undo cannot lead back into another dashboard's design.
  history = [{ label: tr('Switched to {name}', { name: target.name }), at: Date.now(), json: JSON.stringify(working) }];
  cursor = 0; savedCursor = 0; dirty = false;
  applyTheme(working.theme, root);
  applyDesign(working.design, root);
  rerender();
  toast(tr('This widget now shows "{name}".', { name: target.name }), 'ok');
  openDashboardsPanel();
}

async function openDashboardsPanel() {
  const list = await bridge.listDashboards();
  const cur = bridge.currentDashboard();
  const me = list.find((d) => d.id === cur) || list[0];
  const row = (d, actions) => el('div', { class: 'ap-dash' + (d.id === cur ? ' is-current' : ''), dataset: { dashboard: d.id } }, [
    icon('dashboards'),
    el('div', { class: 'ap-dash__text' }, [el('div', { class: 'ap-dash__name', text: d.name }), el('div', { class: 'ap-muted ap-dash__id', text: dashLabel(d) })]),
    el('div', { class: 'ap-row ap-dash__actions', style: { gap: '6px' } }, actions),
  ]);
  const deleteBtn = (d) => {
    const b = el('button', { class: 'ap-btn ap-btn--icon ap-btn--sm', type: 'button', title: tr('Delete {name}', { name: d.name }), 'aria-label': tr('Delete {name}', { name: d.name }) }, [icon('trash')]);
    let armed = false;
    // Two clicks, four seconds apart at most: deleting a dashboard is not undoable.
    b.addEventListener('click', async () => {
      if (!armed) {
        armed = true; b.replaceChildren(tr('Delete?')); b.classList.add('ap-btn--danger'); b.classList.remove('ap-btn--icon');
        setTimeout(() => { if (armed) { armed = false; b.replaceChildren(icon('trash')); b.classList.remove('ap-btn--danger'); b.classList.add('ap-btn--icon'); } }, 4000);
        return;
      }
      const ok = await bridge.deleteDashboard(d.id);
      toast(ok ? tr('Deleted "{name}". Any widget that showed it now shows the main dashboard.', { name: d.name }) : tr('Could not delete that dashboard.'), ok ? 'ok' : 'err');
      openDashboardsPanel();
    });
    return b;
  };

  const nameInput = textInput(me.name, () => {});
  const rename = ghostBtn(tr('Rename'), async () => {
    const ok = await bridge.renameDashboard(cur, nameInput.value);
    toast(ok ? tr('Renamed.') : tr('Could not rename.'), ok ? 'ok' : 'err');
    openDashboardsPanel();
  });
  rename.classList.add('ap-btn--sm');

  const others = list.filter((d) => d.id !== cur);
  const newName = textInput('', () => {}, { placeholder: tr('e.g. Operations') });
  let from = 'copy';
  const create = primaryBtn(tr('Create and show it here'), 'plus', async () => {
    const name = newName.value.trim();
    if (!name) { toast(tr('Give the new dashboard a name first.'), 'err'); newName.focus(); return; }
    create.disabled = true;
    await keepCurrentDesign();
    const id = await bridge.createDashboard(name, from === 'copy' ? cleanConfig() : blankSite());
    if (!id) { create.disabled = false; toast(tr('Could not create the dashboard.'), 'err'); return; }
    await switchDashboard(id);
  });

  openDrawer({
    title: tr('Dashboards'),
    body: [
      el('p', { class: 'ap-muted', style: { fontSize: '13px', marginBottom: '12px' },
        text: tr('Each widget on a page shows one dashboard, and a document can hold several: Operations on one page, Finance on another, a project of its own on a third. Everything stays in this document. Switching here changes what this widget shows; other widgets keep theirs.') }),
      subhead(tr('This widget shows')),
      row(me, []),
      field(tr('Name'), el('div', { class: 'ap-row', style: { gap: '8px' } }, [nameInput, rename])),
      subhead(tr('Other dashboards in this document')),
      ...(others.length ? others.map((d) => {
        const show = ghostBtn(tr('Show here'), () => switchDashboard(d.id));
        show.classList.add('ap-btn--sm');
        return row(d, [show, d.id !== 'site' ? deleteBtn(d) : null]);
      }) : [el('div', { class: 'ap-muted', style: { fontSize: '13px', marginBottom: '12px' }, text: tr('None yet. Make one below; it opens here, and any other widget can be pointed at it from its own Settings.') })]),
      subhead(tr('New dashboard')),
      field(tr('Name'), newName),
      field(tr('Start from'), segmented([{ value: 'copy', label: tr('A copy of this one') }, { value: 'blank', label: tr('A blank page') }], from, (v) => { from = v; })),
      el('div', { style: { marginBottom: '14px' } }, [create]),
    ],
    footer: settingsFooter(),
  });
}

const barBtn = (ic, label, on) => el('button', { class: 'ap-btn ap-btn--sm ap-editbar__tool', title: label, 'aria-label': label, onClick: on }, [icon(ic), el('span', { class: 'ap-editbar__label', text: label })]);
const ghostBtnWhite = (label, on) => el('button', { class: 'ap-btn ap-btn--sm', onClick: on, text: label });
const primaryWhite = (label, on) => el('button', { class: 'ap-btn ap-btn--primary ap-btn--sm', onClick: on }, [icon('save'), label]);

// ---------------- Blocks ----------------
// The per-type starting shapes live in new-block.js, where a test holds them against the catalog.
const defaultBlock = (type) => newBlock(type, { table: working.dataTable || provider.defaultTable(), provider });

function chooseNewBlock(tabId) {
  openBlockChooser({
    onPick: (type) => { closeDrawer(); addBlock(tabId, type); },
    onLayout: (cols, rows) => { closeDrawer(); addLayout(tabId, cols, rows); },
    onGuided: () => { closeDrawer(); openGuidedWizard({ provider, onCreate: (block) => { const tab = findTab(tabId); (tab.blocks ||= []).push(block); joinChosenSlicers(block, tab, provider); mark(tr('Added chart')); rerender(); } }); },
    onTemplates: () => { closeDrawer(); openTemplatesPanel(); },
  });
}
// A section laid out first and filled second. The grid lands on the page at once and the chooser
// opens for its first cell, so "a slicer above a chart" is: pick 1 × 2, pick Slicer, pick Chart.
// Custom (no size) goes through the grid editor, where columns and rows are chosen by hand.
function addLayout(tabId, cols, rows) {
  const grid = defaultBlock('grid');
  if (!cols) {
    openBlockEditor(grid, { provider, site: working, tabId, onApply: (nb) => {
      delete nb.__isNew; const tab = findTab(tabId); (tab.blocks ||= []).push(nb); joinChosenSlicers(nb, tab, provider);
      mark(tr('Added a {cols} × {rows} section', { cols: nb.config.cols, rows: nb.config.rows })); rerender();
    } });
    return;
  }
  delete grid.__isNew;
  grid.config.cols = cols; grid.config.rows = rows; grid.config.cells = emptyCells(cols, rows);
  const tab = findTab(tabId); (tab.blocks ||= []).push(grid);
  mark(tr('Added a {cols} × {rows} section', { cols: cols, rows: rows })); rerender();
  addBlockInGrid(grid.id, 0);
}

function openTemplatesPanel() {
  // Set when the picker installed the template as a NEW dashboard: the history then starts over
  // with the new design, so undo cannot carry the previous dashboard's design into the new key.
  let installedAs = null;
  openTemplatePicker({
    provider,
    config: working,
    onBeforeSwitch: keepCurrentDesign,
    onSwitched: (id, name) => { installedAs = name; },
    onApply: (newConfig) => {
      working = newConfig;
      activeTabId = working.tabs?.[0]?.id || null;
      if (installedAs) {
        history = [{ label: tr('Installed {installedAs} as a new dashboard', { installedAs: installedAs }), at: Date.now(), json: JSON.stringify(working) }];
        cursor = 0; savedCursor = 0; dirty = false; installedAs = null;
        syncHistoryButtons();
      } else {
        mark(tr('Applied a template'));
      }
      rerender();
    },
    // Applying a template writes the design itself, so once that lands there is nothing left
    // unsaved. Without this the editor stayed dirty and Done saved the same config again.
    //
    // Only if it is still the design that was saved. saveConfig takes a moment, and anything
    // edited while it was in flight is genuinely unsaved — clearing the flag regardless would let
    // Done discard it. templateSig is the fingerprint taken at the instant it was written, so any
    // change since shows up here.
    onSaved: () => { if (designSignature(working) === working.templateSig) { dirty = false; savedCursor = cursor; } },
  });
}

function addBlock(tabId, type) {
  const block = defaultBlock(type, tabId);
  openBlockEditor(block, { provider, site: working, tabId, onApply: (nb) => { delete nb.__isNew; const tab = findTab(tabId); (tab.blocks ||= []).push(nb); joinChosenSlicers(nb, tab, provider); mark(tr('Added {type}', { type: nb.type })); rerender(); } });
}
function editBlock(blockId) {
  const found = findBlock(blockId); if (!found) return;
  // inGrid tells the editor's layout section how many columns and rows a cell block can span.
  const inGrid = found.parent ? { cols: found.parent.config?.cols || 1, rows: found.parent.config?.rows || 1 } : null;
  openBlockEditor(found.block, { provider, site: working, tabId: found.tab.id, inGrid, onApply: (nb) => { delete nb.__isNew; replaceBlock(blockId, nb); mark(tr('Edited {type}', { type: nb.type })); rerender(); } });
}
function deleteBlock(blockId) {
  const found = findBlock(blockId); if (!found) return;
  // A deleted cell stays a cell: the grid keeps its shape and the cell goes back to empty. The other
  // blocks stay where they are seen, also beside one that took several cells.
  if (found.parent) takeOut(found.parent, blockId);
  else found.tab.blocks.splice(found.idx, 1);
  mark(tr('Deleted {type}', { type: found.block.type })); rerender();
}
// The Move button on a block: the panel offers the places, data/move.js does the moving. One step to
// undo, whichever pages it touches.
function chooseNewPlace(blockId) {
  const found = findBlock(blockId); if (!found) return;
  openMovePanel({ site: working, block: found.block, tabId: found.tab.id, onMove: (to) => {
    closeDrawer();
    const done = moveBlock(working, blockId, to); if (!done) return;
    // On a new page it joins the slicers there that pick their blocks by hand, as a new block does.
    // Not the ones that came along in the same section: they know it, and may leave it out on purpose.
    for (const { block, tab } of done.arrived) {
      const came = new Set(flattenBlocks([block]));
      joinChosenSlicers(block, { blocks: flattenBlocks(tab.blocks).filter((b) => b.type === 'slicer' && !came.has(b)) }, provider);
    }
    activeTabId = done.tab.id;
    mark(tr('Moved {type}', { type: found.block.type })); rerender(); showMoved(blockId);
    if (done.arrived.length) toast(tr('Moved to “{page}”', { page: done.tab.title || tr('Untitled page') }), 'ok');
  } });
}
// Where it went: scrolled into view, with a ring around it for a moment.
function showMoved(id) {
  const at = [...root.querySelectorAll('.ap-tabpanel:not([hidden]) .ap-block[data-block-id]')].find((b) => b.dataset.blockId === id);
  if (!at) return;
  const { top, bottom, height } = at.getBoundingClientRect();
  if (top < 72 || bottom > window.innerHeight) at.scrollIntoView({ block: height > window.innerHeight - 160 ? 'start' : 'center' });
  at.classList.add('is-moved');
  setTimeout(() => at.classList.remove('is-moved'), 1800);
}
// The Add button in an empty cell of a Grid block. Same chooser and same editors as the page's
// Add Element, landing in the cell instead of at the end of the page. One level only: the chooser
// does not offer a grid here. `place` is where the button is seen, counted as in laidOutCells.
function addBlockInGrid(gridId, place) {
  const found = findBlock(gridId); if (!found || found.block.type !== 'grid') return;
  const grid = found.block;
  const put = (nb) => { delete nb.__isNew; addToCell(grid, place, nb); joinChosenSlicers(nb, found.tab, provider); mark(tr('Added {type} to a cell', { type: nb.type })); rerender(); };
  const inGrid = { cols: grid.config?.cols || 1, rows: grid.config?.rows || 1 };
  openBlockChooser({
    exclude: ['grid', 'pagebreak'], title: tr('Add to this cell'),
    onPick: (type) => { closeDrawer(); openBlockEditor(defaultBlock(type), { provider, site: working, tabId: found.tab.id, inGrid, onApply: put }); },
    onGuided: () => { closeDrawer(); openGuidedWizard({ provider, onCreate: put }); },
    onTemplates: () => { closeDrawer(); openTemplatesPanel(); },
  });
}

// ---------------- Theme ----------------
function openThemePanel() {
  markContext = tr('Changed theme');
  const t = working.theme || (working.theme = {});
  const cards = el('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' } },
    PALETTES.map((p) => {
      const card = el('button', { class: 'ap-palette-card' + (t.paletteId === p.id ? ' is-active' : '') }, [
        el('div', { class: 'ap-palette-card__dots' }, p.series.slice(0, 4).map((c) => el('span', { class: 'ap-palette-card__dot', style: { background: c } }))),
        el('span', { class: 'ap-palette-card__name', text: p.name }),
      ]);
      card.addEventListener('click', () => { t.paletteId = p.id; t.primary = null; t.accent = null; if (p.mode) t.mode = p.mode; applyTheme(working.theme, root); mark(); openThemePanel(); rerenderSoon(); });
      return card;
    }));
  openDrawer({ title: tr('Theme & colors'), body: [
    subhead(tr('Color templates')), cards, divider(),
    field(tr('Font pairing'), selectInput(FONT_PAIRS.map((f) => ({ value: f.id, label: f.name })), t.fontId || 'system', (v) => { t.fontId = v; applyTheme(working.theme, root); mark(); rerenderSoon(); })),
    field(tr('Appearance'), segmented([{ value: 'light', label: tr('Light') }, { value: 'dark', label: tr('Dark') }], t.mode || 'light', (v) => { t.mode = v; applyTheme(working.theme, root); mark(); rerenderSoon(); })),
    divider(), subhead(tr('Custom accent (optional)')),
    el('div', { class: 'ap-row' }, [ el('span', { class: 'ap-label', text: tr('Primary') }), colorInput(readPrimary(), (v) => { t.primary = v; applyTheme(working.theme, root); mark(); }) ]),
    el('div', { class: 'ap-row', style: { marginTop: '8px' } }, [ el('span', { class: 'ap-label', text: tr('Accent') }), colorInput(t.accent || '#16c4a6', (v) => { t.accent = v; applyTheme(working.theme, root); mark(); }) ]),
  ], footer: settingsFooter() });
}
function readPrimary() { const p = PALETTES.find((x) => x.id === (working.theme?.paletteId)) || PALETTES[0]; return working.theme?.primary || p.primary; }

// ---------------- Global design ----------------
function openDesignPanel() {
  markContext = tr('Changed design');
  const d = working.design || (working.design = {});
  const apply = () => { applyDesign(working.design, root); mark(); rerenderSoon(); };
  openDrawer({ title: tr('Design'), body: [
    field(tr('Corners'), segmented([{ value: 8, label: tr('Sharp') }, { value: 14, label: tr('Rounded') }, { value: 20, label: tr('Soft') }, { value: 28, label: tr('Round') }], d.radius ?? 14, (v) => { d.radius = Number(v); apply(); })),
    field(tr('Density'), segmented([{ value: 12, label: tr('Compact') }, { value: 18, label: tr('Cozy') }, { value: 26, label: tr('Roomy') }], d.gap ?? 18, (v) => { d.gap = Number(v); apply(); })),
    field(tr('Content width'), segmented([{ value: 960, label: tr('Narrow') }, { value: 1180, label: tr('Medium') }, { value: 1400, label: tr('Wide') }, { value: 'full', label: tr('Full') }], d.maxw ?? 1180, (v) => { d.maxw = v; apply(); })),
    field(tr('Shadows'), segmented([{ value: 'flat', label: tr('Flat') }, { value: 'soft', label: tr('Soft') }, { value: 'bold', label: tr('Bold') }], d.shadow || 'soft', (v) => { d.shadow = v; apply(); })),
    field(tr('Text size'), segmented([{ value: 0.92, label: tr('Small') }, { value: 1, label: tr('Normal') }, { value: 1.12, label: tr('Large') }], d.fontScale ?? 1, (v) => { d.fontScale = Number(v); apply(); })),
    field(tr('Chart type labels'), segmented([{ value: 'show', label: tr('Show') }, { value: 'hide', label: tr('Hide') }], d.chartTypeChip === false ? 'hide' : 'show',
      (v) => { if (v === 'hide') d.chartTypeChip = false; else delete d.chartTypeChip; apply(); }),
      tr('The small “Line”, “Funnel”… tag at the top right of every chart.')),
    el('p', { class: 'ap-muted', style: { fontSize: '12px', marginTop: '6px' }, text: tr('These apply site-wide, in both light and dark themes.') }),
  ], footer: settingsFooter() });
}

// ---------------- Header ----------------
function openHeaderPanel() {
  markContext = tr('Edited header');
  const h = working.header || (working.header = {});
  const logoPreview = el('div', { class: 'ap-row', style: { marginBottom: '10px' } }, [logoThumb(h)]);
  const fileInput = el('input', { type: 'file', accept: 'image/*', style: { display: 'none' } });
  fileInput.addEventListener('change', async () => { const f = fileInput.files?.[0]; if (!f) return; const logo = await pictureOf(f, 320); fileInput.value = ''; if (!logo) return; h.logoData = logo; logoPreview.replaceChildren(logoThumb(h)); mark(); rerenderSoon(); });
  openDrawer({ title: tr('Header'), body: [
    subhead(tr('Logo')), logoPreview,
    el('div', { class: 'ap-row' }, [
      el('button', { class: 'ap-btn ap-btn--soft', onClick: () => fileInput.click() }, [icon('image'), tr('Upload logo')]), fileInput,
      h.logoData ? el('button', { class: 'ap-btn ap-btn--ghost ap-btn--danger', onClick: () => { h.logoData = null; logoPreview.replaceChildren(logoThumb(h)); mark(); rerenderSoon(); } }, [icon('trash'), tr('Remove')]) : null,
    ]),
    divider(),
    field(tr('Site title'), textInput(h.title || '', (v) => { h.title = v; mark(); rerenderSoon(); }, { placeholder: tr('Your brand') })),
    field(tr('Slogan'), textInput(h.slogan || '', (v) => { h.slogan = v; mark(); rerenderSoon(); }, { placeholder: tr('A short tagline') }),
      tr('Title and slogan can show a column of the record the page is about, as %ColumnID. A slicer on the page picks the record.')),
  ], footer: settingsFooter() });
}
function logoThumb(h) {
  return h.logoData ? el('img', { src: h.logoData, alt: 'logo', style: { height: '40px', borderRadius: '8px' } }) : brandLogo(40);
}

// ---------------- Footer ----------------
function openFooterPanel() {
  markContext = tr('Edited footer');
  const f = working.footer || (working.footer = {});
  const linksHost = el('div');
  function renderLinks() {
    linksHost.replaceChildren(subhead(tr('Footer menu (right side)')));
    (f.links || []).forEach((lnk, i) => {
      const row = el('div', { class: 'ap-tabedit' }, [
        textInput(lnk.label || '', (v) => { lnk.label = v; mark(); rerenderSoon(); }, { placeholder: tr('Label') }),
        selectInput([{ value: '', label: tr('Custom URL…') }].concat((working.tabs || []).map((t) => ({ value: 'tab:' + t.id, label: tr('Page: {title}', { title: t.title }) }))), lnk.tab ? 'tab:' + lnk.tab : '', (v) => { pointLinkAt(lnk, working.tabs, v); renderLinks(); mark(); rerenderSoon(); }),
        el('button', { class: 'ap-btn ap-btn--icon ap-btn--sm ap-btn--danger', onClick: () => { f.links.splice(i, 1); renderLinks(); mark(); rerenderSoon(); } }, [icon('trash')]),
      ]);
      linksHost.append(row);
    });
    const t0 = working.tabs?.[0];
    linksHost.append(el('div', { class: 'ap-row', style: { gap: '8px', flexWrap: 'wrap' } }, [
      el('button', { class: 'ap-btn ap-btn--soft ap-btn--sm', onClick: () => { (f.links ||= []).push(t0 ? { label: t0.title, tab: t0.id } : { label: tr('New link'), href: '#' }); renderLinks(); mark(); rerenderSoon(); } }, [icon('plus'), tr('Add page to menu')]),
      el('button', { class: 'ap-btn ap-btn--ghost ap-btn--sm', onClick: () => { (f.links ||= []).push({ label: tr('New link'), href: '#' }); renderLinks(); mark(); rerenderSoon(); } }, [icon('plus'), tr('Add URL')]),
    ]));
  }
  renderLinks();
  openDrawer({ title: tr('Footer'), body: [
    field(tr('Footer text'), textInput(f.text || '', (v) => { f.text = v; mark(); rerenderSoon(); }, { placeholder: tr('© 2026 Your Company') })),
    el('div', { class: 'ap-muted', style: { fontSize: '12px', marginBottom: '10px' }, text: tr('The “Built with ANUPRESS” credit always appears on the right.') }),
    divider(), linksHost,
  ], footer: settingsFooter() });
}

// ---------------- Tabs / pages ----------------
// Renaming a page renames the menu entries that still carry its old name. Exported for the tests.
//
// The nav shows a header.menu label in preference to the page title (render/header.js), and a
// blank site, the demo and every template write one equal to each title, while nothing in the
// editor edits those labels. So renaming "Page 1" in Pages & menu left the nav saying "Page 1" for
// good (found scripting the tutorial, 3.8.4). A label that still equals the old title was never
// chosen by anyone, so it follows; a footer link the author renamed in the Footer panel no longer
// matches and keeps their name. Runs on every keystroke, so each step compares with the last.
export function renameTab(site, tab, title) {
  const before = tab.title || '';
  for (const m of [...(site.header?.menu || []), ...(site.footer?.links || [])]) {
    if (m.tab === tab.id && (m.label || '') === before) m.label = title;
  }
  tab.title = title;
}

// A footer link pointed at another page. "Add page to menu" starts every link on the first page,
// and the label did not follow the page picked after it, so a link to This week still said
// Overview (found filming the case study, 3.10.3). As with renameTab, a label that still equals
// the old page's title was never chosen by anyone, so it follows; a typed one stays.
export function pointLinkAt(lnk, tabs, value) {
  const find = (id) => (tabs || []).find((t) => t.id === id);
  if (value.startsWith('tab:')) {
    const was = lnk.tab ? find(lnk.tab) : null;
    const next = find(value.slice(4));
    if (next && (!lnk.label || (was && lnk.label === (was.title || '')))) lnk.label = next.title;
    lnk.tab = value.slice(4); lnk.href = null;
  } else { lnk.tab = null; lnk.href = lnk.href || '#'; }
  return lnk;
}

// A page added from Pages & menu. Exported for the tests.
//
// It starts with its hero switched off, as a blank site's first page and a saved printout do.
// It used to open with a large "New Page" banner whose headline was a copy of the title made at
// creation, so it still said "New Page" after the page was renamed (found scripting the tutorial,
// 3.8.4). Off rather than following the title, because most dashboard pages want no banner at
// all, and while editing a hidden hero still shows as a strip that opens its settings. Switched
// on with no headline typed, the banner shows the page title (render/hero.js), so it follows a
// rename anyway until the author writes one.
export function newPage(id) {
  return { id, title: tr('New Page'), hero: { enabled: false }, blocks: [] };
}

function openTabsPanel() {
  markContext = tr('Edited pages');
  const host = el('div');
  function render() {
    host.replaceChildren(subhead(tr('Pages (tabs)')));
    (working.tabs || []).forEach((tab, i) => {
      const row = el('div', { class: 'ap-tabedit', dataset: { tabId: tab.id } }, [
        el('span', { class: 'ap-tab-grip', title: tr('Drag to reorder') }, [icon('grip')]),
        textInput(tab.title || '', (v) => { renameTab(working, tab, v); mark(); rerenderSoon(); }, { placeholder: tr('Tab name') }),
        el('button', { class: 'ap-btn ap-btn--icon ap-btn--sm', title: tr('Edit hero / slider'), onClick: () => openHeroEditor(tab) }, [icon('sparkles')]),
        working.tabs.length > 1 ? el('button', { class: 'ap-btn ap-btn--icon ap-btn--sm ap-btn--danger', onClick: () => { working.tabs.splice(i, 1); if (activeTabId === tab.id) activeTabId = working.tabs[0]?.id; render(); mark(); rerenderSoon(); } }, [icon('trash')]) : null,
      ]);
      host.append(row);
    });
    host.append(el('button', { class: 'ap-btn ap-btn--soft', onClick: addTab }, [icon('plus'), tr('Add page')]));
  }
  function addTab() { const id = uid('tab'); working.tabs.push(newPage(id)); activeTabId = id; render(); mark(); rerenderSoon(); }

  // External URL menu items (no page content) — shown in the nav after the pages.
  const menuHost = el('div', { style: { marginTop: '14px' } });
  function renderMenu() {
    const m = working.header || (working.header = {});
    m.menuLinks = m.menuLinks || [];
    menuHost.replaceChildren(subhead(tr('Menu links (external URLs)')));
    m.menuLinks.forEach((lnk, i) => {
      menuHost.append(el('div', { class: 'ap-tabedit' }, [
        textInput(lnk.label || '', (v) => { lnk.label = v; mark(); rerenderSoon(); }, { placeholder: tr('Label') }),
        textInput(lnk.href || '', (v) => { lnk.href = v; mark(); rerenderSoon(); }, { placeholder: 'https://example.com' }),
        el('button', { class: 'ap-btn ap-btn--icon ap-btn--sm ap-btn--danger', title: tr('Remove'), onClick: () => { m.menuLinks.splice(i, 1); renderMenu(); mark(); rerenderSoon(); } }, [icon('trash')]),
      ]));
    });
    menuHost.append(el('button', { class: 'ap-btn ap-btn--soft ap-btn--sm', onClick: () => { m.menuLinks.push({ label: tr('New link'), href: 'https://', newTab: true }); renderMenu(); mark(); rerenderSoon(); } }, [icon('plus'), tr('Add URL link')]));
  }

  render();
  renderMenu();
  openDrawer({ title: tr('Pages & menu'), body: [host, divider(), menuHost], footer: settingsFooter() });
  makePagesSortable(host, (orderIds) => { working.tabs.sort((a, b) => orderIds.indexOf(a.id) - orderIds.indexOf(b.id)); mark(); rerenderSoon(); });
}

function openHeroEditor(tabOrId) {
  markContext = tr('Edited hero');
  const tab = typeof tabOrId === 'string' ? findTab(tabOrId) : tabOrId;
  if (!tab) return;
  openDrawer({
    title: tr('Hero / slider'),
    // A hero belongs to one page and is opened by clicking it, not from Settings — so no Back.
    body: heroEditorBody(tab, { onChange: () => { mark(); rerenderSoon(); } }),
    footer: [primaryBtn(tr('Done'), 'check', () => { closeDrawer(); rerender(); })],
  });
}

// ---------------- Persist / exit ----------------
let _soon;
function rerenderSoon() { clearTimeout(_soon); _soon = setTimeout(() => rerender(), 350); }

function cleanConfig() {
  const c = clone(working);
  for (const tab of c.tabs || []) for (const b of flattenBlocks(tab.blocks)) delete b.__isNew;
  return c;
}

async function save() {
  const cfg = cleanConfig();
  if (live) {
    toast(tr('Publishing…'));
    const size = bridge.measureConfig(cfg);
    const ok = await bridge.saveConfig(cfg);
    // Size no longer decides whether a save succeeds — a large design is written across several
    // requests. It is still worth mentioning once it is heavy, because it counts against the
    // document's data allowance, which does vary by plan.
    if (ok && size.overSoft) {
      toast(tr('Published ({value} KB, saved in parts). Uploaded images are what make a design heavy.', { value: Math.round(size.bytes / 1024) }), 'ok');
    } else {
      toast(ok ? tr('Published to your Grist document') : tr('Saved locally (could not write to Grist)'), ok ? 'ok' : 'err');
    }
    // This used to call provider.invalidate() with no argument, which empties the ENTIRE row
    // cache. Saving a design does not change a single row, but the next render then had nothing
    // to draw — every KPI read 0 and every chart said "No data to display yet" until the widget
    // was reloaded. Most visible right after applying a template, where the tables had just been
    // created and populated moments earlier.
    //
    // Reload instead of discard: prime() re-fetches only tables that are not already cached, so
    // for the common case (nothing moved) this costs no requests at all, and a block repointed at
    // a different table during the edit gets its rows before the page is drawn again.
    if (ok) { try { await provider.prime?.(tablesInConfig(cfg, provider)); } catch (e) { console.warn('[ANUPRESS] post-save prime failed', e); } }
  } else {
    toast(tr('Demo mode — connect inside Grist to save'), '');
  }
  dirty = false;
  savedCursor = cursor;
  syncHistoryButtons();
}

async function finish() {
  if (live && dirty) await save();
  closeDrawer();
  // The session's history goes with the editor; the next Edit starts a fresh one.
  document.removeEventListener('keydown', onHistoryKey);
  // and the page being edited, so Done leaves you where you were rather than on the first page
  onExit?.(cleanConfig(), activeTabId);
}
