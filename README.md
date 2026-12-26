# Advanced Charts — a custom widget for Grist (by ANUPRESS)

[![License: MIT](https://img.shields.io/badge/License-MIT-2563EB.svg)](LICENSE)
[![Version](https://img.shields.io/badge/version-3.28.0-0F1B2D.svg)](CHANGELOG.md)
[![Live demo](https://img.shields.io/badge/live_demo-try_it-16a34a.svg)](https://anupress.github.io/grist-advanced-charts/?demo=1)

Turn any Grist table into a website-style dashboard: pages of KPI cards, charts, searchable data
tables, invoices, calendars and maps, edited in place like a page builder. 28 block types, slicers that filter the whole page, 10
one-click industry templates, several dashboards per document, printable report layouts — and no server anywhere. Everything runs
in the viewer's browser, and your data never leaves your Grist document.

Paste this into Grist (**Add widget → Custom → Enter Custom URL**):

```
https://anupress.github.io/grist-advanced-charts/
```

[![The Advanced Charts demo dashboard](https://anupress.com/wp-content/uploads/2026/08/grist-dashboard-widget-demo.webp)](https://anupress.github.io/grist-advanced-charts/?demo=1)

## Try it without Grist

The full editor runs in a plain browser tab against bundled sample data — nothing is saved anywhere:

- **[Live demo](https://anupress.github.io/grist-advanced-charts/?demo=1)** — the six-page guided tour
- **[Auto-cycling demo](https://anupress.github.io/grist-advanced-charts/?demo=1&tour=7)** — the same, switching pages by itself
- **Any template, directly:** add `&template=<id>` to the demo URL, e.g.
  [`finance-accounting`](https://anupress.github.io/grist-advanced-charts/?demo=1&template=finance-accounting),
  [`research-labs`](https://anupress.github.io/grist-advanced-charts/?demo=1&template=research-labs),
  [`developers`](https://anupress.github.io/grist-advanced-charts/?demo=1&template=developers)

## What's inside

**28 block types**, grouped the way the Add Element panel groups them:

| Group | Blocks |
|---|---|
| Data & Metrics | Stat card (KPI + trend + sparkline, higher or lower is better) · Chart (11 types via Apache ECharts, dates by day, week, month, quarter or year, or several columns side by side along the axis, running totals, stacks to 100%, values short or in full, your own number format, save as a sharp image) · Breakdown · Map (Leaflet, clustering, optionally a column's value on each point) · Progress bar · Data table (search/sort/paging, columns as wide as you say, long texts on more lines, groups to fold, totals, colors by value, highlight ranges, print, export to CSV) · Invoice (a row rendered as a printable document) · Label or form (texts, pictures, codes, tick boxes and small tables placed to the millimetre, filled from a row and the rows it links to, one page per row or a sheet of labels, copies numbered) · Calendar (drag to reschedule, writes back to Grist) · Slicer (chips, a menu, or two ends of a date or number range, narrowing every block on the page; can open already picked, follow the row selected in Grist, or offer only the choices that fit the others) |
| Content | Text (with buttons for headings, lists, links and column values) · Image (upload or Grist attachment, in four sizes, cropped, whole or in its original shape) · Counter · Testimonials · Accordion · Timeline · Pricing table |
| Basic | Button · Icon (509-icon library) · Spacer · Divider · Countdown timer · QR code or DataMatrix (one link, or one code per row of a column, each in its own colours if you like; PNG or ZIP download; generated locally) · Barcode (Code 128, EAN-13, EAN-8, UPC-A) · Grid (a section of up to 4 × 4 cells, each holding a block; a block can take several columns) · Page break (a new sheet when printing) |
| Advanced | HTML/CSS/JS embed (sandboxed; reaches your data only if you switch on its Grist access) · Widget (another Grist custom widget, nested inside the page) |

**10 starter templates** install a complete multi-page dashboard plus sample tables, each table
either created with sample data or mapped onto one of your own (read-only, with column matching):
Research Labs, Nonprofits, Legal, Higher Education, Marketing, Finance & Accounting, Developers,
Small Business, Sports Facility, and the demo dashboard itself. Switching templates offers to clean
up the tables the widget created earlier — never yours.

**And around the blocks:** a guided chart wizard for people who don't know statistics, a split
that draws one copy of a chart, stat card or progress bar per value of a column (a budget bar per
project ledger, each narrowed by the page's slicers; a progress bar's target can come from the
ledger's own row; pick which copies show, in which order and under which name), a filter of its own
for each data block (promo days only, every region but one, this month or the last 30 days, several
conditions at once), a Move button that
takes a block to another page, into a section or out of one, printable
layouts (collect blocks from any page, arrange on A4/US Letter, print or save as PDF), an in-page
data editor (fix a value or add a row without leaving the dashboard, one undoable step), 16 colour
palettes and 7 font pairings, dark mode, full keyboard operation, and dates that respect each
column's own timezone.

## Use it in Grist

1. In your document, add a widget and choose **Custom**.
2. Paste the widget URL (above) into **Enter Custom URL**.
3. Explore the demo that loads — nothing has touched your document yet.
4. Click **Edit** → read and **Accept** the consent screen → grant **full access** when Grist asks.
   Full access is what lets blocks read any table and lets your design be saved.
5. Install a template from **Settings → Templates**, or add blocks yourself, then **Save & Publish**.

Someone who can only view your document sees the pages without the **Edit** button.

Your design is stored inside your own document: in the widget's options, mirrored in a small
`ANUPRESS_Config` table (the newer of the two wins, so older documents keep working). To reset,
use **Settings → Templates → Start from scratch**.

**Self-hosted Grist** can offer Advanced Charts and [Invoice Studio](https://github.com/anupress/grist-invoice-studio)
in its Custom widget picker, with nothing to paste: start Grist with `GRIST_WIDGET_LIST_URL` set
to `https://anupress.github.io/grist-advanced-charts/manifest.json`. The variable takes one URL
and replaces Grist's own list, so an installation that wants both copies the two entries into a
list of its own.

## Privacy, stated plainly

ANUPRESS has no server. The widget is a static page; every chart, table, invoice and QR code is
computed in the viewer’s browser. A Map block can request background tiles from a tile provider
and boundaries from a configured GeoJSON host. Each host sees the viewer’s IP address, and tile
requests also identify the viewed area. The widget joins table values to boundaries locally.
The HTML/CSS/JS block runs in a sandboxed frame that cannot reach your document unless you
switch on its Grist access. Nested widgets (a Widget block, or that block with Grist access) are
read-only: they read the table chosen for them, and writing to the document or reading other
tables is blocked. They still receive that table’s data, so only add ones you trust. Each time
you click **Edit**, a consent screen states all of this before anything happens.

## Documentation

- **[The complete guide](https://anupress.com/advanced-charts-grist-widget-guide/)** — setup, every feature, theming, printing, publishing, FAQ
- **[The template library, toured](https://anupress.com/grist-dashboard-templates/)** — what each of the 10 templates includes and who it's for
- **[The blocks tutorial](https://anupress.com/grist-tutorial-dashboard-blocks/)** — all 26 blocks, setting by setting, for beginners
- **[Changelog](CHANGELOG.md)**

## Host it yourself

Any static host works — the widget is plain files with no backend. Fork this repo and enable
GitHub Pages (the bundled [workflow](.github/workflows/deploy.yml) builds `dist/` and deploys it),
or serve the built output from your own web server, then paste **your** URL into Grist instead.
Self-hosted Grist works the same as hosted Grist.

## Local development

No build step and no dependencies — `index.html` loads `src/` directly as native ES modules, and
all third-party libraries are vendored in [`vendor/`](vendor/). You only need a static file server:

```powershell
# Windows — dependency-free server bundled with the repo (honors the PORT env var):
powershell -ExecutionPolicy Bypass -File scripts/serve.ps1
# then open http://127.0.0.1:4178/?demo=1
```

Or any static server: `npx serve`, `python -m http.server`, VS Code Live Server, …

Useful while developing:

- `?demo=1` — force demo mode (skip the Grist handshake) so the editor runs in a plain tab
- `?demo=1&template=<id>` — boot straight into a template with its sample data
- `?tour=<seconds>` — auto-cycle the pages
- Maps offline show a grid instead of tiles; everything else works without internet

The production build (`node build.mjs`: esbuild bundle + minify + obfuscation into `dist/`) runs in
CI on every push — you never need it locally.

Repo map: `src/` widget code (entry: `boot.js`, which loads the reader's language, then `main.js`) · `src/data/templates/` the 10 templates and their
sample data · `src/render/` block renderers · `src/builder/` the editor · `vendor/` vendored libs ·
`scripts/serve.ps1` dev server · `examples/` a CSV to import for testing with real tables.

## Translations

The interface, the templates and the demo site are available in English, French and German. The
language is chosen from the first of these that has a translation:

1. `?language=` — the reader's Grist interface language, passed by Grist to every custom widget
2. `?culture=` — the document's locale (Document settings → Locale), reduced to its language
3. the browser's preferred languages
4. otherwise English

Add `?demo=1&language=fr` to the URL to check a translation locally. Numbers, dates and currencies
are separate: they always follow the document's locale, whatever the interface language.

The English text in the code is the key (`tr('Add chart')`, `trn('{count} row', '{count} rows', n)`
for plurals, chosen with `Intl.PluralRules`), so English needs no dictionary. Translations live in
[`src/i18n/`](src/i18n/): `<lang>.json` for the interface, `<lang>.templates.json` for the visible
text of the templates and demo site (table and column names are never translated). A missing entry
falls back to English. `npm run i18n` reports what each language is missing, unused or has with the
wrong `{placeholders}`; `npm run i18n -- --write` adds every missing message with an empty value.

Only the reader's language is downloaded, after the widget starts and before anything is drawn: an
English reader fetches nothing, and the dictionaries are never part of `app.js` (the build copies
them to `dist/assets/i18n/`).

**Adding a language is a welcome pull request.** Create empty `<lang>.json` and
`<lang>.templates.json` files (`{}`), add the code to `LANGUAGES` in [`src/i18n.js`](src/i18n.js),
run `npm run i18n -- --write` to list every message,
fill in the values, check the result with `?demo=1&language=<lang>`, then open a PR. Corrections
to an existing translation are just as welcome.

## Feedback & feature requests

Open a [GitHub issue](https://github.com/anupress/grist-advanced-charts/issues), or use the
[feature request form](https://anupress.com/advanced-charts-grist-widget-guide/#feedback) on the
guide — the wizard, the templates and the print layouts all started as user requests.

## License

[MIT](LICENSE) © 2026 ANUPRESS · Bundled libraries keep their own licenses — see
[THIRD-PARTY-NOTICES](THIRD-PARTY-NOTICES.md).
