// Map: a point can show a column's value in place of its pin (3.12.0).
//
// Asked for by a reader through the contact form: "display the content of a column instead of a
// colored dot". The map is drawn here against a stand-in Leaflet that records every marker, so the
// tests read what the block asked Leaflet for: which icon, which popup, which legend. The first
// group pins down the map as it was (no setting, pins only), because the new path must leave that
// one exactly as 3.11.0 drew it.

import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve as _resolve } from 'node:path';
import { readFileSync } from 'node:fs';

const ROOT = _resolve(dirname(fileURLToPath(import.meta.url)), '..');
const R = (p) => pathToFileURL(_resolve(ROOT, p)).href;

let pass = 0, fail = 0;
const eq = (name, got, want) => {
  if (JSON.stringify(got) === JSON.stringify(want)) pass++;
  else { fail++; console.log(`  FAIL ${name}\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`); }
};
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log(`  FAIL ${name}`); } };

// ---- just enough of a page -------------------------------------------------------------------
// A tag's text must go in as text. Its innerHTML throws, so a version that built the tag from a
// string would fail here rather than in someone's document.
const node = (tag) => {
  const n = {
    tagName: tag.toUpperCase(), className: '', textContent: '', children: [],
    style: { setProperty(k, v) { this[k] = v; } },
    appendChild(c) { n.children.push(c); return c; },
  };
  Object.defineProperty(n, 'innerHTML', { set() { throw new Error('a map tag was built from an HTML string'); } });
  return n;
};
globalThis.document = { createElement: node, createTextNode: (t) => ({ nodeType: 3, textContent: t }), getElementById: () => null, documentElement: {} };
globalThis.getComputedStyle = () => ({ getPropertyValue: () => '' }); // no theme: the default series colours

// ---- a stand-in Leaflet ----------------------------------------------------------------------
// With the cluster plugin, as the widget ships. A cluster layer keeps the options it was made with.
const made = [], maps = [];
const pointsLayer = (cluster) => { const l = { cluster, markers: [], clearLayers() { l.markers = []; }, addLayer(m) { l.markers.push(m); } }; made.push(l); return l; };
const Lf = {
  map: (c) => { const m = { layers: [], setView: () => m, size: { x: 0, y: 0 }, getSize: () => m.size, fitBounds(_, o) { m.fit = o; }, addLayer(l) { m.layers.push(l); }, removeLayer(l) { m.layers = m.layers.filter((x) => x !== l); }, invalidateSize() { m.size = { x: c.clientWidth, y: c.clientHeight }; }, on() {} }; maps.push(m); return m; },
  tileLayer: () => ({}),
  marker: (latlng, opts) => { const mk = { latlng, opts, popup: null, bindPopup(h) { mk.popup = h; return mk; } }; return mk; },
  divIcon: (options) => ({ options }),
  point: (x, y) => ({ x, y }),
  layerGroup: () => pointsLayer(null),
  markerClusterGroup: (opts) => pointsLayer(opts),
  control: { attribution: () => ({ addTo() {} }), zoom: () => ({ addTo() {} }), layers: () => ({ addTo: () => ({ getContainer: () => null }) }) },
};
globalThis.window = { __apLeaflet: Lf };

const { mountMaps, LABEL_POPUP_ANCHOR, tagColors } = await import(R('src/render/map.js'));
const { PALETTES } = await import(R('src/theme/palettes.js'));
const { onColor } = await import(R('src/theme/apply.js'));
const { markerOptions, fitMapColumns } = await import(R('src/builder/block-editor.js'));
const { adaptConfigToTable } = await import(R('src/data/provider.js'));
const { setLocale } = await import(R('src/util.js'));
setLocale('en-US', null);

const PALETTE = ['#6d5efc', '#16c4a6', '#ff8a5b', '#ffd166', '#ef476f', '#4cc9f0'];

// ---- the document ----------------------------------------------------------------------------
const COLS = [
  { id: 'Name', label: 'Name', type: 'Text' },
  { id: 'Dept', label: 'Department', type: 'Choice' },
  { id: 'Lat', label: 'Latitude', type: 'Numeric' },
  { id: 'Lon', label: 'Longitude', type: 'Numeric' },
  { id: 'Staff', label: 'Staff', type: 'Int' },
  { id: 'Office', label: 'Office', type: 'Ref:Offices', refLabels: { 1: 'Berlin HQ', 2: 'Turin' } },
  { id: 'Photo', label: 'Photo', type: 'Attachments' },
  { id: 'Note', label: 'Note', type: 'Text' },
];
const ROWS = [
  { id: 1, Name: 'Ada', Dept: 'Sales', Lat: 52.52, Lon: 13.40, Staff: 12, Office: 1, Photo: ['L', 7], Note: '<img src=x onerror=alert(1)>' },
  { id: 2, Name: 'Bruno', Dept: 'Ops', Lat: 45.07, Lon: 7.69, Staff: 0, Office: 2, Photo: null, Note: '   ' },
  { id: 3, Name: '', Dept: 'Sales', Lat: 48.14, Lon: 11.58, Staff: null, Office: 0, Photo: null, Note: null },
  { id: 4, Name: 'Chen', Dept: 'Ops', Lat: null, Lon: 11.0, Staff: 3, Office: 1, Photo: null, Note: 'x' }, // no coordinates
];
const BASE = { table: 'People', latColumn: 'Lat', lonColumn: 'Lon', labelColumn: 'Name', colorBy: 'Dept', popupColumns: ['Staff'] };

// Mounts one map and returns its markers, the line above it, and how its points cluster.
function container(extra = {}) {
  const count = { innerHTML: '' };
  return {
    _apMap: { block: { id: 'm', type: 'map', config: { ...BASE, ...extra } }, rows: ROWS, columns: COLS, table: 'People' },
    clientWidth: 600, clientHeight: 400, offsetParent: {},
    closest: () => ({ querySelector: () => count }), count,
  };
}
function mount(box) {
  mountMaps({ querySelectorAll: () => [box] });
  const layer = made[made.length - 1];
  return { markers: layer.markers, count: box.count.innerHTML, layer, cluster: layer.cluster };
}
const draw = (extra = {}) => mount(container(extra));
const isPin = (mk) => mk.opts.icon.options.className === 'ap-map-pin';
const tagOf = (mk) => mk.opts.icon.options.html;
const textOf = (mk) => tagOf(mk).children[0].textContent;
// A cluster's settings, and the icon it draws for 5, 50 and 500 points.
const clusterOf = (d) => {
  const { iconCreateFunction, ...opts } = d.cluster;
  return { opts, icons: [5, 50, 500].map((n) => iconCreateFunction({ getChildCount: () => n }).options) };
};
const clusterIcons = (cls) => [[5, 34], [50, 40], [500, 48]].map(([n, s]) => ({ html: `<div class="${cls}"><span>${n}</span></div>`, className: 'ap-cluster-wrap', iconSize: { x: s, y: s } }));

console.log('the map as it was: no setting, pins only');
const pins = draw();
{
  eq('a row without coordinates is left out', pins.markers.length, 3);
  ok('every point is a pin', pins.markers.every(isPin));
  eq('a pin marker is asked for exactly as before', pins.markers.map((m) => Object.keys(m.opts)), [['icon', 'riseOnHover'], ['icon', 'riseOnHover'], ['icon', 'riseOnHover']]);
  eq('the pin keeps its shape and anchor', (({ className, iconSize, iconAnchor, popupAnchor }) => ({ className, iconSize, iconAnchor, popupAnchor }))(pins.markers[0].opts.icon.options),
    { className: 'ap-map-pin', iconSize: [28, 40], iconAnchor: [14, 39], popupAnchor: [0, -36] });
  ok('pins are coloured by department', /fill="#6d5efc"/.test(pins.markers[0].opts.icon.options.html) && /fill="#16c4a6"/.test(pins.markers[1].opts.icon.options.html));
  eq('popups: title, then the tooltip fields', pins.markers.map((m) => m.popup), ['<strong>Ada</strong><br/>Staff: 12', '<strong>Bruno</strong><br/>Staff: 0', 'Staff: —']);
  ok('the line above the map counts and names the colours', /3 mapped · 1 without coordinates/.test(pins.count) && /#6d5efc"><\/span>Sales/.test(pins.count) && /#16c4a6"><\/span>Ops/.test(pins.count));
  eq('pins cluster as before', clusterOf(pins), { opts: { disableClusteringAtZoom: 17, maxClusterRadius: 45, chunkedLoading: true }, icons: clusterIcons('ap-cluster') });
}

console.log('a point shows its value');
{
  const m = draw({ markerColumn: 'Name' });
  eq('the same points are drawn', m.markers.map((x) => x.latlng), pins.markers.map((x) => x.latlng));
  eq('a point with a value shows it, an empty one keeps its pin', m.markers.map((x) => (isPin(x) ? 'pin' : textOf(x))), ['Ada', 'Bruno', 'pin']);
  const ada = m.markers[0];
  eq('the tag hangs from the point, sized by its text', (({ className, iconSize, popupAnchor }) => ({ className, iconSize, popupAnchor }))(ada.opts.icon.options),
    { className: 'ap-map-labelwrap', iconSize: null, popupAnchor: LABEL_POPUP_ANCHOR });
  ok('no iconAnchor, so the wrapper\'s corner is the point', !('iconAnchor' in ada.opts.icon.options));
  eq('the tag takes the point\'s colour from "Color points by"', [tagOf(m.markers[0]).style['--ap-pin'], tagOf(m.markers[1]).style['--ap-pin']], [PALETTE[0], PALETTE[1]]);
  ok('its text colour is the one the fill can carry', m.markers.filter((x) => !isPin(x)).every((x) => tagOf(x).style['--ap-pin-ink'] === onColor(tagOf(x).style['--ap-pin'])));
  eq('the pin left for the empty row keeps its department colour', /fill="#6d5efc"/.test(m.markers[2].opts.icon.options.html), true);
  eq('the whole value is there on hover', [ada.opts.title, ada.opts.riseOnHover], ['Ada', true]);
  // The value is the popup's title here, so only the group is added, in words, after the title.
  eq('the popup also names the group the colour stands for', m.markers.map((x) => x.popup),
    ['<strong>Ada</strong><br/>Department: Sales<br/>Staff: 12', '<strong>Bruno</strong><br/>Department: Ops<br/>Staff: 0', 'Department: Sales<br/>Staff: —']);
  ok('and only adds lines: every line of the pin popup is still there, in order', m.markers.every((x, i) => {
    const had = pins.markers[i].popup.split('<br/>'), has = x.popup.split('<br/>');
    let j = 0; for (const line of has) if (line === had[j]) j++;
    return j === had.length;
  }));
  eq('the line above the map does not change', m.count, pins.count);
  eq('tag classes', [tagOf(ada).className, tagOf(ada).children[0].className], ['ap-map-label', 'ap-map-label__text']);
  eq('clusters are plain discs and gather from twice as far', clusterOf(m), { opts: { disableClusteringAtZoom: 17, maxClusterRadius: 90, chunkedLoading: true }, icons: clusterIcons('ap-cluster ap-cluster--plain') });
}

console.log('the popup on a map of values');
{
  const pop = (extra) => draw(extra).markers.map((x) => x.popup);
  eq('a value that is not the title gets its own line, the whole of it, before the group', pop({ markerColumn: 'Office' }),
    ['<strong>Ada</strong><br/>Office: Berlin HQ<br/>Department: Sales<br/>Staff: 12', '<strong>Bruno</strong><br/>Office: Turin<br/>Department: Ops<br/>Staff: 0', 'Office: —<br/>Department: Sales<br/>Staff: —']);
  eq('a value line is text, and blank reads as a dash', pop({ markerColumn: 'Note' }).map((p) => p.split('<br/>')[1]),
    ['Note: &lt;img src=x onerror=alert(1)&gt;', 'Note: —', 'Department: Sales']);
  eq('a value already among the tooltip fields is not repeated', pop({ markerColumn: 'Staff' }),
    ['<strong>Ada</strong><br/>Department: Sales<br/>Staff: 12', '<strong>Bruno</strong><br/>Department: Ops<br/>Staff: 0', 'Department: Sales<br/>Staff: —']);
  eq('a value that is the group says it once', pop({ markerColumn: 'Dept' })[0], '<strong>Ada</strong><br/>Department: Sales<br/>Staff: 12');
  eq('one colour for all: no group line', pop({ markerColumn: 'Name', colorBy: null }), pins.markers.map((x) => x.popup));
  eq('a group that is the title is not repeated', pop({ markerColumn: 'Name', labelColumn: 'Dept' })[0], '<strong>Sales</strong><br/>Name: Ada<br/>Staff: 12');
  eq('nor one among the tooltip fields', pop({ markerColumn: 'Name', popupColumns: ['Staff', 'Dept'] })[0], '<strong>Ada</strong><br/>Staff: 12<br/>Department: Sales');
}

console.log('one map, drawn again in the other mode');
{
  const box = container();
  const a = mount(box);
  box._apMap.block.config.markerColumn = 'Name';
  const b = mount(box);
  ok('the same map is kept', maps.filter((m) => m.layers.includes(b.layer)).length === 1 && maps.at(-1).layers.length === 1);
  ok('its pin layer is taken off and a value layer put on', b.layer !== a.layer && maps.at(-1).layers[0] === b.layer && b.cluster.maxClusterRadius === 90);
  box._apMap.block.config.markerColumn = null;
  const c = mount(box);
  ok('and back again', c.layer !== b.layer && maps.at(-1).layers[0] === c.layer && c.cluster.maxClusterRadius === 45 && c.markers.every(isPin));
  const d = mount(box);
  ok('drawn again in the same mode, the layer is reused', d.layer === c.layer && d.markers.length === 3);
}

console.log('without the cluster plugin');
{
  const plugin = Lf.markerClusterGroup;
  delete Lf.markerClusterGroup;
  const m = draw({ markerColumn: 'Name' });
  Lf.markerClusterGroup = plugin;
  ok('points go on a plain layer and still show their values', m.cluster === null && m.markers.map((x) => (isPin(x) ? 'pin' : textOf(x))).join() === 'Ada,Bruno,pin');
}

console.log('values of every kind');
{
  const staff = draw({ markerColumn: 'Staff' });
  eq('zero is a value; an empty number keeps the pin', staff.markers.map((x) => (isPin(x) ? 'pin' : textOf(x))), ['12', '0', 'pin']);
  const office = draw({ markerColumn: 'Office' });
  eq('a Reference shows the row it points at; an empty one (0) keeps the pin', office.markers.map((x) => (isPin(x) ? 'pin' : textOf(x))), ['Berlin HQ', 'Turin', 'pin']);
  const note = draw({ markerColumn: 'Note' });
  eq('markup in a cell stays text; blank space keeps the pin', note.markers.map((x) => (isPin(x) ? 'pin' : textOf(x))), ['<img src=x onerror=alert(1)>', 'pin', 'pin']);
  const gone = draw({ markerColumn: 'Deleted' });
  ok('a column the table no longer has draws pins, as before', gone.markers.length === 3 && gone.markers.every(isPin));
  eq('with the popups, legend and clusters of a pin map', [gone.markers.map((x) => x.popup), gone.count, clusterOf(gone)], [pins.markers.map((x) => x.popup), pins.count, clusterOf(pins)]);
  const single = draw({ markerColumn: 'Name', colorBy: null });
  eq('with a single colour every tag takes the first series colour', single.markers.filter((x) => !isPin(x)).map((x) => tagOf(x).style['--ap-pin']), [PALETTE[0], PALETTE[0]]);
  ok('and the line above the map names no colours', !/ap-map-leg/.test(single.count));
}

console.log('the points fit into the map, also into a very small one');
{
  const padding = (w, h) => { mount(Object.assign(container(), { clientWidth: w, clientHeight: h })); return maps[maps.length - 1].fit?.padding; };
  eq('30px free on every side of a map on a page, also if it was 0 wide before: the window changed while its page was not shown', padding(600, 400), [30, 30]);
  eq('and of a small one', padding(120, 160), [30, 30]);
  eq('at 60px, half of it is left for the points: with 30 there was nothing, and the map stayed grey', padding(60, 160), [15, 15]);
}

console.log('the text on a tag can be read, in every palette');
{
  // WCAG 2 contrast, worked out here rather than borrowed from the code under test.
  const lum = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const series = PALETTES.flatMap((p) => (p.series || []).filter((c) => /^#[0-9a-f]{6}$/i.test(c)).map((c) => ({ p: p.id, c })));
  ok('every palette has its series colours to test', series.length >= 100);
  const low = series.filter(({ c }) => { const { fill, ink } = tagColors(c); return ratio(fill, ink) < 4.5; });
  eq('every series colour of every palette carries its tag text at 4.5:1 or more', low.map(({ p, c }) => `${p} ${c}`), []);
  const moved = series.filter(({ c }) => tagColors(c).fill !== c);
  ok('a colour that already carries its text is used exactly', series.every(({ c }) => {
    const ink = onColor(c); return ratio(c, ink) < 4.5 || tagColors(c).fill === c;
  }));
  ok('only the few that do not are moved, and only a shade', moved.length > 0 && moved.length <= 5 && moved.every(({ c }) => {
    const a = tagColors(c).fill; return [1, 3, 5].every((i) => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(c.slice(i, i + 2), 16)) <= 24);
  }));
}

console.log('the editor');
{
  const opts = markerOptions(COLS);
  eq('first choice: a pin', opts[0], { value: '', label: '— a pin —' });
  eq('every column but an Attachments one, in table order', opts.slice(1).map((o) => o.value), ['Name', 'Dept', 'Lat', 'Lon', 'Staff', 'Office', 'Note']);
  eq('labels are the column labels', opts.find((o) => o.value === 'Dept').label, 'Department');
  eq('no columns: just the pin', markerOptions([]), [{ value: '', label: '— a pin —' }]);

  const cols = (...ids) => ids.map((id) => ({ id, label: id, type: 'Any' }));
  const c = fitMapColumns({ latColumn: 'Lat', lonColumn: 'Lon', markerColumn: 'Name' }, cols('Name', 'Lat', 'Lon'));
  eq('opening the editor keeps the setting', c.markerColumn, 'Name');
  fitMapColumns(c, cols('Name', 'Latitude', 'Longitude'), { tableChanged: true });
  eq('a new table that has the column keeps it', c.markerColumn, 'Name');
  fitMapColumns(c, cols('Store', 'Latitude', 'Longitude'), { tableChanged: true });
  eq('a new table without it goes back to pins', c.markerColumn, null);
  const o = fitMapColumns({ latColumn: 'Lat', lonColumn: 'Lon', markerColumn: 'Gone' }, cols('Lat', 'Lon'));
  eq('opening keeps a column since renamed, so the dropdown can say so', o.markerColumn, 'Gone');
}

console.log('fitting a dashboard to a table');
{
  const provider = { defaultTable: () => 'People', tables: () => [{ id: 'People' }], columns: () => COLS };
  const site = (cfg) => ({ tabs: [{ id: 't', blocks: [{ id: 'm', type: 'map', span: 12, config: cfg }] }] });
  const blockOf = (c) => c.tabs[0].blocks[0].config;
  eq('a value column the table lacks goes back to pins', blockOf(adaptConfigToTable(site({ ...BASE, markerColumn: 'Gone' }), provider)).markerColumn, null);
  eq('one it has stays', blockOf(adaptConfigToTable(site({ ...BASE, markerColumn: 'Office' }), provider)).markerColumn, 'Office');
  ok('a map saved without the setting does not gain it', !('markerColumn' in blockOf(adaptConfigToTable(site({ ...BASE }), provider))));
  // The demo's area map is marked needsKey: without a column for its key it would only ask to be set up.
  const areaBlocks = (mark, columns) => adaptConfigToTable({ tabs: [{ id: 't', blocks: [{ id: 'a', type: 'map', span: 12, ...mark, config: { mode: 'areas', keyColumn: 'Country' } }] }] }, { ...provider, columns: () => columns }).tabs[0].blocks.length;
  eq('the demo area map is left out when the table has no key column', areaBlocks({ needsKey: true }, COLS), 0);
  eq('and stays when the table has it', areaBlocks({ needsKey: true }, [...COLS, { id: 'Country', label: 'Country', type: 'Text' }]), 1);
  eq('an area map without the mark is never dropped', areaBlocks({}, COLS), 1);
}

console.log('the drawing adds up');
{
  // The tip of the pointer is the coordinate and the popup opens at the top of the tag. Both are
  // numbers in the CSS and one in map.js, so a change to the tag's padding must move the anchor.
  const css = readFileSync(_resolve(ROOT, 'src/styles/site.css'), 'utf8');
  const rule = (sel) => (css.match(new RegExp(sel.replace(/[.:]/g, '\\$&') + ' \\{([^}]*)\\}')) || [])[1] || '';
  const px = (decl, prop, i = 0) => Number(((decl.match(new RegExp(`(?:^|[;\\s])${prop}:\\s*([^;]+)`)) || [])[1] || '').trim().split(/\s+/)[i]?.replace('px', ''));
  const tag = rule('.ap-map-label');
  const pad = px(tag, 'padding'), line = px(tag, 'line-height'), border = px(tag, 'border'), lift = px(tag, 'bottom');
  const edge = px(rule('.ap-map-label::before'), 'border-width');
  eq('CSS read', [pad, line, border, lift, edge], [3, 16, 2, 7, 9]);
  eq('the white pointer\'s tip is the point: it starts inside the edge and reaches down by the lift', edge - border, lift);
  eq('the popup opens at the top of the tag', -LABEL_POPUP_ANCHOR[1], 2 * pad + line + 2 * border + lift);
  ok('keyboard focus shows on the tag, since the wrapper has no size', /\.ap-map-labelwrap:focus-visible \.ap-map-label \{ outline: 2px solid/.test(css));
  // Browsers leave fills off paper unless asked; a tag, a cluster and a legend dot are all fills.
  const print = css.slice(css.indexOf('@media print {'));
  ok('tags, clusters and legend dots keep their colour in print', /\.ap-map-label, \.ap-cluster, \.ap-map-legdot \{ -webkit-print-color-adjust: exact; print-color-adjust: exact; \}/.test(print));
  const plain = rule('.ap-cluster--plain');
  ok('a plain cluster is a white disc with a dark count', /background: #fff;/.test(plain) && /color: #111422;/.test(plain));
  const editor = readFileSync(_resolve(ROOT, 'src/builder/block-editor.js'), 'utf8');
  ok('the setting\'s hint says nearby points show as a count', /A row with no value keeps its pin\. Points close together show as a count until you zoom in\./.test(editor));
  const picker = readFileSync(_resolve(ROOT, 'src/builder/template-picker.js'), 'utf8');
  ok('a template\'s value column is matched to the user\'s table like its other columns', /c\.labelColumn, c\.markerColumn, c\.keyColumn\)/.test(picker) && /'labelColumn', 'markerColumn', 'keyColumn'\]/.test(picker));
}

console.log(`map labels: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
