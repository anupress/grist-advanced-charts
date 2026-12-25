// Bootstrap. Decides the runtime mode and wires the Edit flow.
//   Demo  : opened directly / no saved config  -> bundled data + default site
//   View  : a saved ANUPRESS_Config exists      -> the user's live site
//   Edit  : triggered by the Edit button        -> consent -> full access -> builder

import { clone, toast, isViewer } from './util.js';
import { tr, trn, uiLanguage } from './i18n.js';
import * as bridge from './grist/bridge.js';
import { DummyProvider, GristProvider, tablesInConfig, adaptConfigToTable, adaptTemplateToTable } from './data/provider.js';
import { DEFAULT_SITE, emptySite } from './data/default-site.js';
import { shouldAskDashboard, isDesigned } from './grist/dashboards.js';
import { askDashboardForWidget } from './builder/dashboard-choice.js';
import { TEMPLATES } from './data/templates/index.js';
import { TEMPLATE_SAMPLE_DATA } from './data/templates/sample-data.js';
import { renderSite } from './render/site.js';
import { setRememberScope, applyFollow } from './data/slicer.js';
import { flattenBlocks } from './data/grid.js';
import { movesWithToday } from './data/own-rows.js';
import { todayHere } from './stats/periods.js';
import { showConsent } from './consent/modal.js';
import { VERSION } from './version.js';
import { announceUpdate } from './update-notice.js';
import { installWidgetHost } from './grist/widget-host.js';
import { hostThemeForWidgets } from './render/embed.js';

const root = document.getElementById('anupress-root');
// The interface language (i18n.js), so screen readers and the browser's spell-checker follow it.
try { document.documentElement.lang = uiLanguage(); } catch {}

// Before the handshake, so the first things Grist sends — theme, access, the linked table — are
// on record for any nested widget that asks later.
installWidgetHost({ isLive: bridge.isLive, getOption: bridge.getOption, setOption: bridge.setOption, getColumns: bridge.getColumns, hostTheme: hostThemeForWidgets });

const app = {
  config: clone(DEFAULT_SITE),
  provider: new DummyProvider(),
  live: false,      // true once connected to Grist with data
  siteApi: null,
};

// ---- live data ---------------------------------------------------------------------------------
// Grist tells this widget whenever the table it is linked to changes, whoever changed it: a cell
// typed in the table next door, a row from a form, an import, a teammate. The page used to wait for
// a reload or the Refresh button. Now it reads its tables again once the edits have settled and, if
// anything differs, redraws on the same page at the same place (3.10.12). Not while the editor is
// open, which draws from the data it loaded (the change is applied when it closes), and not under
// an open printout or calendar popover, which a redraw would close: those wait until they are gone.
let editing = false, livePending = false, liveTimer = null, liveBusy = false;
function onLiveChange() {
  if (!app.live) return;
  if (editing) { livePending = true; return; }
  clearTimeout(liveTimer);
  liveTimer = setTimeout(liveRedraw, 900);
}
async function liveRedraw() {
  if (editing) { livePending = true; return; }
  if (liveBusy || typeof app.provider.refreshCached !== 'function') return;
  if (document.querySelector('.ap-layout, .ap-drawer, .ap-calendar__popover:not([hidden])')) { liveTimer = setTimeout(liveRedraw, 2000); return; }
  liveBusy = true;
  try {
    const changed = await app.provider.refreshCached();
    if (changed && !editing) redrawInPlace();
  } catch (e) { console.warn('[ANUPRESS] live update failed', e); }
  finally { liveBusy = false; }
}

function redrawInPlace() {
  const scroller = root.closest('.ap-scroll') || document.scrollingElement || document.documentElement;
  const y = scroller.scrollTop;
  renderView();
  scroller.scrollTop = y;
}

// "This month" and "before today" are worked out when a block is drawn. A dashboard left open on the
// office wall is drawn again once the date has changed, if anything on it goes by today.
let drawnOn = todayHere();
setInterval(() => {
  if (drawnOn === todayHere() || editing) return;
  if (document.querySelector('.ap-layout, .ap-drawer, .ap-calendar__popover:not([hidden])')) return;
  drawnOn = todayHere();
  if ((app.config.tabs || []).some((tab) => flattenBlocks(tab.blocks).some(movesWithToday))) redrawInPlace();
}, 60000);

// A slicer set to follow Grist's selected row takes its value when the selection moves, and the page
// is redrawn where it is. Waits, like a live change, while a printout or the editor is open.
let followTimer = null;
function onSelectedRow() {
  clearTimeout(followTimer);
  followTimer = setTimeout(followSelection, 120);
}
function followSelection() {
  if (!app.live || editing) return;
  if (document.querySelector('.ap-layout, .ap-drawer, .ap-calendar__popover:not([hidden])')) { followTimer = setTimeout(followSelection, 1000); return; }
  let changed = false;
  for (const tab of app.config.tabs || []) if (applyFollow(tab, bridge.selectedRow(), app.provider)) changed = true;
  if (changed) redrawInPlace();
}

async function boot() {
  // Timed handshake: true only when actually embedded in a live Grist document.
  const live = await bridge.connect();
  // One line in the console that says which build answered. Pages caches the bundle for ten
  // minutes, so "still broken after the fix" needs this to be answerable.
  console.info(`[ANUPRESS] Advanced Charts v${VERSION} · ${live ? 'live document' : 'demo'}`);
  // Whether this document already had a design, for the update notice. It stays null when that
  // cannot be told (a failed load, or nothing found without the access to look).
  let hadDesign = null;
  if (live) {
    try {
      // Which dashboard this widget instance shows, then that dashboard's design. A pointer at a
      // dashboard that no longer exists falls back to the main one rather than to a blank page.
      const wanted = await bridge.initDashboard();
      // a reader's remembered slicer choices belong to this document and the dashboard showing
      const docId = await bridge.getDocName();
      setRememberScope(() => `${docId || ''}:${bridge.currentDashboard()}`);
      let saved = await bridge.loadConfig();
      if (!saved && wanted !== 'site') {
        console.warn(`[ANUPRESS] dashboard "${wanted}" has no design; showing the main dashboard`);
        await bridge.setDashboard('site');
        saved = await bridge.loadConfig();
      }
      hadDesign = saved ? true : (bridge.accessLevel() === 'full' ? false : null);
      if (saved) {
        app.config = saved;
        const gp = new GristProvider();
        await gp.init();
        await gp.prime(tablesInConfig(saved, gp));
        if (gp.tables().length) { app.provider = gp; app.live = true; }
      }
    } catch (e) { console.warn('[ANUPRESS] boot view-mode load failed', e); }
  }
  maybeApplyTemplateParam();
  renderView();
  maybeStartTour();
  // after the first load: Grist's note that comes with the handshake is the data just read
  if (live) bridge.onDataChange(onLiveChange);
  if (live) bridge.onSelectedRow(onSelectedRow);
  if (hadDesign !== null && !isViewer()) announceUpdate({ hadDesign });
}

// ?template=<id> (demo only) boots straight into an installed template — the same demo-mode apply
// the picker performs, driven from the URL so a template can be linked to or screenshotted without
// clicking through the drawer. Ignored on a live document: there, applying creates tables, and
// that must stay behind the picker's confirm step.
function maybeApplyTemplateParam() {
  if (app.live) return;
  let params; try { params = new URLSearchParams(location.search); } catch { return; }
  const id = params.get('template');
  if (!id) return;
  const t = TEMPLATES.find((x) => x.id === id);
  const sample = TEMPLATE_SAMPLE_DATA[id];
  if (!t || !sample || typeof app.provider.setData !== 'function') return;
  app.provider.setData(clone(sample));
  app.config = adaptTemplateToTable(t.config, app.provider);
}

// ?tour=1 (or ?tour=<seconds>) auto-cycles the tabs for a hands-off looping demo.
// Pauses as soon as the viewer hovers or interacts, so they can take over.
let _tourTimer = null;
function maybeStartTour() {
  let params; try { params = new URLSearchParams(location.search); } catch { return; }
  if (!params.has('tour') || _tourTimer) return;
  let i = 0, stopped = false;
  // Keep looping for a hands-off demo; stop for good once the viewer clicks/taps to explore.
  root.addEventListener('pointerdown', () => { stopped = true; });
  const every = Math.max(2500, (Number(params.get('tour')) || 6) * 1000);
  _tourTimer = setInterval(() => {
    const tabs = app.config.tabs || [];
    if (stopped || !app.siteApi || tabs.length < 2) return;
    i = (i + 1) % tabs.length;
    app.siteApi.showTab(tabs[i].id);
  }, every);
}

// The page that was showing stays showing. Every redraw (dark mode, Refresh, leaving the editor, a
// layout saved) used to open the first page, so a reader on page three who switched to dark mode was
// sent back to page one (3.10.12). `tabId` names another page to show instead.
function renderView(tabId) {
  const keep = tabId ?? app.siteApi?.getActiveTab?.() ?? null;
  drawView();
  if (keep && keep !== app.siteApi?.getActiveTab?.()) app.siteApi?.showTab(keep);
}

function drawView() {
  drawnOn = todayHere();
  // A viewer's own light/dark choice (if any) overrides the saved site mode.
  let saved = null;
  try { saved = localStorage.getItem('apMode'); } catch {}
  if (saved) app.config.theme = { ...(app.config.theme || {}), mode: saved };
  app.siteApi = renderSite({
    root, config: app.config, provider: app.provider,
    selectedRow: () => bridge.selectedRow(),
    // Someone who may only view the document gets the page without the ways to change it.
    onEnterEdit: isViewer() ? null : startEdit,
    // Saving a printable layout writes a new page into the design, so it needs the same full
    // access the editor does. Escalation happens here, at the moment it is asked for, rather than
    // up front — a viewer who only ever prints should never see a permission prompt. Offered only
    // on a live document; in demo mode there is nothing to write to.
    onSaveLayout: bridge.isLive() && !isViewer() ? async (tab) => {
      try {
        const ok = await bridge.escalateToFull();
        if (!ok) { toast(bridge.ACCESS_HELP + ' ' + tr('You can still print the layout.'), 'err'); return; }
        app.config = { ...app.config, tabs: [...(app.config.tabs || []), tab] };
        const saved = await bridge.saveConfig(app.config);
        if (!saved) { toast(tr('Could not write the page to your document.'), 'err'); return; }
        renderView();
        app.siteApi?.showTab(tab.id);
      } catch (e) {
        console.warn('[ANUPRESS] could not save the printable layout', e);
        toast(tr('Could not save the layout — {error}', { error: e?.message || tr('unknown error') }), 'err');
      }
    } : null,
    // Re-read every table this page uses, then draw again. Edits to the linked table arrive by
    // themselves now (onLiveChange); this is for everything else: another table, a new column, a
    // table made since the page opened. Only offered on a live document — in demo mode there is
    // nothing behind the bundled data to re-read.
    onRefresh: app.live ? async () => {
      const tables = tablesInConfig(app.config, app.provider);
      try {
        // reload(), not invalidate()+prime(): the latter replaces rows only, so a column added or
        // renamed in Grist — or a whole new table — stayed invisible. Refresh exists precisely to
        // answer "what does the document say now", so it re-reads schema and the table list too.
        const { reloaded } = await app.provider.reload(tables);
        renderView();
        toast(trn('Refreshed {count} table from your document', 'Refreshed {count} tables from your document', reloaded), 'ok');
      } catch (e) {
        console.warn('[ANUPRESS] refresh failed', e);
        toast(tr('Could not refresh — {error}', { error: e?.message || tr('unknown error') }), 'err');
      }
    } : null,
    onToggleTheme: () => {
      const next = (root.getAttribute('data-mode') === 'dark') ? 'light' : 'dark';
      app.config.theme = { ...(app.config.theme || {}), mode: next };
      try { localStorage.setItem('apMode', next); } catch {}
      renderView();
    },
  });
}

async function startEdit() {
  const docName = await bridge.getDocName();
  const accepted = await showConsent({ docName });
  if (!accepted) return;

  let provider = app.provider;
  let live = false;

  // Nothing below here was previously guarded — any throw (a Grist API rejection, a table with
  // an unexpected shape, etc.) became a silent unhandled promise rejection: no toast, no console
  // hint, the click just looked like it did nothing. Surfacing it, even generically, beats that.
  try {
    if (bridge.isLive()) {
      const ok = await bridge.escalateToFull();
      if (ok) {
        await bridge.ensureTables();
        // Reuse the provider boot() already built and primed rather than constructing a second
        // one. A fresh GristProvider starts with an empty cache, so prime() below re-downloaded
        // every table the page had just loaded — visible in the Grist console as an identical
        // second run of fetchTable calls for the same tables on every click of Edit.
        // refreshTables() still re-lists (tables that only become visible once full access is
        // granted do appear) but fetches only what is genuinely new.
        const reuse = app.live && app.provider instanceof GristProvider;
        const gp = reuse ? app.provider : new GristProvider();
        if (reuse) await gp.refreshTables(); else await gp.init();
        if (gp.tables().length) {
          // Map the default site onto the user's first real table if we were on demo data.
          if (!app.live) app.config = adaptConfigToTable(app.config, gp);
          await gp.prime(tablesInConfig(app.config, gp));
          provider = gp; live = true;
        } else {
          toast(tr('No data tables found — add a table in Grist, then reopen Edit.'), 'err');
        }
      } else {
        toast(bridge.ACCESS_HELP + ' ' + tr('Until then the editor is a preview and cannot save.'), 'err');
      }
    } else {
      toast(tr('Demo editor — changes are not saved outside Grist.'), '');
    }
  } catch (e) {
    console.error('[ANUPRESS] startEdit: failed to load your Grist data', e);
    toast(tr('Could not load your Grist data ({error}). Opening the editor anyway.', { error: e?.message || tr('unknown error') }), 'err');
  }

  app.provider = provider; app.live = live;

  // A widget that has never chosen a dashboard, in a document that already has one: ask before
  // opening the editor on the main design, which a second widget would otherwise replace the
  // moment someone installed a template into it. Asked once; the answer is kept with the widget.
  if (live && !bridge.hasDashboardPointer()) {
    try {
      const dashboards = await bridge.listDashboards();
      const main = await bridge.loadConfig('site');
      if (shouldAskDashboard({ hasPointer: false, mainDesigned: isDesigned(main), dashboards })) {
        const choice = await askDashboardForWidget({ dashboards, currentId: bridge.currentDashboard() });
        if (!choice) return;   // "Not now": nothing opens, nothing is written
        if (choice.action === 'show') {
          await bridge.setDashboard(choice.id);
          const cfg = await bridge.loadConfig(choice.id);
          app.config = cfg || { ...emptySite(), theme: clone(app.config.theme || {}) };
        } else {
          const cfg = choice.mode === 'copy' ? clone(app.config) : { ...emptySite(), theme: clone(app.config.theme || {}) };
          const id = await bridge.createDashboard(choice.name, cfg);
          if (!id) { toast(tr('Could not create the dashboard. Opening the current one instead.'), 'err'); }
          else { await bridge.setDashboard(id); app.config = cfg; }
        }
        try { await provider.prime?.(tablesInConfig(app.config, provider)); } catch (e) { console.warn('[ANUPRESS] could not load the dashboard\'s tables', e); }
      } else {
        // One dashboard and it is empty: nothing to ask. Record the choice so it is never asked.
        await bridge.setDashboard(bridge.currentDashboard());
      }
    } catch (e) { console.warn('[ANUPRESS] dashboard choice skipped', e); }
  }

  try {
    const { openBuilder } = await import('./builder/index.js');
    // On the page that was showing, and back to the page that was being edited.
    const tabId = app.siteApi?.getActiveTab?.() || null;
    editing = true;
    openBuilder({
      root, config: app.config, provider, live, tabId,
      onExit: (finalConfig, lastTab) => {
        editing = false;
        if (finalConfig) app.config = finalConfig;
        renderView(lastTab || null);
        if (livePending) { livePending = false; onLiveChange(); }
      },
    });
  } catch (e) {
    editing = false;
    console.error('[ANUPRESS] startEdit: failed to open the editor', e);
    toast(tr('Could not open the editor ({error}).', { error: e?.message || tr('unknown error') }), 'err');
  }
}

boot();
