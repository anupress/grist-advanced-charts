// The prebuilt demo site — the FIRST thing anyone sees after pasting the widget URL into Grist
// (step 3 of the published guide: "explore sample data"). Its job is therefore not just to look
// good but to TEACH: what this widget is, what it can build, and how to make it yours.
//
// It is organized so each page answers one question, rather than being a pile of blocks:
//   Overview      — "what could my table look like?"      (the aspirational dashboard)
//   Chart types   — "what can it draw?"                   (all 11 chart types, labelled)
//   Live data     — "does it read my real rows?"          (table, breakdowns, map, calendar)
//   Team          — "does it handle more than one table?" (a second table, People)
//   Page elements — "is it only charts?"                  (the website blocks)
//   Get started   — "how do I do this with my data?"      (the five steps, privacy, FAQ)
//
// It also doubles as the sensible starting point once a real user begins editing, and as the
// coverage net for the block library: every one of the 28 block types and all 11 chart types
// appear here, each in a place where it makes sense rather than dumped on one "showcase" page.

import {
  text, accordion, counter, iconBlock, button, urlTarget, tabTarget, spacer, image, testimonials,
  calcEmbed, placeholderImage,
} from './templates/_helpers.js';
import { designSignature } from '../util.js';
import { SITE_VERSION } from './upgrade.js';
import { tr, localizeTemplate } from '../i18n.js';

// A genuinely blank starting point, for "Start from scratch". Not a stripped-down copy of the demo
// — one empty page, no blocks, no sample copy, no createdTables record — so the first thing a user
// sees is their own canvas and the Add Element button, with nothing of ours to delete first.
// Deliberately keeps a header title and one page: a site with zero pages has nothing to click and
// no way back into the editor.
export function emptySite() {
  return {
    version: SITE_VERSION,
    theme: { paletteId: 'aurora', fontId: 'system', mode: 'auto' },
    dataTable: null,
    header: { logoData: null, title: tr('My dashboard'), slogan: '', menu: [{ label: tr('Page 1'), tab: 'tab-1' }] },
    footer: { text: '', links: [], showCredit: true },
    tabs: [{ id: 'tab-1', title: tr('Page 1'), hero: { enabled: false }, blocks: [] }],
  };
}

const GUIDE = 'https://anupress.com/advanced-charts-grist-widget-guide/';
const VIOLET = '#6d5efc';
const TEAL = '#16c4a6';

// Lightweight gradient "photo" used only to demo the hero slider (no bundled image files).
const demoSlide = (c1, c2) => 'data:image/svg+xml,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="420"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="1200" height="420" fill="url(#g)"/><circle cx="1010" cy="70" r="240" fill="#fff" opacity="0.08"/><circle cx="160" cy="380" r="190" fill="#fff" opacity="0.06"/></svg>`);

const stat = (id, label, column, agg, icon, fmt, span = 3) =>
  ({ id, type: 'stat', span, config: { table: 'Sales', label, column, agg, icon, format: fmt, deltaBy: 'Month' } });

// On Overview and on Chart types: "Same choice on every page" makes it one filter shown twice.
const regionSlicer = (id) =>
  ({ id, type: 'slicer', span: 12, config: { table: 'Sales', column: 'Region', label: 'Region', style: 'chips', multi: true, showCounts: true, shared: true } });

const chart = (id, title, chartType, dims, measures, extra = {}, span = 6) =>
  ({ id, type: 'chart', span, config: { table: 'Sales', title, chartType, dims, measures, agg: 'sum', ...extra } });

const BASE_SITE = {
  version: SITE_VERSION,
  theme: { paletteId: 'aurora', fontId: 'system', mode: 'auto' },
  dataTable: 'Sales',
  header: {
    logoData: null, // null => ANUPRESS brand mark
    title: 'Advanced Charts',
    slogan: 'Turn any Grist table into a dashboard',
    menu: [
      { label: 'Overview', tab: 'tab-overview' },
      { label: 'Chart types', tab: 'tab-charts' },
      { label: 'Live data', tab: 'tab-live' },
      { label: 'Team', tab: 'tab-team' },
      { label: 'Page elements', tab: 'tab-elements' },
      { label: 'Get started', tab: 'tab-start' },
    ],
  },
  footer: {
    text: '© 2026 Advanced Charts — a free, open-source widget for Grist.',
    links: [{ label: 'Overview', tab: 'tab-overview' }, { label: 'Get started', tab: 'tab-start' }],
    showCredit: true,
  },
  tabs: [
    {
      id: 'tab-overview', title: 'Overview',
      hero: {
        title: 'This is a Grist table 👋',
        subtitle: 'Every number, chart and map on this page is read live from one ordinary table — no export, no BI tool, no server in the middle.',
        align: 'left', vAlign: 'bottom', size: 'xl', autoplay: true, interval: 6,
        slides: [
          { image: demoSlide(VIOLET, TEAL), title: 'This is a Grist table 👋', subtitle: 'Read live from 48 rows of demo data — nothing here is hard-coded.' },
          { image: demoSlide(TEAL, '#ff8a5b'), title: 'Point it at your own data', subtitle: 'Any table, any columns — text, number, choice, date, yes/no.' },
          { image: demoSlide('#7048e8', '#e64980'), title: 'Publish it as a page', subtitle: 'Menus, themes, dark mode and twenty-six kinds of block.' },
        ],
      },
      blocks: [
        // The reader's control, first, so the four cards and four charts below visibly answer to it.
        regionSlicer('s0'),
        stat('s1', 'Total Revenue', 'Revenue', 'sum', 'coins', { compact: true, currency: '$' }),
        stat('s2', 'Units Sold', 'Units', 'sum', 'cart', { compact: true }),
        stat('s3', 'Total Profit', 'Profit', 'sum', 'trending', { compact: true, currency: '$' }),
        // "Latest period only": the last month against the one before, where the three others add up the year.
        { id: 's4', type: 'stat', span: 3, config: { table: 'Sales', label: 'Satisfaction, latest month', column: 'Satisfaction', agg: 'avg', icon: 'star', format: { decimals: 1 }, deltaBy: 'Month', value: 'latest' } },
        chart('c1', 'Revenue over time', 'area', ['Month'], ['Revenue'], { smooth: true }, 8),
        chart('c2', 'Revenue by category', 'doughnut', ['Category'], ['Revenue'], {}, 4),
        chart('c3', 'Profit by region', 'column', ['Region'], ['Profit'], { sortByValue: true, showValues: true }, 6),
        chart('c4', 'Units by channel', 'column', ['Channel'], ['Units'], { showValues: true }, 6),
        { id: 'c5', type: 'progress', span: 12, config: { title: 'Annual revenue goal', mode: 'data', table: 'Sales', valueColumn: 'Revenue', agg: 'sum', target: 3000000, prefix: '$', suffix: '', color: VIOLET } },
        text('c6', 'Everything above came from one table',
          'Four KPI cards, four charts and a progress bar — all reading the same 48-row demo table, each pointed at a different column. Nothing was typed in by hand, so when the rows change the page changes with them. Pick a region in the slicer at the top and every one of them narrows to match, and so do the charts on the next page: the two slicers share one choice. The satisfaction card shows the latest month alone, against the month before. Use the menu to see what else the widget can draw, or jump straight to <b>Get started</b> to point it at your own document.'),
        button('c7', 'Show me how to use my own data', 'primary', 'center', tabTarget('tab-start'), 12),
      ],
    },
    {
      id: 'tab-charts', title: 'Chart types',
      hero: { title: 'Eleven ways to draw it 📊', subtitle: 'The same demo table, plotted every way the widget knows how — with a note on when each one is the right choice.' },
      blocks: [
        text('g0', 'Not sure which to pick?',
          'The <b>guided chart wizard</b> reads the shape of your data and recommends one, so you never have to know what a treemap is for. This page shows the full set anyway, because seeing them side by side is the fastest way to recognise the one you want.'),
        regionSlicer('g00'),
        chart('g1', 'Column — compare categories', 'column', ['Region'], ['Revenue'], { sortByValue: true, showValues: true }, 6),
        chart('g2', 'Bar — the same, but for long labels', 'bar', ['Product'], ['Revenue'], { sortByValue: true, limit: 8, showValues: true }, 6),
        chart('g3', 'Line — change over time', 'line', ['Month'], ['Revenue', 'Profit'], { smooth: true }, 6),
        chart('g4', 'Area — a total that accumulates', 'area', ['Month'], ['Units'], { smooth: true }, 6),
        chart('g5', 'Pie — share of a whole', 'pie', ['Channel'], ['Revenue'], {}, 4),
        chart('g6', 'Doughnut — the same, with room in the middle', 'doughnut', ['Category'], ['Revenue'], {}, 4),
        chart('g7', 'Treemap — many parts at once', 'treemap', ['Product'], ['Revenue'], {}, 4),
        // Stages as MEASURES: no category, two or more values in the order they happen. Revenue
        // then Profit is the only true chain in this demo table — profit is part of revenue, not a
        // sibling of it — so the second stage's label reads as the margin, which is exactly the
        // drop-off a funnel exists to show. Marketing's template has the four-stage version.
        chart('g8', 'Funnel — stages that narrow', 'funnel', [], ['Revenue', 'Profit'],
          { showValues: true, subtitle: 'Each value is a stage; the label is what survives the one before' }, 4),
        // The same chart type built the other way, shown next to it on purpose. Grouping by a
        // category is what most people try first, and it only tells the truth when that column is
        // cumulative — a status or channel field partitions the total instead, so the widths are
        // just a sorted bar chart bent into a triangle. Easier to see the difference side by side
        // than to explain it.
        chart('g8b', 'Funnel — from a category instead', 'funnel', ['Channel'], ['Units'],
          { sortByValue: true, subtitle: 'Only honest when the column is cumulative — these are just sorted' }, 4),
        chart('g9', 'Radar — several categories compared', 'radar', ['Category'], ['Satisfaction'], { agg: 'avg' }, 4),
        // A gauge wants one number and no category dimension, so dims:[] is deliberate here —
        // groupAggregate treats an empty dims list as "aggregate the whole table to a single value".
        chart('g10', 'Gauge — one number against a scale', 'gauge', [], ['Satisfaction'], { agg: 'avg' }, 4),
        // Widened from 6 to make the thirteen charts tile the 12-column grid cleanly again after
        // the second funnel joined the row above: 4+4+4, 4+8, 12.
        chart('g11', 'Scatter — is one thing driving another?', 'scatter', ['Category'], ['Units', 'Revenue'], {}, 8),
        // Units by region: the split of this table where no segment is empty or too thin for its value.
        chart('g12', 'Stacked column — parts within a whole', 'column', ['Region', 'Category'], ['Units'], { stacked: true, showValues: true }, 12),
        text('g13', 'Every chart is configurable',
          'Chart type, columns, how values are grouped (sum, average, count, distinct count, minimum, maximum, median, standard deviation), sort order, series limits, smoothing, stacking, colours and the values written on the bars are all editable from the panel — no formulas required. The tag naming the chart type, at the top right of each card, can be hidden for the whole site under <b>Settings → Design</b>.'),
      ],
    },
    {
      id: 'tab-live', title: 'Live data',
      hero: { title: 'It reads your actual rows 🔎', subtitle: 'Not a screenshot and not a copy — searchable tables, grouped counts, maps, and a calendar that writes back.' },
      blocks: [
        {
          id: 'l1', type: 'livetable', span: 12,
          config: {
            title: 'Every row, searchable and sortable', table: 'Sales',
            columns: ['Month', 'Region', 'Category', 'Product', 'Units', 'Revenue', 'Profit', 'Margin'],
            pageSize: 8, searchable: true, sortable: true, defaultSort: null,
            // G = Profit in the RENDERED order, which follows the table's own column order
            // (render/livetable.js filters allCols) — not the order of the array above.
            highlights: [{ ranges: 'G1:G48', color: '#d3f9d8' }],
          },
        },
        text('l2', '',
          'Type in the search box, or click a column heading to sort. The <b>Profit</b> column is tinted using a spreadsheet-style range (<code>G1:G48</code>) — useful for drawing the eye to the column that matters, without touching your data.'),
        { id: 'l3', type: 'breakdown', span: 4, config: { table: 'Sales', title: 'Rows by region', column: 'Region', limit: 12, subtitle: '%groups regions' } },
        { id: 'l4', type: 'breakdown', span: 4, config: { table: 'Sales', title: 'Rows by category', column: 'Category', limit: 12 } },
        { id: 'l5', type: 'breakdown', span: 4, config: { table: 'Sales', title: 'Rows by channel', column: 'Channel', limit: 12, display: 'chart', chartType: 'doughnut' } },
        text('l6', 'Breakdowns count rows; charts measure them',
          'A breakdown answers "how many of each?" and shows as either a list or a chart. Reach for it when you want a count of a choice column — and for a chart when you want to sum or average a number.'),
        { id: 'l7', type: 'divider', span: 12, config: { style: 'dashed', thickness: 1, color: null } },
        {
          id: 'lv1', type: 'livetable', span: 12,
          config: {
            title: 'Invoices', table: 'Invoices',
            columns: ['InvoiceNumber', 'Client', 'IssueDate', 'DueDate', 'Amount', 'Status'],
            pageSize: 6, searchable: true, sortable: true, defaultSort: null, highlights: [],
          },
        },
        {
          id: 'lv2', type: 'invoice', span: 12,
          config: {
            title: 'Send one of them', documentTitle: 'Invoice', table: 'Invoices',
            numberColumn: 'InvoiceNumber', clientColumn: 'Client',
            dateColumn: 'IssueDate', dueColumn: 'DueDate',
            amountColumn: 'Amount', statusColumn: 'Status', noteColumn: 'Note',
            clientTable: 'Clients', clientNameColumn: 'Name',
            clientAddressColumns: ['Street', 'City', 'Country'],
            itemsTable: 'InvoiceItems', itemsLinkColumn: 'Invoice',
            itemDescColumn: 'Description', itemQtyColumn: 'Quantity',
            itemPriceColumn: 'UnitPrice', itemTotalColumn: 'LineTotal',
            singleLineLabel: 'Services rendered',
            from: {
              name: 'Anupress Studio', address: '12 Fore Street\nLondon EC2Y 5EN',
              email: 'billing@example.com', phone: '+1 (212) 555-0100', taxId: 'GB123456789',
              logoData: null,
            },
            terms: 'Payment due within 30 days. Bank details on request.',
            currency: '$', taxRate: 20, taxLabel: 'VAT', taxIdLabel: 'VAT no.', accent: null, rowId: null,
          },
        },
        text('lv3', 'A row becomes a document',
          'Pick an invoice above and it renders below as something you can actually send — your details, the client\'s address, every line with its quantity and unit price, tax and total. <b>Print / Save as PDF</b> prints just the invoice, not the page around it. It reads line items from their own table here; point it at a single amount column instead and it bills that as one line, so it works before you have restructured anything.'),
        { id: 'l8', type: 'calendar', span: 12, config: { title: 'Anything with a date becomes a calendar', table: 'Tasks', dateColumn: 'DueDate', titleColumn: 'Task', detailColumns: ['AssignedTo', 'Project', 'Status', 'Notes'], colorBy: 'Priority', draggable: true } },
        text('l9', '',
          'Click an event for its details, or a day\'s <b>+N more</b> link to see everything on that date. On a published page, dragging an event to another day writes the new date straight back to your table — and anything changed directly in Grist shows up here within about 15 seconds, with no refresh.'),
      ],
    },
    {
      id: 'tab-team', title: 'Team',
      hero: { title: 'More than one table 🧑‍🤝‍🧑', subtitle: 'Blocks on one page can each read a different table. This page is a 36-row People table — not the Sales data behind every other page.' },
      blocks: [
        { id: 'm1', type: 'stat', span: 3, config: { table: 'People', label: 'Headcount', column: 'Name', agg: 'count', icon: 'users', format: {} } },
        { id: 'm2', type: 'stat', span: 3, config: { table: 'People', label: 'Avg Age', column: 'Age', agg: 'avg', icon: 'pulse', format: { decimals: 0 } } },
        { id: 'm3', type: 'stat', span: 3, config: { table: 'People', label: 'Avg Salary', column: 'Salary', agg: 'avg', icon: 'coins', format: { compact: true, currency: '$' } } },
        { id: 'm4', type: 'stat', span: 3, config: { table: 'People', label: 'Avg Performance', column: 'Rating', agg: 'avg', icon: 'star', format: { decimals: 1 } } },
        { id: 'm5', type: 'chart', span: 6, config: { table: 'People', title: 'Headcount by department', chartType: 'column', dims: ['Department'], measures: ['Name'], agg: 'count', sortByValue: true } },
        { id: 'm6', type: 'chart', span: 6, config: { table: 'People', title: 'Average salary by department', chartType: 'bar', dims: ['Department'], measures: ['Salary'], agg: 'avg', sortByValue: true } },
        { id: 'm7', type: 'map', span: 12, config: { table: 'People', title: 'Where the team is', subtitle: '%count team members mapped · %missing without coordinates', latColumn: 'Latitude', lonColumn: 'Longitude', labelColumn: 'Name', colorBy: 'Department', popupColumns: ['Role', 'City', 'Salary'] } },
        // Natural Earth, public domain, pinned to a release: 208 KB over the wire, read by the browser
        // from jsDelivr. Singapore is too small for this scale and is named as missing, on purpose:
        // it is what an author sees when a key has no area.
        // needsKey: left out on first connect when the reader's table has no key column (data/provider.js).
        { id: 'm10', type: 'map', span: 12, needsKey: true, config: { table: 'People', title: 'Average salary by country', mode: 'areas',
          geojsonUrl: 'https://cdn.jsdelivr.net/gh/nvkelso/natural-earth-vector@v5.1.2/geojson/ne_110m_admin_0_countries.geojson',
          featureProperty: 'NAME', keyColumn: 'Country', valueColumn: 'Salary', agg: 'avg', scale: 'gradient', basemap: false } },
        text('m8', 'Points or areas, from the same rows',
          'Point the map block at two numeric columns and it plots and clusters your rows, colours the pins by any other column, and shows whichever fields you choose when a pin is clicked. Or have it fill areas: give it a GeoJSON file of countries, regions or districts and the column holding the same names or codes, and each area takes the colour of its value. A name with no area in the file is listed under the title. Map tiles and area files are the only things this widget fetches from outside: their hosts see your IP address and the map area, never your data.'),
        { id: 'm9', type: 'chart', span: 12, config: { table: 'People', title: 'Age vs salary by department', chartType: 'scatter', dims: ['Department'], measures: ['Age', 'Salary'], agg: 'avg' } },
      ],
    },
    {
      id: 'tab-elements', title: 'Page elements',
      hero: { title: 'It builds pages, not just charts 🧩', subtitle: 'The blocks below hold no data at all — they are what turn a dashboard into something you would happily send to a client.' },
      blocks: [
        // Eight small blocks in one Grid block, four across by two down. They used to be eight
        // separate blocks on the page; as a grid they move, resize and print as one, and the
        // demo shows the container doing its job rather than describing it.
        { id: 'e0', type: 'grid', span: 12, config: { title: '', cols: 4, rows: 2, gap: 'normal', cells: [
          iconBlock('e1', 'sparkles', 'l', VIOLET, '#ffffff', 'center', 3),
          iconBlock('e2', 'target', 'l', TEAL, '#ffffff', 'center', 3),
          iconBlock('e3', 'shield', 'l', '#7048e8', '#ffffff', 'center', 3),
          iconBlock('e4', 'star', 'l', '#e64980', '#ffffff', 'center', 3),
          counter('e5', 'Block types', 0, 28, {}, 3),
          counter('e6', 'Chart types', 0, 11, {}, 3),
          counter('e7', 'Starter templates', 0, 9, {}, 3),
          counter('e8', 'Servers in the middle', 0, 0, {}, 3),
        ] } },
        text('e9', 'Icons, counters, and the grid holding them',
          'The eight blocks above sit in one Grid block, four across by two down, so they move and resize together. Counters animate upward when they scroll into view, and hold still if your system asks for reduced motion. Both take any icon from the built-in set, or an SVG of your own.'),
        { id: 'e10', type: 'divider', span: 12, config: { style: 'solid', thickness: 1, color: null } },
        image('e11', placeholderImage(VIOLET, TEAL), 'A published dashboard on a laptop screen', 'Images can be uploaded, or pulled from a Grist attachment column', 6),
        // Sample text, deliberately. These are not real quotes about this widget, and writing
        // them as if they were would be inventing endorsements — so they say what the block does.
        testimonials('e12', 'Testimonials — sample text, replace with your own', [
          { name: 'Your reviewer', quote: 'Each card holds a name, a quote, a star rating and an optional photo.', rating: 5, photoData: null },
          { name: 'A second reviewer', quote: 'Add as many as you like. They wrap onto their own row on a narrow screen.', rating: 4, photoData: null },
        ], 6),
        { id: 'e13', type: 'pricing', span: 8, config: { title: 'Pricing tables, if you need one', plans: [
          { name: 'Advanced Charts', price: '$0', period: 'forever', features: ['All 28 block types', 'All 11 chart types', '9 starter templates', 'Open source and self-hostable'], highlighted: true, buttonLabel: 'Read the guide', buttonTarget: urlTarget(GUIDE) },
          { name: 'Your dashboard', price: 'Yours', period: 'to keep', features: ['Lives in your own document', 'No account, no sign-up', 'No analytics, no tracking', 'Works on self-hosted Grist'], highlighted: false, buttonLabel: 'Get started', buttonTarget: tabTarget('tab-start') },
        ] } },
        { id: 'e14', type: 'countdown', span: 4, config: { title: 'Countdowns for launches & deadlines', targetDate: new Date(Date.now() + 21 * 86400000).toISOString(), expiredText: 'The date has passed — this message replaces the timer.', color: VIOLET } },
        // One page per row of the People table, on a sheet of ten badges.
        { id: 'e22', type: 'free', span: 6, config: { title: '', table: 'People', w: 85, h: 55, sheet: { w: 210, h: 297, cols: 2, rows: 5 }, items: [
          { id: 'b1', kind: 'rect', x: 0, y: 0, w: 85, h: 13, bg: VIOLET, stroke: 0 },
          { id: 'b2', kind: 'text', x: 5, y: 3, w: 75, h: 7, text: '%Department', size: 13, bold: true, color: '#ffffff', valign: 'middle' },
          { id: 'b3', kind: 'text', x: 5, y: 16.5, w: 75, h: 10, text: '%Name', size: 22, bold: true, valign: 'middle' },
          { id: 'b4', kind: 'text', x: 5, y: 27, w: 50, h: 6, text: '%Role, %City', size: 11 },
          { id: 'b5', kind: 'line', x: 5, y: 37, w: 48, h: 2, stroke: 0.2, strokeColor: '#9aa0ad' },
          { id: 'b6', kind: 'check', x: 5, y: 43, w: 5, h: 5, on: { column: 'Remote', op: 'has' } },
          { id: 'b7', kind: 'text', x: 12, y: 43, w: 41, h: 5, text: 'Works remotely', size: 10, valign: 'middle' },
          { id: 'b8', kind: 'qr', x: 59, y: 30, w: 21, h: 21, value: '%Name, %Role, %City' },
        ] } },
        text('e23', 'Labels, badges and forms, to the millimetre',
          'Each badge is one row of the People table. In the designer you drag texts, pictures, codes, tick boxes and small tables to their place, in millimetres, and they print at exactly that size: one per page, or on a sheet of labels. Use the arrows to see the next person.', 6),
        { id: 'e15', type: 'pagebreak', span: 12, config: {} },
        text('e16', 'And a sandbox for anything else',
          'The embed block takes your own HTML, CSS and JavaScript and runs it in a sandboxed frame — useful for an iframe, a third-party snippet, or something small like the calculator below. It is given no access to your Grist document unless you switch that on, and then your code can use the Grist plugin API exactly as a custom widget would.'),
        calcEmbed('e17', {
            title: 'Percentage change', resultLabel: 'Change',
            fields: [
              { key: 'before', label: 'Was', value: 88936 },
              { key: 'after', label: 'Now', value: 148500 },
            ],
            expr: 'v.before ? ((v.after - v.before) / v.before) * 100 : 0', suffix: '%', decimals: 1,
            note: 'Real HTML, CSS and JavaScript running in a sandboxed frame — try changing the numbers. The defaults are the first and last month of revenue in this demo.',
          }),
        text('e20', 'A widget inside the widget',
          'The Widget block puts any Grist custom widget on the page by its URL — the same address you would give Grist. It reads the table you choose for it, you map the columns it asks for in the editor, and it keeps its own settings with the page. Below, a small example widget that ships with this one; outside a document it shows sample rows.'),
        // Relative on purpose: it resolves against wherever this widget is served from, so the demo
        // works on the published page and on a self-hosted copy alike. Outside a document the host
        // answers its data request with "not live" and the page falls back to its sample rows.
        { id: 'e21', type: 'widget', span: 12, config: { title: 'Rows at a glance', url: 'examples/nested-widget.html', height: 330, table: 'Sales', mappings: { Label: 'Product', Value: 'Revenue' },
          requested: { columns: [
            { name: 'Label', title: 'Label', type: 'Any', optional: false, description: 'Shown in the first column' },
            { name: 'Value', title: 'Value', type: 'Numeric,Int,Any', optional: true, description: 'Shown as a number with a bar' },
          ], requiredAccess: 'read table' } } },
        spacer('e18', 20),
        button('e19', 'See every block in the Add Section panel', 'ghost', 'center', urlTarget(GUIDE), 12),
      ],
    },
    {
      id: 'tab-start', title: 'Get started',
      hero: { title: 'Make this yours in five steps ⚡', subtitle: 'You are already looking at step three. The rest takes a couple of minutes.' },
      blocks: [
        { id: 'x1', type: 'timeline', span: 12, config: { title: 'From demo data to your own dashboard', items: [
          { date: 'Step 1', title: 'Add a custom widget in Grist', description: 'On any page choose Add New → Add Widget to Page, pick Custom, and select the table you want to start from.' },
          { date: 'Step 2', title: 'Paste the widget URL', description: 'Open the three-dot menu → Widget options, and paste the Advanced Charts URL from the guide. Grist asks whether to allow the widget full document access: accept, and it is settled once.' },
          { date: 'Step 3', title: 'Explore the sample data', description: 'This page. Nothing here has touched your document yet — click around, switch pages, try the calendar and the search box.' },
          { date: 'Step 4', title: 'Click Edit and read the consent screen', description: 'It says what the widget writes into your document and what it never does. Full document access, allowed in step 2, is what lets blocks read any table and lets the calendar write a moved date back; if it was declined, set Access level to Full document access in the widget panel.' },
          { date: 'Step 5', title: 'Build and publish', description: 'Add elements, point them at your columns, pick a theme, and save. The layout is stored in the document itself, so anyone who can see the page sees the dashboard.' },
        ] } },
        text('x2', 'Or start from a template',
          'Nine ready-made starter sites ship with the widget — Research Labs, Nonprofits, Legal, Higher Education, Marketing, Finance &amp; Accounting, Developers, Small Business and Sports Facility Management. Each arrives complete with its own demo tables, so you can see the finished shape first and swap in your own data afterwards. Click <b>Edit → Templates</b> to browse them.'),
        { id: 'x3', type: 'stat', span: 3, config: { table: 'Sales', label: 'Rows in this demo', column: 'Product', agg: 'count', icon: 'database', format: {} } },
        { id: 'x4', type: 'stat', span: 3, config: { table: 'Sales', label: 'Regions covered', column: 'Region', agg: 'countd', icon: 'globe', format: {} } },
        counter('x5', 'Accounts required', 0, 0, {}, 3),
        counter('x6', 'Minutes to first chart', 0, 2, {}, 3),
        { id: 'x7', type: 'divider', span: 12, config: { style: 'solid', thickness: 1, color: null } },
        accordion('x8', 'Frequently asked questions', [
          { q: 'Does my data ever leave my browser?', a: 'Your browser downloads map tiles and any configured GeoJSON file from their hosts. Area values are matched and colored locally.' },
          { q: 'Why does it ask for full document access?', a: 'Read-only access is limited to the one table the widget was added to. Full access is what lets blocks on a single page read different tables — as the Team page here does — and what lets the calendar write a rescheduled date back. You are asked once, and you can decline and still use everything read-only.' },
          { q: 'Where is my dashboard saved?', a: 'In the widget options of your own document, as plain configuration. There is nothing to back up separately, and copying the document copies the dashboard with it.' },
          { q: 'Does it work with self-hosted Grist?', a: 'Yes. The widget is a static page with no backend of its own, so it behaves the same against hosted Grist, a self-hosted instance, or grist-core running on your laptop.' },
          { q: 'What if I only want a couple of blocks?', a: 'Delete the rest. This demo is deliberately maximal so you can see what exists; a real page is usually four or five blocks. Nothing here is required.' },
        ]),
        { id: 'x9', type: 'qrcode', span: 4, config: { text: GUIDE, level: 'M', fg: '#0b1020', bg: '#ffffff', size: 180, caption: 'Scan to open the full guide on your phone' } },
        { id: 'x9b', type: 'barcode', span: 4, config: { symbology: 'code128', value: 'ANUPRESS-AC-3', moduleMm: 0.4, heightMm: 20, showText: true, fg: '#0b1020', bg: '#ffffff', caption: 'Barcodes print at a real size, in millimetres' } },
        text('x10', 'Read the full guide',
          'The guide covers installation, every block type, theming, publishing and self-hosting, plus release notes for each version. It is the same link as the QR code beside it — handy if you are reading this on a laptop and would rather have the docs in your hand.'),
        spacer('x11', 10),
        button('x12', 'Open the guide', 'primary', 'center', urlTarget(GUIDE), 12),
      ],
    },
  ],
};

// The demo is the 'demo-dashboard' template as installed and untouched, and says so. Unstamped, the
// template picker could only infer the template from the block ids, and an inference cannot say
// whether the design was changed since, so every fresh demo was badged "Active · edited" and its
// row offered a reset of a design nobody had touched. (The signature ignores these two fields.)
// In the interface language (i18n.js): its titles, labels and prose, never its table or column names.
export const DEFAULT_SITE = localizeTemplate(BASE_SITE);
DEFAULT_SITE.templateId = 'demo-dashboard';
DEFAULT_SITE.templateSig = designSignature(DEFAULT_SITE);
