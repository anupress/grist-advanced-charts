// "Map" block: plots lat/long points on a Leaflet map with SVG-pin markers, popups, optional
// clustering and category coloring. Maps mount lazily (like charts) once their tab is visible.
// Since 3.12.0 a point can show a column's value in place of its pin (`markerColumn`).
// Since 3.14.0 a map can fill areas instead (`mode: 'areas'`): a choropleth over a GeoJSON file.

import { el, escapeHtml, interpolate, formatCellValue, fmtNumber } from '../util.js';
import { fmtValue } from '../number-format.js';
import { currentSeriesColors, onColor, readableInk } from '../theme/apply.js';
import { aggregate, cellReader, AGGREGATIONS } from '../stats/aggregate.js';

import { tr, trn } from '../i18n.js';
// `__apLeaflet` is captured in index.html the instant after leaflet.js and its cluster plugin have
// run, so it is the reference we trust. `window.L` is the fallback, and it is a fallback rather
// than the source because a single-letter global is the easiest name on a page to lose: the
// obfuscated build once emitted its own top-level `function L(){…}` and silently took it.
const L = () => window.__apLeaflet || window.L;
const registry = new WeakMap(); // container -> { map, layer, labelled }
const _pinCache = {};

function pinIcon(color) {
  if (_pinCache[color]) return _pinCache[color];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="40" viewBox="0 0 30 42">`
    + `<path d="M15 1C7.3 1 1 7.3 1 15c0 10.8 14 26 14 26s14-15.2 14-26C29 7.3 22.7 1 15 1z" fill="${color}" stroke="#fff" stroke-width="2.5"/>`
    + `<circle cx="15" cy="15" r="5.5" fill="#fff"/></svg>`;
  const icon = L().divIcon({ html: svg, className: 'ap-map-pin', iconSize: [28, 40], iconAnchor: [14, 39], popupAnchor: [0, -36] });
  _pinCache[color] = icon;
  return icon;
}

// A point drawn as its own value (3.12.0, asked for by a reader who wanted a column's content on
// the map instead of a coloured dot). The value sits on a tag in the point's colour, edged in white
// like the pin, with a short pointer whose tip is the coordinate, where the pin's tip was.
//
// Built as an element, not an HTML string: the text is cell data from a shared document, so it
// goes in through textContent, and the colour through a custom property, where it cannot become
// markup either. The wrapper has no size of its own (iconSize null, no iconAnchor), so Leaflet puts
// its top-left corner on the point and the CSS hangs the tag above it, whatever the text's width.
// The popup opens 33px up: 26px of tag and 7px of pointer.
export const LABEL_POPUP_ANCHOR = [0, -33];

// The tag's fill and text. The text is black or white, whichever the point's colour carries best.
// Across the shipped palettes 3 of 128 series colours (two purples) reach 4.5:1 with neither, so
// there the fill moves a shade, just far enough, instead of the text failing. Every other tag is
// exactly its point's colour. Exported for the tests.
export function tagColors(color) {
  const ink = onColor(color);
  return { fill: readableInk(color, ink), ink };
}

function labelIcon(text, color) {
  const tag = document.createElement('span');
  tag.className = 'ap-map-label';
  const { fill, ink } = tagColors(color);
  tag.style.setProperty('--ap-pin', fill);
  tag.style.setProperty('--ap-pin-ink', ink);
  const inner = document.createElement('span');
  inner.className = 'ap-map-label__text';
  inner.textContent = text;
  tag.appendChild(inner);
  return L().divIcon({ html: tag, className: 'ap-map-labelwrap', iconSize: null, popupAnchor: LABEL_POPUP_ANCHOR });
}

const num = (v) => { const n = typeof v === 'number' ? v : parseFloat(v); return isFinite(n) ? n : null; };

export function buildMapCard(block, ctx) {
  const c = block.config || {};
  const table = c.table || ctx.config?.dataTable;
  const rows = ctx.provider.records(table);
  const columns = ctx.provider.columns(table);

  const card = el('div', { class: 'ap-card ap-mapcard', dataset: { blockId: block.id } }, [
    el('div', { class: 'ap-chartcard__head' }, [
      el('div', {}, [
        el('div', { class: 'ap-chartcard__title', text: c.title || tr('Map') }),
        el('div', { class: 'ap-chartcard__sub ap-map-count' }),
      ]),
    ]),
  ]);
  const mapEl = el('div', { class: 'ap-map' });
  mapEl._apMap = { block, rows, columns, table };
  card.append(mapEl);
  return card;
}

// `window.L` being present is not the same as Leaflet being usable. It is a vendored script loaded
// from the page, so it can be blocked, half-fetched, or shadowed by something else that happens to
// be called L — and then every call below is a "not a function" thrown from inside a forEach. The
// methods this file actually depends on are checked once, by name, instead of assumed.
const LEAFLET_NEEDS = ['map', 'tileLayer', 'marker', 'divIcon', 'layerGroup', 'control'];
function leaflet() {
  const Lf = L();
  if (!Lf) return null;
  return LEAFLET_NEEDS.every((m) => typeof Lf[m] === 'function' || (m === 'control' && Lf[m])) ? Lf : null;
}

export function mountMaps(scope) {
  if (!leaflet()) {
    // Say so once rather than per map, and leave the card's own empty state showing.
    if (!mountMaps._warned) { mountMaps._warned = true; console.warn('[ANUPRESS] map library unavailable — map blocks will stay empty'); }
    return;
  }
  (scope || document).querySelectorAll('.ap-map').forEach((container) => {
    // Per map, so one bad dataset or one container mid-transition cannot stop the rest mounting.
    try { if (container._apMap) mountOne(container); }
    catch (e) { console.warn('[ANUPRESS] a map failed to mount', e); }
  });
}

// The layer the points go on. Clustering is an optional plugin, and testing for the factory is not
// enough: the plugin closes over the global L to reach its own constructor, so it can be present
// and still throw if that global has been taken. Plain markers on a working map beat no map at all.
function pointLayer(Lf, labelled) {
  if (typeof Lf.markerClusterGroup === 'function') {
    try {
      // Clusters in the dashboard's own colour (3.10.0): the plugin's green, yellow and orange
      // bubbles sat on a Sand or Ocean page like a different product. On a map of values (3.12.0)
      // a cluster is a plain white disc instead, because among tags in the series colours a disc in
      // the primary colour reads as one more group. It also gathers points from twice as far: a
      // tag is wider than a pin, and at the pin's 45px neighbouring tags covered each other.
      const cls = labelled ? 'ap-cluster ap-cluster--plain' : 'ap-cluster';
      return Lf.markerClusterGroup({
        disableClusteringAtZoom: 17, maxClusterRadius: labelled ? 90 : 45, chunkedLoading: true,
        iconCreateFunction: (cl) => {
          const n = cl.getChildCount();
          const size = n < 10 ? 34 : n < 100 ? 40 : 48;
          return Lf.divIcon({ html: '<div class="' + cls + '"><span>' + n + '</span></div>', className: 'ap-cluster-wrap', iconSize: Lf.point(size, size) });
        },
      });
    } catch (e) {
      console.warn('[ANUPRESS] marker clustering unavailable — showing individual pins', e);
    }
  }
  return Lf.layerGroup();
}

/**
 * Shows all of `bounds`, with `free` px around it but never more than half the map: in one of 60px (a
 * quarter of a label) nothing was left for the points, and it stayed grey.
 *
 * A map keeps the size it last had. One on a page that was not shown while the window changed took 0 for
 * it, and came back with the wrong part of the world or none (until 3.24.5). So it looks again first, and
 * one that is not shown now is left for mountOne, which comes by when it is.
 */
function zoomTo(map, bounds, free, options = {}) {
  map.invalidateSize({ animate: false, pan: false });
  const { x, y } = map.getSize(), pad = Math.min(free, x / 4, y / 4);
  if (pad > 0) try { map.fitBounds(bounds, { ...options, padding: [pad, pad] }); } catch {}
}

function mountOne(container) {
  if (container.offsetParent === null && container.clientWidth === 0) return; // hidden tab
  if (container.clientWidth === 0 || container.clientHeight === 0) {
    const n = container._apTry || 0;
    if (n < 12) { container._apTry = n + 1; setTimeout(() => mountOne(container), 60); }
    return;
  }
  container._apTry = 0;
  const { block, rows, columns, table } = container._apMap;
  const c = block.config || {};
  const Lf = L();

  let entry = registry.get(container);
  if (!entry) {
    // Attribution wording is not decorative — it is the condition each licence is granted on.
    // OpenStreetMap's ODbL asks for "OpenStreetMap contributors" specifically, since the credit
    // belongs to the people who surveyed the data rather than to the project; OpenTopoMap needs
    // its CC-BY-SA rendering licence named alongside the OSM data credit. Both were short.
    const OSM_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';
    const street = Lf.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: OSM_ATTR, maxZoom: 19 });
    const topo = Lf.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
      { attribution: `${OSM_ATTR}, rendering &copy; <a href="https://opentopomap.org/" target="_blank" rel="noopener">OpenTopoMap</a> (CC-BY-SA)`, maxZoom: 17 });
    // An area map can go without a background (3.14.0): shapes alone, e.g. a country whose overseas
    // territories sit beside it in the sea, where tiles would show them on the wrong land.
    const bare = c.mode === 'areas' && c.basemap === false;
    if (bare) container.classList.add('ap-map--bare');
    const map = Lf.map(container, { layers: bare ? [] : [street], worldCopyJump: true, attributionControl: false, zoomControl: false }).setView([20, 0], 2);
    // Leaflet's own buttons speak English unless they are given the words.
    Lf.control.zoom({ zoomInTitle: tr('Zoom in'), zoomOutTitle: tr('Zoom out') }).addTo(map);
    map.on('popupopen', (e) => e.popup.getElement()?.querySelector('.leaflet-popup-close-button')?.setAttribute('aria-label', tr('Close')));
    if (!bare) Lf.control.attribution({ position: 'bottomleft', prefix: false }).addTo(map);
    // The Satellite layer used to hotlink Esri's World_Imagery tiles. Their terms require an ArcGIS
    // account for use in an application — a publicly reachable endpoint is not a grant — so it has
    // been removed rather than left for our users to breach on our behalf. There is no free,
    // global, high-resolution aerial source that permits redistribution without an API key: the
    // open ones are either non-commercial (EOX Sentinel-2 cloudless is CC BY-NC-SA), region-locked
    // (USGS is US-only), or far too coarse (NASA GIBS tops out around zoom 9, versus 17 here).
    // Bring-your-own aerial tiles is the honest way to offer this; see the Map block editor.
    // A user who holds a tile licence — an ArcGIS, MapTiler, Mapbox or Stadia account, or their
    // own server — can point the block at it, and supplies the attribution their provider requires.
    // The licence then sits with the person who actually has it, which is the only arrangement that
    // works for a widget shipped to everyone.
    const layers = { [tr('Street')]: street, [tr('Terrain')]: topo };
    if (c.tileUrl && /^https:\/\//i.test(c.tileUrl)) {
      layers[c.tileLabel || tr('Satellite')] = Lf.tileLayer(c.tileUrl, {
        attribution: c.tileAttribution || '', maxZoom: 19,
        maxNativeZoom: Number(c.tileMaxZoom) || 19,
      });
    }
    if (!bare) {
      const switcher = Lf.control.layers(layers, null, { position: 'bottomright', collapsed: true }).addTo(map);
      switcher.getContainer()?.querySelector('.leaflet-control-layers-toggle')?.setAttribute('title', tr('Layers'));
    }
    entry = { map, layer: null, labelled: null, areas: null };
    registry.set(container, entry);
  }

  if (c.mode === 'areas') {
    container._apAreas = drawAreas(container, entry, Lf).catch((e) => console.warn('[ANUPRESS] an area map failed to draw', e));
    return;
  }
  if (entry.areas) { entry.map.removeLayer(entry.areas); entry.areas = null; }

  // The column a point shows in place of its pin. A row with nothing in it keeps the pin, so a
  // missing value never hides a point that has coordinates. A column the table no longer has
  // leaves the map exactly as a map of pins: no plain clusters, no popup line for it.
  const markC = c.markerColumn && columns.some((x) => x.id === c.markerColumn) ? c.markerColumn : null;
  // A map of values clusters differently from a map of pins, so the point layer is made for the
  // mode the block is in, and made again if the same map is ever drawn in the other mode.
  const labelled = !!markC;
  if (!entry.layer || entry.labelled !== labelled) {
    if (entry.layer) entry.map.removeLayer(entry.layer);
    entry.layer = pointLayer(Lf, labelled);
    entry.labelled = labelled;
    entry.map.addLayer(entry.layer);
  }

  const { map, layer } = entry;
  layer.clearLayers();

  const latC = c.latColumn, lonC = c.lonColumn, labelC = c.labelColumn;
  const colorBy = c.colorBy;
  const palette = currentSeriesColors();
  const groupColors = {};
  const colLabel = (id) => columns.find((x) => x.id === id)?.label || id;
  // Same rule as everywhere else: a Reference cell holds a row id, so a map coloured or labelled by
  // one produced a legend of numbers and pins named after nothing.
  const cellText = (r, id, fallback = '') => {
    const col = columns.find((x) => x.id === id) || null;
    const v = r?.[id];
    if (v == null || v === '') return fallback;
    return (col ? formatCellValue(v, col) : String(v)) || fallback;
  };
  const extraCols = (c.popupColumns || []).filter(Boolean);
  // On a map of values the popup also says in words what the tag shows and what its colour means:
  // a long value is cut on the tag, a phone has no hover to show the rest, and a colour alone says
  // nothing to someone who cannot tell it from its neighbour. Each line appears only when the title
  // or a tooltip field does not already show that column. Pin maps keep their popup as it was.
  const valueLine = markC && markC !== labelC && !extraCols.includes(markC);
  const groupLine = markC && colorBy && colorBy !== labelC && colorBy !== markC && !extraCols.includes(colorBy);

  const points = [];
  let missing = 0;
  for (const r of rows) {
    const lat = num(r[latC]), lon = num(r[lonC]);
    if (lat == null || lon == null || lat < -90 || lat > 90 || lon < -180 || lon > 180) { missing++; continue; }
    let color = palette[0];
    if (colorBy) {
      const g = cellText(r, colorBy, '—');
      if (!(g in groupColors)) groupColors[g] = palette[Object.keys(groupColors).length % palette.length];
      color = groupColors[g];
    }
    const shown = markC ? cellText(r, markC).trim() : '';
    // `title` gives the whole value on hover, since a long one is cut to the tag's width.
    const marker = shown
      ? Lf.marker([lat, lon], { icon: labelIcon(shown, color), riseOnHover: true, title: shown })
      : Lf.marker([lat, lon], { icon: pinIcon(color), riseOnHover: true });
    const lines = [];
    if (labelC && r[labelC] != null && r[labelC] !== '') lines.push(`<strong>${escapeHtml(cellText(r, labelC))}</strong>`);
    if (valueLine) lines.push(`${escapeHtml(colLabel(markC))}: ${escapeHtml(shown || '—')}`);
    if (groupLine) lines.push(`${escapeHtml(colLabel(colorBy))}: ${escapeHtml(cellText(r, colorBy, '—'))}`);
    for (const col of extraCols) lines.push(`${escapeHtml(colLabel(col))}: ${escapeHtml(cellText(r, col, '—'))}`);
    if (lines.length) marker.bindPopup(lines.join('<br/>'));
    layer.addLayer(marker);
    points.push([lat, lon]);
  }

  if (points.length === 1) map.setView(points[0], 12);
  else if (points.length > 1) zoomTo(map, points, 30, { maxZoom: 16 });

  const countEl = container.closest('.ap-mapcard')?.querySelector('.ap-map-count');
  if (countEl) {
    const legend = Object.entries(groupColors).slice(0, 8)
      .map(([n, col]) => `<span class="ap-map-leg"><span class="ap-map-legdot" style="background:${col}"></span>${escapeHtml(n)}</span>`).join('');
    const tpl = c.subtitle || tr('%count mapped · %missing without coordinates');
    const text = interpolate(tpl, { count: points.length, missing, total: rows.length });
    countEl.innerHTML = `<span>${escapeHtml(text)}</span>` + (legend ? ` &nbsp; ${legend}` : '');
  }
  setTimeout(() => { try { map.invalidateSize(); } catch {} }, 0);
}

// ---------------- Areas (choropleth) ----------------
// Each row names an area by a key column; the GeoJSON feature whose `featureProperty` holds the
// same key is filled by the row's value, aggregated when several rows share a key. Areas with no
// row stay grey, so a gap in the data shows as a gap on the map.

// "01", " 1" and 1 are the same code: Grist turns codes into numbers, GeoJSON keeps text.
export function areaKey(v) {
  return String(v ?? '').trim().toUpperCase().replace(/^0+(?=\d)/, '');
}

// Quantile thresholds, at most k steps. Ties collapse, so every class holds at least one value.
export function classBreaks(values, k = 5) {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b);
  const out = [];
  for (let i = 1; i < k; i++) {
    const b = v[Math.floor((i * v.length) / k)];
    if (b > v[0] && b !== out[out.length - 1]) out.push(b);
  }
  return out;
}
// k equal intervals between lo and hi.
export function equalBreaks(lo, hi, k) {
  return Array.from({ length: k - 1 }, (_, i) => lo + ((hi - lo) * (i + 1)) / k);
}
// The scale's ends and step thresholds. A fixed min or max (e.g. 0 and 100 for a rate) makes the
// scale the author's, not the data's: steps become equal intervals over it, and values outside it
// take the end colours. Ends typed the wrong way round are swapped rather than collapsing the scale.
export function areaScale(vals, c) {
  let lo = num(c.rangeMin) ?? Math.min(...vals), hi = num(c.rangeMax) ?? Math.max(...vals);
  if (lo > hi) [lo, hi] = [hi, lo];
  const fixed = num(c.rangeMin) != null || num(c.rangeMax) != null;
  const k = areaSteps(c);
  return { lo, hi, breaks: fixed ? (hi > lo ? equalBreaks(lo, hi, k) : []) : classBreaks(vals, k) };
}
// Where v sits between lo and hi, 0 to 1, clamped.
export const gradientAt = (v, lo, hi) => (hi > lo ? Math.min(1, Math.max(0, (v - lo) / (hi - lo))) : 1);
export const classOf = (x, breaks) => { let i = 0; while (i < breaks.length && x >= breaks[i]) i++; return i; };

// How many steps the colours go in: 2 to 9, 5 when unset.
export const areaSteps = (c) => Math.min(9, Math.max(2, Math.round(Number(c.steps)) || 5));

// Colour t of the way from a to b (hex in, hex out). Anything not #rrggbb comes back as a.
export function mixHex(a, b, t) {
  const p = (h) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(h).trim()); return m ? parseInt(m[1], 16) : null; };
  const x = p(a), y = p(b);
  if (x == null || y == null) return a;
  const ch = (s) => Math.round(((x >> s) & 255) * (1 - t) + ((y >> s) & 255) * t).toString(16).padStart(2, '0');
  return `#${ch(16)}${ch(8)}${ch(0)}`;
}
// Defaults when the author picks no colours: the palette's first colour, and a pale tint of it.
export function areaColors(c, base) {
  return { low: c.colorLow || mixHex(base, '#ffffff', 0.85), high: c.colorHigh || base };
}

// No data is told apart by its dashed edge, not by its grey alone: a low colour can be grey too.
const NO_DATA = '#d9d9d9', NO_DATA_EDGE = '#8a9099';
// ponytail: in-memory per URL, refetched on reload; a GeoJSON that changes under a session needs a reload.
const _geo = new Map();
function loadGeo(url) {
  if (!_geo.has(url)) {
    _geo.set(url, fetch(url).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .catch((e) => { _geo.delete(url); throw e; }));
  }
  return _geo.get(url);
}
export const geoProperties = (url) => loadGeo(url).then((g) => Object.keys(g?.features?.[0]?.properties || {}));

async function drawAreas(container, entry, Lf) {
  const { block, rows, columns } = container._apMap;
  const c = block.config || {};
  const seq = (container._apAreaSeq = (container._apAreaSeq || 0) + 1);
  const countEl = container.closest('.ap-mapcard')?.querySelector('.ap-map-count');
  const say = (html) => { if (countEl) countEl.innerHTML = html; };
  if (entry.layer) { entry.map.removeLayer(entry.layer); entry.layer = null; entry.labelled = null; }

  if (!/^https:\/\//i.test(c.geojsonUrl || '')) return say(escapeHtml(tr('Add a GeoJSON URL (https://…) in this block\'s settings.')));
  if (!c.featureProperty || !c.keyColumn) return say(escapeHtml(tr('Pick the GeoJSON property and the column that hold the same key.')));
  let geo;
  try { geo = await loadGeo(c.geojsonUrl); }
  catch (e) {
    // fetch rejects with a bare TypeError ("Failed to fetch") when the server does not allow other
    // sites to read the file, which is by far the usual cause here.
    const why = e instanceof TypeError ? tr('its server may not allow other sites to read it (CORS)') : e.message;
    return say(escapeHtml(tr('Could not load the GeoJSON: {why}', { why })));
  }
  if (seq !== container._apAreaSeq) return; // drawn again while this one was loading

  const prop = c.featureProperty, keyC = c.keyColumn, valC = c.valueColumn, labelC = c.labelColumn;
  const col = (id) => columns.find((x) => x.id === id) || null;
  const groups = new Map();
  for (const r of rows) {
    const k = areaKey(r[keyC]);
    if (!k) continue;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  // No value column means "how many rows name this area".
  const values = new Map(), read = cellReader(columns, valC);
  for (const [k, rs] of groups) values.set(k, valC ? aggregate(rs.map(read), c.agg || 'sum') : rs.length);
  const { low, high } = areaColors(c, currentSeriesColors()[0]);
  const gradient = c.scale === 'gradient';
  const vals = [...values.values()].filter(Number.isFinite);
  const { lo, hi, breaks } = areaScale(vals, c);
  const n = breaks.length + 1;
  // Classes: n steps from low to high. Gradient: each value placed by where it sits between min and max.
  const shade = (i) => mixHex(low, high, n > 1 ? i / (n - 1) : 1);
  const fill = (v) => (gradient ? mixHex(low, high, gradientAt(v, lo, hi)) : shade(classOf(v, breaks)));
  const valCol = col(valC);
  const as = { col: valCol, agg: c.agg || 'sum', pattern: c.numberFormat };
  const fmt = (v) => fmtValue(v, as, () => (valCol && !/^count/.test(as.agg) ? formatCellValue(v, valCol) : fmtNumber(v)));
  const short = (v) => fmtValue(v, as, () => fmtNumber(v, { compact: true }));
  // Says how the number was made: "Salary (average)" rather than a bare "Salary" over a mean.
  const aggName = (AGGREGATIONS.find((a) => a.id === (c.agg || 'sum'))?.label || '').toLowerCase();
  const valLabel = valC ? `${valCol?.label || valC} (${aggName})` : tr('Count');

  const seen = new Set();
  let filled = 0, features = 0;
  const withData = [];
  if (entry.areas) entry.map.removeLayer(entry.areas);
  const layer = Lf.geoJSON(geo, {
    style: (f) => {
      const v = values.get(areaKey(f.properties?.[prop]));
      const has = Number.isFinite(v);
      return has ? { fillColor: fill(v), fillOpacity: 0.85, color: '#fff', weight: 1 }
        : { fillColor: NO_DATA, fillOpacity: 0.35, color: NO_DATA_EDGE, weight: 1, dashArray: '3 3' };
    },
    onEachFeature: (f, lyr) => {
      features++;
      const k = areaKey(f.properties?.[prop]);
      seen.add(k);
      const v = values.get(k);
      if (Number.isFinite(v)) { filled++; withData.push(lyr); }
      const r = groups.get(k)?.[0];
      const lc = col(labelC);
      const name = r && labelC && r[labelC] != null && r[labelC] !== '' ? (lc ? formatCellValue(r[labelC], lc) : String(r[labelC])) : String(f.properties?.[prop] ?? '');
      lyr.bindTooltip(`<strong>${escapeHtml(name)}</strong><br/>${escapeHtml(valLabel)}: ${Number.isFinite(v) ? escapeHtml(fmt(v)) : tr('No data')}`, { sticky: true });
    },
  });
  entry.areas = layer.addTo(entry.map);
  // Zoom on the areas that have data: five countries of a world file, not the whole world.
  try {
    const b = (withData.length ? Lf.featureGroup(withData) : layer).getBounds();
    if (b.isValid()) zoomTo(entry.map, b, 10);
  } catch {}

  // Named, not just counted: "Not on the map: Singapore" tells the author what to fix.
  const unmatched = [...groups.keys()].filter((k) => !seen.has(k)).map((k) => String(groups.get(k)[0][keyC]).trim());
  const dot = (color, text, edge = '') => `<span class="ap-map-leg"><span class="ap-map-legdot" style="background:${color}${edge}"></span>${escapeHtml(text)}</span>`;
  const f = (v) => escapeHtml(short(v));
  const legend = !vals.length ? ''
    : (gradient
      ? `<span class="ap-map-leg">${f(lo)} <span class="ap-map-ramp" style="background:linear-gradient(to right,${low},${high})"></span> ${f(hi)}</span>`
      : Array.from({ length: n }, (_, i) => dot(shade(i), `${short(i ? breaks[i - 1] : lo)} – ${short(i < n - 1 ? breaks[i] : hi)}`)).join(''))
    + (filled < features ? dot(NO_DATA, tr('No data'), `;border:1px dashed ${NO_DATA_EDGE}`) : '');
  const keys = unmatched.slice(0, 3).join(', ');
  const keyList = unmatched.length > 3 ? tr('{keys} and {more} more', { keys, more: unmatched.length - 3 }) : keys;
  const notOnMap = unmatched.length ? ' · ' + tr('Not on the map: {keys}', { keys: keyList }) : '';
  const text = c.subtitle
    ? interpolate(c.subtitle, { count: filled, total: features, missing: unmatched.length })
    : tr('{filled} of {features} areas with data', { filled, features }) + notOnMap;
  say(`<span>${escapeHtml(text)}</span>` + (legend ? ` &nbsp; ${legend}` : ''));
  setTimeout(() => { try { entry.map.invalidateSize(); } catch {} }, 0);
}

export function resizeMapsIn(scope) {
  (scope || document).querySelectorAll('.ap-map').forEach((container) => {
    const entry = registry.get(container);
    if (entry) setTimeout(() => { try { entry.map.invalidateSize(); } catch {} }, 0);
  });
}

/**
 * Get every map in `scope` ready to be captured by a print, and resolve once it is safe to call
 * window.print().
 *
 * Two things can leave a map blank on paper. The size Leaflet last measured may not be the size it
 * now occupies — invalidateSize settles that. And tiles arrive over the network, so a viewer who
 * opens a printable layout and clicks Print straight away can reach the dialog while the images
 * are still in flight; whatever has not landed by then is simply absent from the PDF. Waiting on
 * the tile <img> elements themselves, rather than a Leaflet event, covers both the initial load
 * and any tile the re-projection asks for.
 *
 * Capped, because a map that will never finish loading must not stop someone printing the rest of
 * their document. A missing tile costs a grey square; a hang costs them the page.
 */
export function settleMapsForPrint(scope, timeoutMs = 3000) {
  const all = [...(scope || document).querySelectorAll('.ap-map')].filter((c) => registry.has(c));
  if (!all.length) return Promise.resolve(0);

  for (const container of all) {
    try { registry.get(container).map.invalidateSize({ animate: false, pan: false }); } catch {}
  }

  // An area map is blank until its GeoJSON has arrived, tiles or not, so that is waited on too.
  const areas = all.map((c) => c._apAreas).filter(Boolean);
  const areasDone = areas.length
    ? Promise.race([Promise.all(areas), new Promise((r) => setTimeout(r, timeoutMs))]) : null;

  // A map with no background has no tiles to wait for.
  const tiled = all.filter((c) => !c.classList?.contains('ap-map--bare'));
  const started = Date.now();
  const tilesDone = !tiled.length ? null : new Promise((resolve) => {
    const check = () => {
      const imgs = tiled.flatMap((c) => [...c.querySelectorAll('img.leaflet-tile')]);
      const pending = imgs.filter((im) => !im.complete).length;
      if ((imgs.length && !pending) || Date.now() - started > timeoutMs) return resolve();
      setTimeout(check, 90);
    };
    // One tick first, so tiles requested by invalidateSize exist as elements before they are counted.
    setTimeout(check, 90);
  });
  return Promise.all([areasDone, tilesDone]).then(() => all.length);
}

// Heuristic: find likely lat/lon columns by name.
export function detectLatLon(columns) {
  const lat = columns.find((c) => /^(lat|latitude|.*_lat|.*latitude)$/i.test(c.id) || /latitude/i.test(c.label || ''));
  const lon = columns.find((c) => /^(lon|lng|long|longitude|.*_lon|.*_lng|.*longitude)$/i.test(c.id) || /longitude/i.test(c.label || ''));
  return { lat: lat?.id || null, lon: lon?.id || null };
}
