
// Pure data describing every block type offered in the "Add Element" chooser, grouped into
// categories a non-technical user can scan quickly. chooser.js reads this list generically —
// new block types (later phases) are added here only, nothing in chooser.js needs to change.

import { normalizeGrid } from '../data/grid.js';
import { tr } from '../i18n.js';

export const CATEGORIES = [
  { id: 'data', label: tr('Data & Metrics') },
  { id: 'content', label: tr('Content') },
  { id: 'basic', label: tr('Basic Elements') },
  { id: 'advanced', label: tr('Advanced') },
];

export const BLOCK_CATALOG = [
  {
    type: 'stat', star: true, category: 'data', icon: 'trending', title: tr('Stat card'),
    desc: tr('A single KPI number with trend'),
    info: tr('Shows one big number calculated from your data — like total revenue or signups — with an optional comparison to a previous period (e.g. "↑ 12% vs last month").'),
  },
  {
    type: 'chart', star: true, category: 'data', icon: 'barchart', title: tr('Chart'),
    desc: tr('Bar, line, pie, scatter and more'),
    info: tr('Visualizes your data as a bar, line, pie, doughnut, scatter, radar, funnel, treemap or gauge. Pick your columns and ANUPRESS recommends the best chart type.'),
  },
  {
    type: 'breakdown', star: true, category: 'data', icon: 'database', title: tr('Breakdown'),
    desc: tr('Group-wise counts with % and colored dots'),
    info: tr('Lists each group in a column (e.g. every Region or Category) with its count, share of the total, and a colored dot — like a simple leaderboard.'),
  },
  {
    type: 'map', star: true, category: 'data', icon: 'globe', title: tr('Map'),
    desc: tr('Plot lat/long points on a map'),
    info: tr('Plots each row as a point on a map using latitude/longitude columns from your table — handy for store locations, event sites or any geographic data.'),
  },
  {
    type: 'progress', category: 'data', icon: 'progress', title: tr('Progress bar'),
    desc: tr('A fill bar toward a goal'),
    info: tr('Shows a value moving toward a target as a filled bar — e.g. "$45,000 of $50,000 raised". The value can be typed in or calculated from your data.'),
  },
  {
    type: 'livetable', star: true, category: 'data', icon: 'layout', title: tr('Data table'),
    desc: tr('A searchable, sortable table, with groups and totals'),
    info: tr('Shows the rows of a table, with search, click-to-sort columns and paging. Rows can be grouped under headings that fold, with totals for each group and at the end.'),
  },
  {
    type: 'invoice', star: true, category: 'data', icon: 'download', title: tr('Invoice'),
    desc: tr('Turn a row into a document you can send'),
    info: tr('Pick an invoice from your table and this renders it as a finished document — your details, the client\'s, the lines and the totals — ready to print or save as PDF. Works with a single Amount column, or itemises properly if you keep line items in their own table.'),
  },
  {
    type: 'calendar', star: true, category: 'data', icon: 'calendar', title: tr('Calendar'),
    desc: tr('A month view of rows by date, drag to reschedule'),
    info: tr('Plots a table\'s rows on a month calendar by a date column. On a live page, dragging an event to a new day writes the new date back to your Grist table — and picks up edits made directly in Grist on its own, without needing a page refresh.'),
  },
  {
    type: 'text', star: true, category: 'content', icon: 'type', title: tr('Text'),
    desc: tr('A heading and rich text'),
    info: tr('A heading plus a block of formatted text — for introductions, explanations or any freeform writing.'),
  },
  {
    type: 'image', star: true, category: 'content', icon: 'image', title: tr('Image'),
    desc: tr('A photo, from an upload or your data'),
    info: tr('Add an image by uploading it yourself, or — if a table has a Grist Attachments column — pull a specific photo straight from your data (e.g. each row\'s headshot or product photo).'),
  },
  {
    type: 'counter', category: 'content', icon: 'counter', title: tr('Counter'),
    desc: tr('A number that counts up on scroll'),
    info: tr('A start and end number you set yourself (not calculated from data) that animates upward once it scrolls into view — a classic "1,250+ happy customers" effect.'),
  },
  {
    type: 'testimonials', category: 'content', icon: 'users', title: tr('Testimonials'),
    desc: tr('A grid of quotes and star ratings'),
    info: tr('A wall of quotes with names, star ratings and photos — type them in yourself, or pull them straight from a table of reviews/feedback.'),
  },
  {
    type: 'accordion', category: 'content', icon: 'accordion', title: tr('Accordion'),
    desc: tr('Expandable question & answer list'),
    info: tr('A list of questions that expand to reveal an answer when clicked — perfect for an FAQ section.'),
  },
  {
    type: 'button', category: 'basic', icon: 'buttonEl', title: tr('Button'),
    desc: tr('A clickable call-to-action'),
    info: tr('A button that links to another page on your site or an external URL — e.g. "Learn more" or "Visit our shop".'),
  },
  {
    type: 'icon', category: 'basic', icon: 'sparkles', title: tr('Icon'),
    desc: tr('A single decorative or linked icon'),
    info: tr('A standalone icon in a colored badge — purely decorative, or optionally clickable like a button.'),
  },
  {
    type: 'spacer', category: 'basic', icon: 'spacer', title: tr('Spacer'),
    desc: tr('Blank vertical space'),
    info: tr('Adds empty vertical space between other elements — invisible on the page, just adjusts the gap.'),
  },
  {
    type: 'divider', category: 'basic', icon: 'divider', title: tr('Divider'),
    desc: tr('A thin line to separate sections'),
    info: tr('A simple horizontal rule to visually separate content — choose solid, dashed or dotted, and pick a color and thickness.'),
  },
  {
    type: 'pagebreak', category: 'basic', icon: 'pagebreak', title: tr('Page break'),
    desc: tr('Start a new page when printing'),
    info: tr('A new sheet of paper starts here when the page, or a printout that includes it, is printed. On screen it is a thin dashed line.'),
  },
  {
    type: 'countdown', category: 'basic', icon: 'countdown', title: tr('Countdown timer'),
    desc: tr('A live countdown to a date & time'),
    info: tr('Counts down to a date and time you set — days, hours, minutes and seconds tick live in the visitor\'s browser. Good for deadlines, launches or offer end-dates.'),
  },
  {
    type: 'qrcode', category: 'basic', icon: 'qrcode', title: tr('QR code'),
    desc: tr('A QR or DataMatrix code for a link, or one per row of a column'),
    info: tr('Generates a QR code or a DataMatrix code for a link or any text, or one for every row of a table column, entirely in the visitor\'s browser — nothing is sent anywhere to create it, matching this widget\'s zero-third-party-calls design.'),
  },
  {
    type: 'barcode', category: 'basic', icon: 'barcode', title: tr('Barcode'),
    desc: tr('Code 128, EAN-13, EAN-8 or UPC-A'),
    info: tr('Generates a scannable barcode at a real physical size, in the browser. Code 128 takes any text and suits asset tags and internal references; EAN and UPC take the digits printed on retail packaging. Sized in millimetres rather than pixels, because a linear barcode that gets scaled no longer scans.'),
  },
  {
    type: 'free', star: true, category: 'data', icon: 'tag2', title: tr('Label or form'),
    desc: tr('Text, pictures and codes placed to the millimetre, one page per row'),
    info: tr('For labels, tags, badges, certificates and forms. Choose the size of the paper, then drag texts, pictures, QR codes, barcodes, lines, boxes, tick boxes and small tables exactly where they belong, in millimetres. Each row of your table becomes one page, or one label on a sheet of labels.'),
  },
  {
    type: 'grid', category: 'basic', icon: 'grid', title: tr('Grid'),
    desc: tr('A panel with its own rows and columns'),
    info: tr('A block that holds other blocks. Choose how many columns and rows, then put a block in each cell: four small stat cards in one panel, a chart beside its notes, a 3×3 of icons. Cells can stay empty, and a title turns the grid into a card. A grid cannot hold another grid.'),
  },
  {
    type: 'slicer', star: true, category: 'data', icon: 'filter', title: tr('Slicer'),
    desc: tr('Let readers filter the page by a column'),
    info: tr('A row of chips or a menu built from one column. Pick a value and every other block on the page narrows to match — the KPI cards, the charts, the table, the map. It reaches any block on a table that shares the column, and follows reference columns the way Grist\'s own “select by” does, so picking a client narrows every table that points at Clients. Or name exactly which blocks it should affect.'),
  },
  {
    type: 'timeline', category: 'content', icon: 'timeline', title: tr('Timeline'),
    desc: tr('A vertical list of dated milestones'),
    info: tr('A vertical list of milestones, each with a date, title and short description — good for a history, roadmap or process overview.'),
  },
  {
    type: 'pricing', category: 'content', icon: 'pricing', title: tr('Pricing table'),
    desc: tr('Side-by-side plans with features & a CTA'),
    info: tr('Side-by-side plan cards, each with a price, a list of features and its own call-to-action button — optionally highlight one as the recommended plan.'),
  },
  {
    type: 'embed', category: 'advanced', icon: 'code', title: tr('HTML/CSS/JS'),
    desc: tr('Your own code, sandboxed or with Grist access'),
    info: tr('For advanced users: write your own HTML, CSS and JavaScript. Sandboxed by default, with no access to your document. Switch on Grist access and the code can use the Grist plugin API like a custom widget, read-only: read the table you pick for it, map the columns it asks for, keep its own settings. Writes and other tables are blocked.'),
  },
  {
    type: 'widget', category: 'advanced', icon: 'widget', title: tr('Widget'),
    desc: tr('Another custom widget, by URL, inside this page'),
    info: tr('Put any Grist custom widget on this page by pasting its URL, the same one you would give Grist. It reads the table you choose for it, or the one this dashboard is linked to, and you map the columns it asks for right in the editor. It can only read that table: writing to the document and reading other tables are blocked.'),
  },
];

export function blockCatalogEntry(type) { return BLOCK_CATALOG.find((b) => b.type === type) || null; }

const ENTITIES = { '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };

/**
 * What to call a block in a list: `kind` is its type, `name` what it says of itself. A text without a
 * heading goes by its first words, a picture or code by its caption, a section by its size. `name` is
 * empty for a block that says nothing, such as a spacer.
 */
export function blockLabel(block) {
  const c = block?.config || {};
  const own = c.title || c.label || c.heading || c.caption
    || (block?.type === 'text' ? String(c.html || '').replace(/<[^>]*>/g, ' ').replace(/&(nbsp|amp|lt|gt|quot|#39);/g, (e) => ENTITIES[e]) : '')
    || (block?.type === 'image' ? c.alt : '') || (block?.type === 'barcode' ? c.value : '');
  const name = String(own || '').replace(/\s+/g, ' ').trim();
  const kind = block?.type === 'grid' ? tr('{cols} × {rows} section', normalizeGrid(c)) : blockCatalogEntry(block?.type)?.title || String(block?.type || '');
  return { kind, name: name.length > 80 ? name.slice(0, 79).trimEnd() + '…' : name };
}
