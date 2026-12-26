# Changelog

All notable changes to Advanced Charts (Grist widget by ANUPRESS).
This project uses [Semantic Versioning](https://semver.org/) — `MAJOR.MINOR.PATCH`.

## 3.28.0 — Table columns as wide as you say, long texts in full, and euros where Grist shows euros

Both wishes and the wrong currency came in one message through anupress.com.

- **Data table: long texts in full.** Under **Long text** choose **In full, on more lines**. A text takes as many
  lines as it needs, as it does on paper. Short columns stay narrow and leave their room to the long ones.
- **Data table: the width of each column.** Tick **Set the width of the columns** and type a number of characters.
  A longer text is cut off there or goes on below, whichever you chose. Numbers and dates are never cut off.
- **Fixed: amounts in dollars, although Grist shows another currency.** With **Local currency** in the document
  settings, the tables of an Italian or German document show euros, but Grist tells a widget "USD". The widget reads
  the document settings itself now. Columns with a currency of their own were right before.
- **Ready-made designs and new invoices** start with the currency of your document instead of "$".
- **What changes on your pages.** Amounts that were in dollars by mistake show the currency of your document.
  Tables stay as they are until you choose one of the new settings.

## 3.27.0 — Charts from several columns, grouped tables, a text editor with buttons

Four wishes from the Grist community forum.

- **Charts from several columns.** A table with a column for each year, month or question can now be drawn with
  those columns along the axis, as lines, bars, areas or a radar. Pick the columns under **Values**, then choose
  **The value columns** under **Along the axis**. Each row, or each group of rows, is a line or a shape of its own.
- **Running totals, and stacks stretched to 100%.** Two switches in the chart settings, for the turnover so far
  this year and for comparing shares.
- **Data table: groups to fold.** Under **Groups and totals** choose a column. Each of its values becomes a
  heading with its rows below, and a date can be grouped by week, month, quarter or year. Readers fold a group
  with a click, or all of them at once. The page can open with the groups folded, or show the groups only.
- **Data table: totals.** A sum, an average, a count and more for any column, in every group and at the end.
  They follow the search and the slicers. A group that goes on over a page of the table has its heading again.
  On paper every group is open.
- **Data table: colors by value.** Late payments red, low stock yellow. The color goes with the value, however
  the rows are sorted. Choices can show the colors they have in Grist.
- **Text block: buttons instead of HTML.** Bold, headings, lists, alignment, links and column values, written
  the way they will look. Text from Word or Google Docs keeps its headings, lists and bold words when you paste
  it. The HTML is one click away, and a text you do not touch stays exactly as it was.
- **DataMatrix codes**, the small square code on parts and medicine packs. Choose it in the QR code block, or
  for a code on a label. Scanners read it, a phone often needs a scanner app for it.
- **Fixed: a table sorted from large to small began with the rows where that column is empty.** They come last
  now, in both directions.
- **Fixed: a reader's search, sorting and page were lost** whenever somebody changed the data in Grist.
- **Fixed: highlighted cells of a printed table** could lose their color, or print with dark ink on a dark color.
- **Fixed: names around a radar chart were cut off in a narrow card.** The chart makes room for them, and long
  names go on two or three lines.
- **Fixed: in a narrow widget "Save & Publish" was outside the window** while editing. The bar uses icons there
  and takes a second line if it needs one.
- **Fixed: names under small codes broke in the middle of a word**, although there was room beside them.
- **Fixed: links that opened inside the widget.** With **Open in a new tab** switched off, a button, icon, picture or
  price plan loaded its page in the frame of the widget, where most sites refuse to show. It opens in the same
  browser tab now. Web links in the footer, and those typed in HTML without a target, open a new tab.
- **What changes on your pages.** A chart with several values names them by the label of their column in Grist,
  not by its ID. A radar in a narrow card may be a little smaller. Everything else looks the same until you use
  one of the new settings. A link that is not to open a new tab now leaves Grist for its page, and the browser's
  back button brings you back.

## 3.26.0 — By month, moving periods, and labels that know the customer

Found by using the widget the way a small shop would: two years of its sales on a dashboard, and fourteen
labels, letters and lists to print.

- **Charts and breakdowns by week, month, quarter or year.** Choose a date column, then **Group … by**. Two
  years of sales were 651 thin bars, one per day; now they are 24 months. A month without a sale keeps its
  place, and a breakdown with more months than it may show keeps the latest ones.
- **Rows to use can move with the calendar.** Under **Rows to use**, a date column offers **Today, this
  month…**: this week, last quarter, the last 30 days, before today and more. The panel says which days that
  means today. A stat card with such a period compares it with the one before, on the 25th of December with
  the 1st to the 25th of November.
- **More than one condition** in **Rows to use**, for example due before today, and not paid. A condition can
  also ask for rows where a column is empty, or filled in.
- **Lower is better**, a switch on the stat card. For open invoices or returns a fall is then green and a rise
  red.
- **Labels: the columns of a linked row.** On the label of an order, `%Customer.Street` prints the street of its
  customer. It works in texts, codes, pictures and conditions, and in the designer a reference column opens to
  show its columns. Text blocks that follow a row know it too.
- **Labels: Parcel 1 of 3.** When a column says how many copies a row gets, `%copy` and `%copies` count them.
- **Labels: bold words from the table.** With **Bold where the table says \*\*word\*\*** switched on, a text prints
  the marked words of a column in bold, the allergens in a list of ingredients for example. You can also set
  the smallest size a text may shrink to.
- **Fixed: the trend line on a stat card.** A narrow card cut off the newest days, a wide one ended before its
  edge. Now the line runs from edge to edge.
- **Fixed: logos sent as SVG or WebP got a black background** when they had to be made smaller. An SVG stays an
  SVG now, sharp at any size, and shows on labels too. A file that is no picture says so.
- **Fixed: numbers in QR codes and barcodes.** Order 1042 from a number column was written into the code as
  1,042, and an EAN from a number column did not work at all.
- **Fixed: Repeat in a printout did nothing for a table no block reads**, for example on a page that has only a
  QR code with `%Tag`. Now the table is loaded when you choose it.
- **Fixed: the chart wizard and the Slicer editor stayed empty in a narrow widget**, half a Grist page for example,
  for a table no block reads yet. The wizard showed no preview, the editor no choices to start with.
- **Fixed: a linked row without a name showed its number.** A customer nobody had named yet was called 12, on
  labels as well. Its cell is empty now, and a chart calls the group (blank).
- **Fixed: Distinct count and Count values counted empty cells.** In a column of tags, Distinct count now counts
  each tag.
- **Fixed: "+0%" was green.** No change is grey.
- **Fixed: a fall was not red in most themes.** It took one of the theme's chart colours, which is green in
  Forest, Midnight and Nordic, like a rise. A fall is red in every theme now (vermilion in Accessible), and so is an
  error message.
- **Fixed: the groups of a scatter chart** are named after the linked row, not after its number.
- **What changes on your pages.** A card that counts different values may show a smaller number, because empty
  cells are left out. Rows without a name read (blank) in a chart, a breakdown and a slicer. Trend lines reach
  both edges of their card, a change of 0% is grey, and a fall is red in every theme. Everything else looks the
  same until you use one of the new settings.

## 3.25.0 — Labels and forms, to the millimetre

Asked for on the Grist community forum, by someone who prints product manuals and labels.

- **New block: Label or form**, under **Data & Metrics**. A page of any size, from a small label to A3, on which
  you put everything exactly where you want it, in millimetres. It is filled from the rows of a Grist table,
  one page per row.
- **A designer to lay it out.** Texts, pictures, QR codes, barcodes, tick boxes, small tables, lines, boxes and
  ellipses. Drag them, type their place and size, turn them, line them up, put them in front or behind, undo.
  They settle on each other's edges and on the middle of the page. The arrow keys move by 0.5 mm.
- **Filled from your columns.** Type `%Column` in a text, a link or a code. A text that is too long gets smaller
  type until it fits its box, unless you switch that off. A line whose columns are empty can be left out, and
  an element can show only when a column has a value you choose.
- **Rows of another table on the same page**, for example the lines of an order, when that table has a
  reference column to this one.
- **Printed at exactly that size.** One label per page, for a label printer, or several on a sheet: seven common
  label sheets are in the list, or type your own. Start at any label of a used sheet, move the print by a
  fraction of a millimetre if your printer is off, and let a column say how many copies a row gets. A label
  without a table fills the sheet, or prints as often as you say.
- **It says what would go wrong before it prints.** Texts that do not fit, codes too small to scan, an EAN
  number with a typing mistake, table rows without room: you see the rows, and decide.
- **A picture behind the page**, a scan of a printed form for example, to put the fields where its lines are.
  Switch off **Print it too** if the paper already has the form on it.
- It works in a printout too, also with **Repeat**.
- **The + that adds a block to a printout no longer covers buttons.** With the mouse over a table, an invoice or
  a calendar, it lay on the end of **Export CSV**, **Print this invoice** or **Today**. Now it sits on the top
  edge of these blocks. A Grid block has it there too, beside the + of the block in its corner.
- In the **Image** block, the list of rows is named by a text column. A number column called Labels or Name no
  longer comes first.
- **What changes.** Only the place of that +. Your pages look the same.

## 3.24.6 — Everything stays inside its block

Reported on the Grist community forum, by someone who prints product manuals.

- **A long word goes on in the next line.** In a heading, a title, a label or a text, a word longer than its
  block ran out of it. On paper that was worse: the browser printed the whole page smaller to fit the word
  in, at 75% in one test. Now the word breaks, and the page prints in full size. A word that has room is
  never broken.
- **A table wider than its block prints in smaller letters until it fits**, down to about 6 px. On the sheet
  of a printout the words of its cells wrap if even that is not enough. It used to run over the block beside
  it.
- **A padding of 0 works.** Under **Layout & style**, 0 was ignored and the block kept its usual space. Now it
  removes it, and an empty field keeps it. The same goes for a border of 0.
- **A border prints as you set it.** On paper every block had the same thin grey line, whatever width and colour
  was set for it. Blocks without a border setting of their own keep that line.
- **The sheet of a printout shows the address after a link**, as paper always did. It can take a line of its own,
  so the page lines were sometimes one line off.
- **A heading inside a long text does not end a page.** It goes to the next page together with its text, on
  the sheet and on paper.
- **Narrow blocks keep their content inside**: testimonials, prices, a countdown, the value of a progress bar,
  a long button, the weekdays of a calendar and the legend of a map. In print, the names in a breakdown and
  under a testimonial are written in full instead of ending in "…".
- **A map shows the right place again** if the window changed its size while another page of the dashboard was
  open.
- Two hints in **Layout & style** described settings the widget does not have. They say what is there now.
- **What changes.** A block whose border width was set to 0 loses its border, and a border you set also shows on
  paper. In a narrow block, the value of a progress bar goes below a long title. A printout whose tables or
  headings ran out may break its pages in other places. Everything that already fitted looks the same.

## 3.24.5 — Dates in the format of their Grist column

Reported on the Grist community forum.

- **A date in a text reads as it does in Grist.** `%Date` in a **Text** block, a title, the header or the
  footer was always written as 2014-03-13, whatever format its column has in Grist. Now it has that format,
  13.03.2014 for example. Numbers already had theirs.
- **So does a date in a data table**, on the page and in print. The search box finds both ways of writing
  it, and sorting works as before.
- **What changes.** Only date columns with a format other than YYYY-MM-DD. Month and weekday names are in
  English, as in Grist. A format with a part the widget does not know, a time or a week number, still shows
  2014-03-13. Charts, slicers, CSV files, QR codes and barcodes are as before.

## 3.24.4 — Paragraphs as wide as their Text block

Reported on the Grist community forum, by someone who types the text of printed manuals as HTML.

- **A paragraph in a `<p>` tag is as wide as the block.** In a **Text** block, a paragraph, a list and a
  quote written as HTML were held to a width of 72ch, about 580 px. Text with no tag around it was not. So
  a paragraph came out narrower than the line after it, on the screen and on paper, and a centred paragraph
  sat off-centre. The limit is gone.
- **What changes.** Only Text blocks wider than about 580 px that hold `<p>`, list or quote tags: that text
  now uses the width of the block, and the block can get shorter. A picture inside such a tag was held
  with it, so a large one is now drawn larger. For shorter lines, make the block narrower or put it in a
  column of a **Grid**. The texts of the demo and of the templates have no such tags, so they look the same.

## 3.24.3 — Page lines on scaled displays

- **The page lines are right at any display scaling.** With Windows at 125%, 150% or 175%, the lines between
  the rows of a table are thinner on the screen than on paper. So in **Arrange & print** a table that fills
  a page was up to 3 mm shorter than in print. If the footer or the next block only just fitted behind it,
  the sheet showed a page too few, and in print the footer stood alone on an extra page. Zooming the
  browser had a similar effect. Now the sheet is measured the way it prints, whatever the display.
- **What changes.** Only the page lines and the number of pages in **Arrange & print**. The print is the
  same as before, and at 100% the sheet is too.

## 3.24.2 — Long tables keep to their pages

Found while looking for the footer that went missing in print, reported on the Grist community forum.

- **A long table no longer covers what comes after it.** A table, a section or a text longer than a page
  gets longer on paper, but the place kept for it did not. So its last rows lay over the next block or
  the footer, or were hidden under them. Now everything behind it moves down.
- **No empty page and no lost block.** Behind a long table there could be an empty page, or the next
  block was not printed at all.
- **Column names on every page.** When you printed a whole page or used "Print table", a long table had
  its column names on its first page only. Now they are at the top of each one, as in **Arrange & print**.
  One row less fits on such a page.
- **The page lines match the paper.** **Arrange & print** counts the column names that come again, and it
  looks inside long tables and sections. Before, it often said another number of pages.
- **In Arrange & print a chart is never longer than a page.** Beside a long table it was stretched to the
  same length and ran over the block behind it. The same goes for a map.
- **The buttons of a slicer print.** On a printout they were missing. The one you picked keeps its colour.
  "Clear" is left out, and so is the label with the type of a chart.
- **Firefox** cut rows in half at the end of a page, and left the site header or the title of a section
  alone on a page when a long table came next. Both are fixed.
- **US Letter and US Legal have their exact size.** They were rounded to whole millimetres.
- **What changes on existing dashboards.** A printout with something longer than a page may take more or
  fewer pages than before. Shorter ones print as they did, apart from the buttons of a slicer.

## 3.24.1 — Tables print as you see them, and printouts follow the page

Reported on the Grist community forum, by someone printing manuals.

- **No extra line above a table.** A printout, or a page printed as a whole, put "1 row · 23 Dec 2026"
  above every table, and the table's name in Grist where it had no title. The preview showed neither.
  Now a table prints its title, if it has one, and its rows.
- **"Print table" keeps its heading.** That sheet has only the table on it, so it still names your
  site, the table, the number of rows and the date.
- **A moved block moves in the printout too.** If you moved a Page break or any other block after picking
  it, **Arrange & print** kept the old order until the widget was opened again. Now the printout follows
  the page. A block you delete leaves it, and an order you made by hand on the sheet stays for the rest.
- **A Page break goes where it is on the page**, even if you pick it last. It used to go to the end.
- **The sheet draws a table the way it prints.** It showed the table in a frame and cut long texts off,
  while on paper they broke into lines. So the table was taller on paper and pushed what came after it to
  the next page, often the footer. Now both are the same size.
- **Page breaks in Firefox.** A printout that would fit on one page ignored its page breaks there.
- **Nothing of the selection on paper.** A page printed while blocks were picked for a printout came out
  with the rings and check marks around them and the bar at the bottom.
- **A search is still mentioned.** If a word is in a table's search box while you print the page, the
  paper says "filtered on …" above that table, because rows are missing from it.
- **No empty page from a section.** "Print table" and the invoice's Print button gave an empty page when
  the table or invoice was inside a section, or hidden on tablets.
- **What changes on existing dashboards.** The number of rows and the date are gone from printouts and
  printed pages. "Print table" is the way to get them on paper. In **Arrange & print** a table has no
  frame, as on paper.

## 3.24.0 — Blocks that move, and paper that matches the preview

Asked for on the Grist community forum, for printed manuals.

- **Block width in a section.** A block in a section can take 1 to 4 of its columns. It uses up the
  empty cells beside it, so a text of two columns and a picture of one share the row of a 3 × 1
  section. The setting was greyed out there before, and replaces "Column span" under "Layout & style".
- **Move a block.** Each block has a Move button in the editor. Click a place on this page or another
  page, or a cell of a section. If the cell is filled, the two blocks change places.
- **Image size.** A picture can take 75, 50 or 25% of its block's width. The new fit "Original shape"
  shows it without the 16:10 frame.
- **Paper matches the preview.** Sections with 3 or 4 columns no longer print two blocks to a row, and
  copies of a split chart at width M no longer print one to a row. An invoice keeps its header and
  addresses side by side, so a short one fits on one page. A block with a side margin stays on
  the page.
- **Counters print their number.** A counter nobody had scrolled to printed its start value, often 0.
- **No empty pages.** If the browser was too busy to draw while the printout opened, the blocks could be
  missing on paper, with only the header there.
- **Pictures from Grist print.** A picture from an attachment column stayed empty in a printout. In a
  Repeat printout, each record now shows its own picture.
- **Margins in German and French.** With the widget in German or French, a block's margin and padding
  did nothing.
- **The right buttons.** In the editor, the buttons on the block in a section's top right cell belonged
  to the section. Delete there removed the whole section.
- **The right cell.** In a section with a wide block, a new block could land in another cell than the
  one you clicked.
- **Copies of their own.** On a page made with "Save as a page", editing a block inside a section
  changed the same block on the original page. Copies that were saved before are separated as well.
- **No lost blocks.** If you deleted a block while the editor of a block beside it was open, Apply
  could overwrite a third one. Trying a smaller section size and going back dropped blocks.
- **What changes on existing dashboards.** Sections with 3 or 4 columns print with those columns on
  every paper size, so their blocks come out narrower than before. A section that needed an extra row
  because of a block over several columns closes up. In every other section the blocks stay where they
  were, but in a widget of 900 pixels or less such a block now takes a full row. In German and French,
  margins and padding that were set before now show. A block hidden on tablets prints when you add it
  to a printout.

## 3.23.0 — Only some rows, and groups that keep their colours

Asked for in GitHub issue 15.

- **Rows to use.** A chart, stat card, progress bar, breakdown, data table, map or calendar can use
  only some of its table's rows: the values you pick, all but those, or a range of dates or numbers.
  A stat card can now show promo days alone.
- **Pick the copies of a split.** Show only the values you pick, in the order you pick them. "Rename
  copies" gives each copy its own title, such as "Promo day" for Yes.
- **Order of a chart's second column.** Its groups can follow A to Z, the column's Choice list or
  your own order. The first group takes the first colour and sits at the bottom of a stack.
- **Groups keep their colours.** A slicer or a split could swap two groups of a second column, and
  their colours with them. Each group now keeps its place in the whole table.
- **Split charts keep their names.** A chart split by one of its own columns titles the copies with
  the names from "Rename groups".
- **Yes and No.** For a toggle column, the lists for your own order and for renaming now understand
  Yes and No as well as true and false.
- **Rounded at the ends only.** In a stack, only the outer end of the bar is rounded. "Square corners
  on the bars" turns the rounding off.
- **Calendar.** The refresh every 15 seconds no longer brings back the events a slicer had hidden.
- **What changes on existing dashboards.** Stacked bars lose the rounding inside the stack. A chart
  with a second column may show its groups in another order, or in other colours, while a slicer or a
  split narrows it.

## 3.22.0 — Manuals and other printed documents

Asked for on the Grist community forum, for product manuals.

- **The record's values in your text.** Write `%ColumnID` (the column's ID, not its label) in a text,
  a block title, the header, slogan, footer or banner. A slicer that narrows its table to one row, or
  picks one row through a reference column, names the record. In a Repeat printout each copy uses its
  own row; a Repeat printout still has no header or footer.
- **Only its own rows.** In a Repeat printout, each copy's tables show only the rows linked to its
  record. Untick "Linked rows only" in the print layout to turn this off.
- **Page breaks.** A new "Page break" block starts a new sheet. In the print layout, a block can also
  "Start on a new page".
- **Cascading slicers.** "Only offer choices that fit the other slicers" narrows a slicer's choices by
  what the others have picked.
- **Follow the selected row.** A slicer can "Follow the row selected in Grist" (link the widget with
  "Select by"). If a filter would hide that row, the filter is lifted.
- **Cleaner paper.** The printout no longer shows the "Print table" and "Export CSV" buttons, page
  arrows or sort arrows, and accordion answers print open.
- **What changes on existing dashboards.** A Repeat printout whose tables link to the repeated table
  now shows each record's rows only. On a page where a slicer names one record, a `%` word that is a
  column ID is now replaced with that record's value.

## 3.21.0 — QR code colours from the table

The colour columns are Romain Thoyer's work.

- **A colour per row.** A QR code block that reads a column can take each row's code colour and
  background from two more columns: "Code color column" and "Background column" in the block's
  editor. A cell holds a hex code such as `#000091`, with or without the `#`.
- **Downloads and labels too.** The PNG and ZIP downloads and printed labels use the same colours.
- **When a cell's colour is not used.** An empty cell, or anything that is not a hex code, leaves
  the block's colour. A row whose two colours are too close to tell apart, such as black on navy,
  keeps both of the block's colours. A reference column gives the colour its cell shows.
- **Existing blocks do not change.**

## 3.20.0 — QR codes from a column, and downloads

The QR code additions are Romain Thoyer's work.

- **One code per row.** A QR code block can now read a table column: one code per row, with a name
  under each, narrowed by the page's slicers. A Grist link cell gives its address. Choose "A data
  column" under "Codes from" in the block's editor.
- **Downloads.** Each code saves as a sharp PNG, and a set saves as one ZIP of PNGs.
- **Labels.** A printout repeating over the same table prints each row's own code. A row without a
  link stays blank.
- **Longer links.** A code holds up to 666 characters at the default error correction, up from 106
  (858 at Low). Very long links make dense codes, so give them more size.
- **Theme colours in the colour pickers.** Every colour picker suggests the current theme's colours.
  Colours already chosen stay as they are.
- **French and German error messages.** The QR code and barcode messages now follow your language.

## 3.19.1 — French and German, legend names and narrow pies

Romain Thoyer reported the row counts that stayed in English.

- **Less English in a French or German dashboard.** The row count under a table, the print layout's
  block and page counts, the map's zoom and layer buttons, theme and font names, icon headings,
  barcode hints, the block tags in the editor, and the "Other" and "Empty" rows of a breakdown now
  follow your language.
- **Rename groups renames the legend too.** On a chart with a second column, the same list now
  applies to the names in the legend. If such a chart already has a rename list, its legend changes
  with this release.
- **Names beside a pie are no longer cut.** In a narrow card a pie or doughnut shrinks to make room
  for them. Where the card is too narrow for that, the legend underneath names the slices.
- **The "across" list in the print layout** shows its whole label.
- **The demo page** no longer logs an error from its nested widget.

## 3.19.0 — a short note after each update

- **A note after an update.** Releases reach your dashboard on their own. The first time you open a
  dashboard after one, a small box names the new version and links to what changed, on anupress.com.
  It stays until you close it, then stays away until the next release. Only people who can edit see
  it, and a new dashboard starts without it.
- **"What changed" in Settings.** The version line under Edit, then Settings, links to the same place.
- **Everything else is as before.**

## 3.18.0 — CSV export, no editing for viewers, and safer links

The table export and the view-only change were asked for by a user. The two fixes come from Romain
Thoyer.

- **Tables export to CSV.** A new "Export CSV" button sits next to "Print table". The file holds
  every row left after search and filters, not only the page on screen. Where your document writes
  decimals with a comma, as in French or German, the file uses semicolons and decimal commas. Text
  that a spreadsheet would read as a formula is written so it stays text.
- **Viewers see no editing controls.** Someone who can only view the document gets no Edit button,
  cannot drag calendar events and cannot save a print layout.
- **Security fix.** A button, image, menu, footer or pricing link could carry a script address.
  Anyone who could edit the document could put one there, and it ran with the rights of whoever
  clicked it. Such addresses are now dropped. If you host the widget yourself, update to this
  version.
- **Links take web, mail and phone addresses, and relative ones.** App links such as `slack://` or
  `msteams://` stop working, as they already did in Text blocks.
- **Styles update together with the script.** The stylesheet addresses now carry the version, so a
  browser no longer pairs a new release with old styles.
- **Everything else is as before.**

## 3.17.0 — filter between two dates or numbers, and number formats

The new features come from Romain Thoyer, with tests.

- **Filter between two dates or two numbers.** A slicer on a date or number column has a new
  "Filter by" setting: start and end date, or minimum and maximum. Both ends are included, and an
  empty one sets no limit. A typed value applies on Enter or when you leave the fields. It works
  with the opening choice, the remembered choice and the choice shared between pages. Off by
  default.
- **Percent columns read as percentages.** Stat cards, chart axes, labels and tooltips, progress
  bars and area map legends now show 25.67% where they showed 0.26. This changes how existing
  pages look. Counts stay counts, and a gauge of a rate runs to 100%. A progress bar with a prefix
  or unit of your own is written as before.
- **A number format of your own.** Stat cards, charts (except scatter) and area maps have a
  "Number format" setting. Pick a ready-made one, or type a spreadsheet pattern such as
  `#,##0.00 "kg"`. Write decimals with a point, as in 0.00.
  The page shows your document's separators. A stat card with a pattern does
  not use its compact, currency and unit settings.
- **The demo shows more.** The Team page gains an area map of average salary by country. Opening
  that page downloads the country outlines from jsDelivr. The demo also writes values on its
  charts, shares one region filter between two pages, and shows the latest month on one card. On
  first connect, the area map is left out if your table has no Country column.
- **Security fix.** Text in a table cell or a column label could run as code when a reader pointed
  at a pie, doughnut, funnel or scatter chart. It is now shown as text. If you host the widget
  yourself, update to this version.
- **Everything else is as before.**

## 3.16.0 — full numbers on charts, sharp chart pictures, and your font pairing

Asked for by a user who pastes charts into Word.

- **Values can show in full.** Under Show values, tick "Show full numbers, not shortened". Column,
  bar, line and area charts then write each value as its column does in Grist, with its currency
  and decimals, like €90,314.25 instead of 90.31K. A column with no number format gets up to two
  decimals, and a count stays a plain count. Where full numbers would run into each other, they
  stand upright. Short values stay the default.
- **A chart downloads as a sharp picture.** A new button on each chart card saves it as a PNG with
  four times the screen's pixels, with the card's title on top. It shows when you point at the
  card, and always on a touch screen. It is hidden while editing and on paper.
- **Charts use your font pairing.** Chart text was drawn in the chart library's own font,
  Microsoft YaHei on Windows, whatever Theme & colors said. Now it uses the pairing's body font,
  which changes how every chart's text looks.
- **Yes and No are translated.** A yes/no column now reads Oui and Non in French, and Ja and Nein
  in German.
- **"Yes" typed into the data editor saves as yes.** With a capital letter, "Yes" or "True" used
  to be saved as no.
- **Everything else is as before.**

## 3.15.0 — values on funnels, and one filter choice on every page

Both come from Romain Thoyer, with tests.

- **Funnels can show their values.** Show values now works on funnel charts too. Each stage's
  name and figure then sit to its right, with a thin line to the stage. A funnel built from one
  column per stage also shows the rate from the stage before. The labels take the theme's text
  colour, so they read on a light card. Every stage is named there, so the legend goes. The
  option is off by default.
- **Funnel widths follow the figures.** The narrowest stage used to keep 14% of the width, so a
  stage worth 1% of the first was drawn at 15%. Now it keeps 4 pixels. This changes every funnel:
  the widths match the figures, and the last stage ends in a point instead of a flat edge.
- **One filter choice on every page.** Two new slicer options and one for charts and stat cards.
  All three are off by default.
  - **Same choice on every page with this slicer.** Slicers on the same table and column that
    have it share one choice. A week picked on one page is picked on the others.
  - **Always keep one value.** The slicer opens on the newest value and can't be emptied, so it
    has no Clear button and no All option. Numbers go by value. Other values go by what they
    show, with the digits compared as numbers, so 2026-S10 comes after 2026-S9 and dates go by
    date. The list shows the newest 200 values.
  - **Values up to the slicer's choice**, on charts and stat cards beside such a slicer. 8 shows
    the chosen week and the seven before it, so a chart of weekly running totals keeps its
    history while the cards show one week.
- **"Show how many rows each choice has" also hides the row count.** With it off, a slicer now
  hides its "4 of 48 rows" line too, not only the count beside each value.
- **Clear is translated** into French and German.
- **Everything else is as before.**

## 3.14.0 — French and German, area maps, values on charts, and read-only nested widgets

All five come from Romain Thoyer, with tests.

- **French and German.** The editor, the templates, the demo site and the published page now come in
  French and German. The widget takes the language Grist is set to, then the document's locale, then
  the browser's. Any other language stays English. A reader downloads only their own language, so
  English costs nothing extra. When the page names no longer fit beside the site name, the menu
  folds into the ☰ button. In French and German that happens at 800 to 900 px.
- **Maps can fill areas.** A Map block can now draw areas instead of points (Draw: Areas). It loads
  a GeoJSON file from an https:// address and colours each area by the rows whose key matches it.
  Keys match as text, ignoring case and leading zeros, so 1 matches "01". An area shows its row
  count, or the sum, average or another total of a value column. Colours come in 2 to 9 steps or as
  a gradient between two colours, with an optional fixed minimum and maximum. An area with no rows
  stays grey, with a dashed edge. The subtitle says how many areas have data and names keys that
  are not in the file. The viewer's browser downloads the GeoJSON file from its host, the way it
  downloads map tiles. The consent screen and the README say so.
- **Charts can show their values.** Column, bar, line and area charts have a new option, Show
  values. A value sits above its column or point, after its bar, or inside its segment when series
  are stacked. It uses the axis's short format, like 90.31K. The option is off by default.
- **A stat can show the latest period.** For a table that holds a running total per week or month,
  a Stat block can now show only the last period (Number shown: Latest period only). It works
  from the block's trend column. "vs prev. period" then compares it with the period before, and the
  sparkline still shows every period. Whole range stays the default.
- **Nested widgets are read-only.** A Widget block, or an HTML/CSS/JS block with Grist access, runs
  code that any editor of the document can put there. It used to run with this widget's access,
  under the rights of whoever viewed the page. Now it reads only the table chosen for it and can
  move the cursor. Writing to the document, reading other tables and asking for an access token are
  blocked. So a widget that edits data, like a kanban or a form, no longer saves from inside a
  dashboard. The block editors, the consent screen and the README say so.
- **Everything else is as before.** Charts, maps and stats draw as they did until someone picks the
  new options.

## 3.13.0 — chart type labels can hide, and every Widget block gets its data

Both sent in by Romain Thoyer, with tests. The Widget block fix first came from the copy of this
widget that the French government's DITP data team runs.

- **Every Widget block gets its data.** A dashboard is built off the page and goes on it in one
  go. Each Widget block registers its frame as it is built, and each new one dropped the frames
  registered before it, because those were not on the page yet. So only the last Widget block in
  the whole dashboard got its rows. The others waited for good, and a map widget kept asking for
  its columns. A frame is now dropped only once it has been on the page and has left it. A Custom
  embed block with access to Grist registers its frame the same way and gets the same fix.
- **Chart type labels can hide.** Every chart card shows its type at the top right, like "Line"
  or "Funnel". That helps while building and tells a reader little. Settings → Design has a new
  setting, Chart type labels: Show or Hide. Hide takes them off the page, off the page while you
  edit it, and off the page when it is printed. The Printable layout hides them on screen too. Its
  paper already left them out.
- **Everything else is as before.** A dashboard keeps its labels until someone picks Hide.

## 3.12.0 — a column's value on the map

Asked for through our contact form by a reader who wanted a column's content on the map instead of
a coloured dot.

- **Show on each point.** The Map block has a new setting under "Color points by". Pick a column,
  and each point shows that row's value on a small tag in place of its pin: a name, a number, a
  date or an emoji. The tag takes the point's colour from "Color points by", with black or white
  text, whichever that colour can carry. Two purple series colours carry neither at 4.5:1, so on
  those the tag is one shade lighter. Its pointer sits on the coordinate, where the pin's tip was.
- **No point goes missing.** A row with an empty value keeps its pin. A value longer than the tag
  is cut with "…", and the whole value shows on hover. A Reference shows the row it points at, as
  everywhere else in the widget. Attachments columns are not offered: their cells hold file ids, so
  every point would read "1 file".
- **The popup says it in words.** On a map of values, a point's popup gains up to two lines: the
  value in full, and the group from "Color points by". A phone has no hover to show a cut value,
  and a colour alone does not tell every reader which group a point is in. A line is left out when
  the title or a tooltip field already shows that column.
- **Clusters step back.** On a map of values, nearby points gather into a plain white disc with
  the count, so a cluster never looks like one more coloured group. They gather from twice as far
  (90px, not 45px), because a tag is wider than a pin and neighbouring tags covered each other.
  Zoom in and the values appear.
- **Maps print in colour.** A browser leaves background colours off paper unless the page asks.
  So a tag printed as a white box, a cluster as a pale grey number in a ring, and the legend above
  the map lost its dots. Tags, clusters and legend dots now ask to keep their colour. Maps with
  pins gain this too: their legend dots and cluster discs printed the same way.
- **Everything else is as before.** A tag takes keyboard focus like a pin and shows a focus ring.
  A map without the setting draws on screen exactly as it did in 3.11.0: the same pins, popups,
  legend and clusters.

## 3.11.0 — one copy per value

Asked for on the Grist community forum by a business that budgets per project ledger: fifteen to
thirty ledgers, each wanting its own small chart of planned against actual, sliceable by year.

- **Split a block by a column.** A Chart, a Stat card or a Progress bar can draw one copy per value
  of a column — one per ledger, region or team — each reading only its own rows, in the width you
  pick (XS to Full), A to Z, up to a limit. The block takes the full row and the copies flow inside
  it, reflowing on narrow screens as blocks do. A Reference column makes one copy per row of the
  table it points at, so a ledger with nothing spent still appears; empty copies are hidden for a
  chart and shown for a stat card or progress bar unless you choose otherwise.
- **The page's slicers apply first**, so a Year slicer narrows every copy at once; the list of
  copies itself does not change as a reader clicks chips. Copies print with the block, and each
  chart copy is a chart like any other.
- **A progress bar's target from the data.** Besides a typed number, the target can be a column of
  the bar's rows (a Budget looked up onto every invoice; summarised, max by default) or, when the
  bar is split by a Reference, a column of the row each copy stands for: the ledger's own Budget
  against what its invoices add up to. "Planned against actual" for thirty ledgers is one block.
- In the editors: "One copy per value" under the data fields of the three blocks, and "Target comes
  from" on the progress bar.

## [3.10.14] — 2026-10-15

### Fixed

- **A slicer's remembered choice stays with its own dashboard.** "Remember each
  reader's last choice on their device" kept the choice under the block's id alone,
  so it came back in every document on that device with a block of the same id: a
  copy of the document, or a second dashboard copied from the first, which then
  opened with a choice nobody had made there. The choice is now kept per document
  and per dashboard. Choices remembered before this release are not carried over:
  each slicer opens once on its default, then remembers again.

## [3.10.13] — 2026-10-14

### Changed

- **Dragging a block follows the pointer.** Reordering blocks, menu tabs and the rows
  of the Pages panel now uses the drag library's own pointer handling instead of the
  browser's drag and drop: the block moves with the pointer itself, the same with a
  mouse, a pen or a finger. A few pixels of travel start a drag, so a click on a
  handle stays a click.

## [3.10.12] — 2026-10-14

### Added

- **The dashboard follows its data.** When the table the widget is linked to changes
  in Grist (a status typed in the table next door, a row from a form, a teammate's
  edit), the page reads its tables again and redraws by itself, on the same page and
  at the same place. It waits while the editor, a printout or a calendar popover is
  open. Other tables still come in with Refresh.

### Fixed

- **Edit opens the page you are looking at.** It always opened the first page, so a
  block added after "Cafés, Edit, Add Section" landed on the Overview.
- **The page stays put.** Done, dark mode, Refresh and a saved layout all used to show
  the first page again; they now keep the page that was showing.

## [3.10.11] — 2026-10-14

### Fixed

- **The Image block names the rows you can pick.** Showing a photo from your data,
  the Row list used a column called name, title or label, and offered every other
  table's rows as "Row 1", "Row 2"... It now falls back to the table's first text
  column, so a Products table lists its products by name.

## [3.10.10] — 2026-10-14

### Fixed

- **An invoice from a summary table finds its lines.** Grist offers no Reference to
  a summary table, so the lines of a monthly invoice are linked by the invoice's
  number instead (a text column holding it). Picking the line items table now
  guesses that column too, when it is named Invoice.
- **A barcode icon can be searched for**, with "scan", "label" or "parcel".

## [3.10.9] — 2026-10-14

### Fixed

- **Icon search finds the everyday icons.** The icons a stat card, an icon block
  or a counter use most (coins, cart, trending, users, pulse, target, calendar
  and the rest of the starter row) were not in the searchable library, so
  searching "coins" found only coins2 and "calendar" found nothing. They are
  now a Basics group at the top of the results, with synonyms, so "money"
  reaches coins.

## [3.10.8] — 2026-10-14

### Fixed

- **The editor shows the page as it opens.** A slicer's "Start with these picked"
  only took effect on the published page, so while building, a Year slicer
  opening on 2026 sat over cards adding up every year. The editor now applies
  the author's defaults too (a reader's remembered choice still only applies on
  the published page), shows a changed default at once, and opens the page whole
  again when a default is taken away.

## [3.10.7] — 2026-10-14

### Fixed

- **An invoice from a summary table guesses its amount right.** Grist sums every
  number column of a summary, and the Invoice block took the first column that
  matched any of its patterns: a sum of unit prices became the amount. The
  patterns now go in order of preference (amount, total, revenue, sales, then
  value and price), and the first that matches wins.
- **Picking the line items table fills in its columns.** The column that links
  back to the invoice (a reference to the invoice table), the description, the
  quantity and the unit price are guessed; the line total stays blank, which is
  quantity x unit price.
- **A slicer lists a barcode by its name.** "What it filters, Choose" listed a
  barcode or QR code as "barcode"; it now reads "Barcode: %Product × %Quantity",
  its name in the block chooser and its caption.

## [3.10.6] — 2026-10-14

### Added

- **A data table can open sorted.** "Sorted when the page opens" in the data
  table editor: any column of the table, ascending or descending. The table
  could always be told this in its saved design, but nothing in the editor
  set it, so "customers, quiet ones first" needed a hand-edited config.

### Fixed

- **Repeat once per record follows the slicers.** A printout repeated over a
  table read it whole, so a packing table narrowed to today's orders printed a
  label for every line of the order book. It now prints the rows the slicers
  leave, as the blocks it collected show them on their pages.
- **A label names what it labels.** A template like "%Product × %Quantity"
  printed the product's row id ("9 × 2"). Templates in a print run now read
  each cell as the page shows it: a reference by its name, a date as a date.
- **Money keeps its cents.** A currency column with no decimals set showed a
  whole amount without them, "€1,581" in a column of "€3,420.45". It now shows
  what Grist shows: the currency's own digits, "€1,581.00".

## [3.10.5] — 2026-10-14

### Fixed

- **A stat card shows a large figure whole.** With Compact off and a currency
  symbol, a summed revenue read "€118,574.6", and the stat editor has no decimals
  setting to change it. A figure of 1,000 or more is now whole, "€118,575";
  smaller ones keep up to two decimals, so an average order of €8.73 stays €8.73.

## [3.10.4] — 2026-10-14

### Fixed

- **"vs prev. period" compares periods.** The figure under a stat card split the
  rows in half, so both halves always held the same number of rows: a shop whose
  orders doubled showed about 0% on its revenue, because only the average order
  could move it. It now sets the later half of the months (or days) in view
  against the earlier half, the same number on each side. One period alone shows
  no figure.
- **A slicer set to Choose reaches the blocks you add after it.** "What it
  filters, Choose" kept the blocks that existed when it was set, so a chart added
  later was quietly left unfiltered. A new block that the slicer can reach is now
  ticked in its list; untick it to leave it out, as before.
- **A progress bar reads like its target.** A year's revenue showed as
  "€118,574.6 / €150,000"; against a whole target, figures of 1,000 or more are
  now whole: "€118,575 / €150,000". Smaller figures keep their decimals.

## [3.10.3] — 2026-10-14

### Fixed

- **A footer link takes the name of the page you point it at.** "Add page to menu"
  in the Footer panel starts every link on the first page, and picking another
  page in the link's list kept the first page's name: a link to This week still
  said Overview. A name nobody typed now follows the page; one you typed stays.

## [3.10.2] — 2026-10-14

### Fixed

- **A Weekday column keeps the order you give it.** A chart decided whether its
  groups were dates by the column's name, and "Weekday" contains "day": Mon,
  Tue and Wed were sorted A to Z, Friday first, and "My own order" was ignored.
  It now goes by the column: a Date column, or values that read as a year, a
  month or a day (2026, 2026-01, 2026-01-31). An order chosen by hand is
  followed in every case.

## [3.10.1] — 2026-10-14

### Fixed

- **An invoice line names the product.** When the line items' description
  column is a Reference, such as Product pointing at a price list, each line
  printed the product's row number ("1") instead of its name ("House Blend
  250 g"). It is now written the way a table cell writes it.

## [3.10.0] — 2026-10-14

Found while building the dashboard for a long case-study video: a small coffee
roastery with orders, cafés on a map, a roast plan and café invoices.

### Added

- **A data table shows its columns in the order you pick them.** Product,
  Origin, Process, Tasting notes, Price now reads in that order; before, the
  table drew its columns in the Grist table's own order, whatever was picked.
- **A unit after a stat card's number.** "Unit after the number" in the stat
  card's Number format: 1,680 kg, 312 cups. The label said what was counted,
  never in what.
- **Map clusters in the dashboard's colours.** The grouped pins were the map
  library's green, yellow and orange bubbles on every theme; they are now a
  disc of the theme's main colour.

### Fixed

- **An invoice shows cents.** Amounts on the Invoice block read €30.5 and €2
  where they should read €30.50 and €2.00. Any number shown with a set number
  of decimal places now shows exactly that many.
- **A Year slicer reads 2026, not 2,026.** A whole number in a Numeric column
  with no number format, such as a Year column made with YEAR(), is written as
  Grist writes it when it is a slicer's choice. Values in tables are unchanged.

## [3.9.1] — 2026-10-14

### Fixed

- **After Refresh, references show the name a row has now.** A Reference
  column shows the name of the row it points at, such as a client's name.
  Rename that client in Grist, press Refresh, and the Clients table showed
  the new name while every reference to it kept the old one, because the
  names were remembered from before the Refresh. Refresh now reads them
  again, along with any table the page's references point at.
- **Edit after a Refresh no longer downloads the whole document.** Refresh
  kept the columns of the tables on the page and forgot every other
  table's, so the next Edit read every other table again, rows and all, to
  find them. Refresh now reads every table's columns, as the widget does
  when it opens, which costs no extra request. A table not on the page is
  read when you choose it or preview it, as before. A table made in Grist
  after the widget opened is listed with its columns straight after Refresh.
- **"Edit the data in …" names the table the block uses.** After switching
  a block to another table in its editor, the button below the table picker
  still named the table the editor opened with, "Edit the data in Sales". It
  opened the right table; only its label was wrong. It now follows the
  picker. Wrong since 3.3.0, when the table picker got its preview.

## [3.9.0] — 2026-10-14

### Added

- **Numbers in the document's locale.** Every number on a dashboard is now
  written the way the document's readers write them: 1,234.56 in English,
  1.234,56 in German, 1 234,56 in French. The locale is the one set in Grist
  (Document settings → Locale), which Grist passes to the widget; the web
  demo uses the browser's language. That covers stat cards, progress bars,
  breakdowns, data tables, chart axes and tooltips, subtitle placeholders and
  the trend line ("+30,92 %").
- **Compact figures and currency symbols follow the locale.** A German
  dashboard shows "1,17 Mio. €" where an English one shows "$1.17M": the
  locale's own short forms, and the currency symbol where the locale puts
  it, with its space. A Currency column without its own currency uses the
  document's currency. English dashboards look exactly as before.

### Fixed

- **Edit data reads numbers the way you type them.** Typing "9,50" into a
  number column saved 950, and "1.234,56" saved 1.23456, because everything
  but digits and points was dropped. Numbers are now read in the document's
  locale ("9,50" is nine and a half in German, "1,234.56" in English), and a
  number is shown in the editor with the locale's decimal sign.

## [3.8.6] — 2026-10-13

### Fixed

- **Edit data: a wide table keeps its header and row lines when scrolled
  sideways.** Each row of the data editor was only as wide as the visible
  part of the grid, so after scrolling to the columns on the right the
  header's tint and the lines between rows stopped part-way across, and a
  column there looked cut in two. Every row is now as wide as all its
  columns. Found while recording the data-tables tutorial on 3.8.5.

## [3.8.5] — 2026-10-13

### Fixed

Five editor bugs found while scripting the tutorial video on 3.8.4, each
confirmed in a real Grist document first.

- **A map finds the coordinates of the table you switch it to.** A new map
  starts on the page's table, and when that table has no coordinates its
  first two columns stand in for latitude and longitude (Order, Date).
  Switching "Data table" to one with Latitude and Longitude kept those two,
  because they were only filled in while empty, and the map drew no points.
  Changing the table now drops every column the new table does not have
  (latitude, longitude, popup title, colour and tooltip fields) and looks for
  the new table's coordinates again. Opening the editor still changes nothing
  that is set, so a column since renamed in Grist shows as "not in this
  document" as before.
- **A slicer's label follows its column.** A new slicer is labelled with its
  column's name, and changing the column, or the table, kept the old name: a
  slicer set to Year still said "Channel". A label that still reads as the
  previous column's name now takes the new one; a label you typed stays.
- **A chart's first category is the one you picked first.** The first
  category is the axis and the second the series, but the pickers reported
  them in the table's column order, so a column added to the table later (a
  Month formula) could never be the axis while an earlier one (Channel) was
  picked: "Revenue by Month and Channel" drew the channels along the axis
  and one line per month. Categories and values now keep the order you pick
  them in, and unpicking and picking again moves a column to the end, as the
  funnel's hint always said. Saved charts keep their order; nothing is
  re-sorted. The live table, invoice and widget column pickers are
  unchanged.
- **Renaming a page renames it in the menu.** The menu shows its own label
  for a page when it has one, and a blank site, the demo and every template
  give each page one equal to its title, with nothing in the editor to change
  it. So a page renamed in Pages & menu kept its old name in the menu for
  good. A menu label, or a footer link, that still matches the old title now
  follows the rename; a footer link you renamed yourself keeps your name.
- **A new page opens without a "New Page" banner.** Pages added from Pages &
  menu started with a large hero whose headline was a copy of the title made
  at creation, so it still said "New Page" after a rename. New pages now
  start with the hero switched off, as a blank site's first page does. Switch
  it on and, until you type a headline, it shows the page title and follows
  any rename.

## [3.8.4] — 2026-10-13

### Fixed

- **Typing in "Rename groups" and in "My own order" works.** Both boxes
  rebuilt the whole editor on every keystroke, which replaced the box under
  the cursor: after the first character the focus was gone, and the line
  being typed went with it, because the box is refilled from the saved
  pairs and a half-typed line has none yet. Only pasting a finished block of
  text got through, so "Mid = Mid-level" typed by hand never reached the
  chart. The two boxes now redraw only the preview while you type; choosing
  an order from the list still rebuilds the editor, as it must to show or
  hide the My own order box. Found while recording the tutorial; the same
  fix applies to the breakdown editor.

## [3.8.3] — 2026-10-13

### Fixed

- **A fresh demo is no longer badged "Active · edited" in the template
  picker.** The demo design carried no template stamp, so the picker could
  only infer its template from the block ids, and an inference cannot tell
  whether anything was changed since; it chose the cautious answer and
  offered to reset a design nobody had touched. The demo now ships stamped
  as the installed, untouched demo template, so its row reads "Active".

## [3.8.2] — 2026-10-13

### Fixed

- **A printout follows the page's slicer.** Blocks arranged on the printable
  sheet read the whole table: a page narrowed to "41 of 404 rows" printed
  every card and chart for all 404, while the slicer printed beside them
  still showed what was picked (reported on the community forum). A block on
  the sheet now reads its rows through the slicers of the page it was
  collected from, exactly as it does on that page, Grid cells included.
  Repeat mode is unchanged: it still prints one copy per row of the table
  you chose, whatever any slicer says.

## [3.8.1] — 2026-10-12

### Fixed

- **An invoice's Accent colour and a calendar's "Color events by" now show.**
  Both reach the page as CSS custom properties (`--ap-inv-accent`,
  `--ap-cal-dot`), and the helper that builds elements copied style values
  with `Object.assign`, which sets ordinary properties but silently drops
  custom ones. So every invoice drew in the theme's primary colour whatever
  accent was picked, and every calendar event had the same dot whatever
  column it was coloured by (the demo's calendar showed one colour for three
  priorities). Custom properties now go through `setProperty`.
- **A count chart's type can be changed again.** The chart editor greys out
  types that do not fit the chosen columns, and it read a counted text
  column ("Count rows of Name by Department") as a second group with no
  number, so no type fitted and every one was greyed out, the one in use
  included. A column counted with Count rows, Count values or Distinct count
  is now the chart's number, and counting rows needs no column at all, which
  also gives the wizard's "Just count entries" a real recommendation instead
  of a fallback. The demo's "Headcount by department" chart showed it.
- **A horizontal bar chart reads from the top.** Its first group was the
  bottom bar, because a category axis on the side starts at the bottom, so
  Order of groups ran backwards on a bar chart: Largest first put the
  largest bar last to a reader, A to Z read Z first, and a Choice list of
  age groups climbed upwards. The first group is now the top bar, the way a
  list and a breakdown read. Existing bar charts flip once to match their
  own order (a "Largest first" ranking now has its largest bar on top).
- **A picked slicer value the data no longer has stays visible.** A
  default for last year's cohort, or a reader's remembered choice after the
  rows changed, still filtered the page, but the slicer only drew chips for
  values in the data: the page opened on "0 of 48 rows" with no chip lit and
  nothing to untick but Clear. Such a value is now shown after the others as
  a dashed chip with a count of 0 (in a menu, "not in the data now"), and
  the editor's "Start with these picked" row lists it the same way, with a
  line saying it matches no rows, so it can be unticked. A picked value
  beyond the first 200 choices is kept on offer too, with its real count.

### Changed

- **The demo's Choice columns carry their Choice lists**, as a Grist
  document's do, so "The column's Choice list" under Order of groups can be
  tried in the demo. Without them the option never appeared there. Role
  (Junior, Mid, Senior, Lead, Manager) shows why it exists: A to Z puts
  Manager before Mid. Nothing in the demo changes order on its own.
- **The Developers template's tagline no longer says "dark by default".**
  Every template has followed the reader's light or dark setting since 3.0,
  this one included, so the picker described a default it did not have.
- **README** brought up to date: 26 block types (Slicer, Barcode, Grid and
  Widget were missing), and the privacy note now says the HTML/CSS/JS block
  reaches the document only when its Grist access is switched on.

## [3.8.0] — 2026-10-09

### Added

Three things a community member asked for after running a training
programme's dashboard off a master list of every applicant:

- **A slicer can open already picked.** In the slicer editor, under "When
  the page opens", tick the choices the page should start narrowed to.
  Readers can still widen or clear the selection; the design only says what
  the page starts with. A second switch, "Remember each reader's last choice
  on their device", keeps whatever they picked (or cleared) in the browser
  and restores it next time, which wins over the author's defaults.
- **Order of groups.** Charts and breakdowns have an "Order of groups" field:
  as the rows come (the default, unchanged), Largest first, A to Z (with
  numbers in numeric order), the column's Choice list, or your own order
  (one group per line). An age-group column drawn as 18–24, 25–34, 35–44 is
  one pick away: choose the Choice list and it follows the order defined in
  Grist. The old "Sort by value" tick is read as Largest first. A date axis
  stays chronological whatever is chosen. Saved dashboards keep their shape.
- **Rename groups.** The same editors take "value = New name" lines, one per
  group, to change what a group is called on the chart without a helper
  column. Two values renamed alike become one group with their numbers
  added, which is also how to merge categories.

### Fixed

- **Numeric column headers in the data table now sit above their numbers.** A
  sortable header is a button that fills the cell and lays its label out to
  the left, while the digits below are right-aligned, so in a wide column the
  label "Views, 7 days" stood at the far left and its numbers at the far
  right, next to the next column's label. The label now follows the numbers.

## [3.7.2] — 2026-09-07

### Fixed

- **A second widget no longer overwrites the first one's dashboard.** A
  widget pasted into a document that already had a dashboard showed the
  main one by default, looked like "my new widget", and installing a
  template into it replaced the design the first widget was showing — and
  the template's cleanup step removed the previous template's tables, which
  that first dashboard still read. Three changes close this:
  - The first time Edit is pressed in a widget that has never chosen a
    dashboard, and the document has one with a design (or more than one),
    it asks which dashboard to show: an existing one, or a new one, blank
    or as a copy. Asked once; the answer is kept with the widget. Choosing
    the main dashboard is recorded too, so it is never asked again.
  - Installing a template into a dashboard that already has a design now
    defaults to **a new dashboard** named after the template; this widget
    switches to it and every other widget keeps what it shows. "This one,
    replacing it" is still there, one click away, and says plainly that
    every widget showing that dashboard is affected.
  - Neither a template's cleanup step nor Start from scratch offers to
    remove a table that another dashboard in the document reads, nor — when
    the template goes into a new dashboard — one the current dashboard
    reads. Those tables are simply not listed.

## [3.7.1] — 2026-09-07

### Fixed

- **Embedded frames stay out of printouts.** A Widget block added to a
  printout arrived on the sheet as an empty card: the sheet never loaded its
  frame, and the print stylesheet hides every embedded frame anyway because
  a frame's content prints as a blank rectangle of unknown height. The
  Widget and HTML/CSS/JS blocks now show no "add to printout" control, a
  selection that still names one is left out of the sheet with a note in
  the header line, and saving the layout as a page skips them too.

## [3.7.0] — 2026-09-07

### Added

- **Several dashboards in one document.** Every widget instance used to read
  the one design row, so two widgets in a document could only mirror each
  other (asked for on the community forum: Operations and Finance wanted
  their own). A dashboard is now a key in the same config table — the
  default keeps `site`, the key it always had; others are `site:<id>` with
  chunks under `site:<id>~…` — and each widget instance remembers which one
  it shows in its own widget options, which Grist keeps per instance, so a
  viewer with plain read access still lands on the right one. Settings →
  Dashboards lists them, makes a new one as a copy of the current design or
  as a blank page, points this widget at another, renames, and deletes with
  a two-click confirmation; the main dashboard cannot be deleted. Switching
  keeps the design being left (published on a live document, remembered
  for the session in the demo), reloads the target's tables, and starts a
  fresh undo history. A widget pointed at a dashboard that no longer exists
  falls back to the main one. Existing documents read exactly as before.

## [3.6.0] — 2026-09-07

### Added

- **Layout & style on every block.** A collapsible section at the foot of all
  twenty-six editors: margin and padding per side, a minimum height, row span
  on the page (column span, row span and alignment inside a Grid cell), order,
  background, border, corner radius, shadow, hide on phones / tablets /
  desktops, a CSS id and classes, and a z-index. It edits a small `style`
  object beside the block's `config`, so no block's own settings or behaviour
  change; a block from before this existed reads exactly as it did. While
  editing, a block hidden on the current screen stays visible, faded and
  labelled, so it can still be reached. Reset clears the lot; undo brings it
  back.
- **Widget block: another custom widget inside this page.** Paste any Grist
  custom widget's URL, the one you would give Grist. A message host carries
  its plugin API calls to the document and back with request ids kept clear
  of this widget's own, so Grist still sees one widget. Three things are
  answered in the widget rather than forwarded, because Grist keeps one of
  each per frame: `ready`, the column request (`grist.ready({ columns })`),
  and widget options, which get their own key per block instead of landing
  in this widget's store. The editor lists the columns the nested widget asks
  for, learned from its own `ready` call in the live preview, with a picker
  each; the block reads the table you choose or follows the table this
  dashboard is linked to in Grist, change notifications included. A small
  example widget ships in `examples/nested-widget.html` and appears on the
  demo's Page elements page. Twenty-six block types now.
- **HTML/CSS/JS with Grist access.** A switch on the embed editor loads the
  plugin API ahead of the author's code, so an inline block can be a custom
  widget written in place, with the same table choice and column mapping as
  the Widget block. Off by default; the sandbox is unchanged either way.

- **Adding to a printout is a visible moment.** The block gives a short
  press, a token flies from it to the tray in the corner, and the count bumps
  when it lands, so nobody wonders where the block went. The tray slides in
  the first time something is added, and its count is read out by screen
  readers. Under reduced motion the token is skipped; the outline and the
  count still change.

### Fixed

- **Full document access is asked for once, when the URL is pasted.** The
  widget used to ask Grist for read access at load and for full access from
  the Edit flow, but the plugin API ignores every `ready()` after the first,
  so that second request never reached Grist: the prompt on pasting said
  "needs to read the current table", and full access could only be set by
  hand in the widget panel. Now the one request asks for full access, the
  level Grist actually grants is read back from its settings message, and a
  widget still without it gets a plain instruction naming the dropdown to
  change instead of a silent failure.

### Changed

- **Embed height up to 4000 px** (was 1200), so a whole form or page embedded
  as a widget shows at its real height instead of scrolling inside a frame
  inside the page.
- **Block width inside a section.** In a Grid cell the cell sets the width, so
  the Block width row is shown disabled there, with the reason and a pointer
  to Column span under Layout & style. On the page it is unchanged.
- **Nested widgets see references as what they point at.** A block reading a
  table of its own hands a nested widget the referenced table's visible column
  (a client's name, not its row id), lists included, as Grist's own
  `fetchSelectedTable` does by default; `cellFormat: 'typed'` keeps the ids.
- **Nested widgets follow the page's theme outside Grist.** Before Grist has
  sent a theme (and in the demo, where it never will), a nested widget is
  given this page's own colours in Grist's theme shape, and again whenever
  the light/dark switch is used.
- **Widget block frames load when their page is shown**, the way charts mount,
  rather than every nested widget on every page loading at once.

## [3.5.0] — 2026-09-06

### Added

- **Add Section.** The tile at the end of every page now says Add Section and
  opens with a row of layouts: 1×2 (a slicer above a chart), 2×1, 2×2, 3×2,
  3×3, 4×2, or custom. Pick one and the grid lands on the page with the chooser
  already open for its first cell, so "a slicer over a chart" is three clicks.
  The single-element list sits right below, unchanged, for the one-block case.
  Inside a cell the chooser is titled "Add to this cell" and offers no grid.
- **Undo, redo and a history panel.** Two arrows in the edit bar and Ctrl+Z /
  Ctrl+Y (Ctrl+Shift+Z), which stay out of text fields. Every change the editor
  makes was already reported through one function; each now becomes a step with
  a plain-language label — "Added slicer to a cell", "Changed theme",
  "Reordered pages". A burst of marks from one gesture, typing a title or
  dragging a slider, collapses into one step. The History button lists the
  steps newest first, marks the current one and the last saved one, and
  clicking any step restores it; the later steps stay until a new change
  replaces them. The list lives while the editor is open and clears when Done
  closes it. Going back to the saved step clears the unsaved flag, so Done
  does not republish a design that was undone back to what was published.

## [3.4.0] — 2026-09-06

### Added

- **Grid block: a panel with its own rows and columns.** Choose one to four
  columns and one to four rows and put a block in each cell — four small stat
  cards in one panel, a chart beside its notes, a 3×3 of icons. Cells can stay
  empty, a title turns the grid into a card, and the gap between cells is
  compact, normal or roomy. Twenty-five block types now.

  A block in a cell is the block it would be on the page: same editor, same
  hover controls, same chart mount, and the same slicer narrowing, because
  every cell hands its block its own provider. Every walk over a page's blocks
  now goes through one helper that also sees inside grids, so a slicer reaches
  a chart in a cell, a live document primes the table a stat in a cell reads,
  a nested block can be collected for a printout on its own, and the editor
  finds it by id. One level only: a grid does not offer a grid, and dragging
  stays a page-level affair (blocks in cells have no drag handle).

  Shrinking a grid keeps each block in its row and column where both still
  exist, moves the displaced ones into free cells, and says in the editor how
  many would be removed before it happens. The demo's Page elements page now
  keeps its eight icons and counters in one 4×2 grid, and the "Block types"
  counter there is checked against the catalog by the test suite, having sat
  at 21 through three additions.

## [3.3.1] — 2026-09-06

The table snapshot now fills the whole space beside the drawer, from the left
edge to the drawer and from under the edit bar to the bottom, and shows as many
rows and columns as that space holds instead of six by eight. A card in the
corner read as a tooltip; the question is "what is in this table?", and the
answer is as much of it as fits. Also fixed: a table whose rows all fit printed
the word "null" under itself, a null child handed to replaceChildren.

## [3.3.0] — 2026-09-06

### Added

- **A look at the table while choosing it.** Every "Data table" chooser in the
  block editors, the guided wizard's first step and the template table setup
  now show a snapshot on the left of the page for the table under the mouse
  or the keyboard: its columns with their types, the first six rows with
  references resolved to names, and a line saying how much is not shown. It is
  a look, not a control: the panel takes no clicks, so the mouse can pass over
  it on the way to anything else.

  The chooser itself is no longer a native select. A native select's open list
  belongs to the browser and reports nothing until a choice is made, so it
  cannot say which entry the mouse is over. The replacement keeps arrow keys,
  Home and End, Escape, and closing on a click outside, and it lands on the
  current table when it opens, so the first snapshot shown is the one already
  chosen. On a live document a table not yet read says "Loading rows…" and
  fills in when they arrive. Asked for after choosing between Members, People
  and Contacts by name alone, twice, and guessing wrong once.

## [3.2.5] — 2026-09-06

Three faults in the block editors' column pickers, found while a reader tried
to choose columns for a Data table.

### Fixed

- **Column pills did not show their own state.** Clicking "+" on a column
  added it to the block (the preview further down changed) but the pill kept
  its "+", so the column looked unselectable. The data table editor was the
  worst case because it never rebuilt the list. Pills now repaint on click and
  carry `aria-pressed`.
- **Invoice address lines could not be chosen.** The "Address lines" picker's
  handler expected one id and an on/off flag while the picker reports the whole
  selection, so every click was a no-op.
- **"Edit the data in …" kept naming the table the editor opened with** after
  the table dropdown was changed. The button already opened the right table;
  only the label lagged. It follows the picker now.

## [3.2.4] — 2026-09-06

The widget now says which build it is. After 3.2.3 went live, a reader's
browser kept serving the previous bundle from cache (GitHub Pages allows ten
minutes), and nothing on screen or in the console could settle whether the fix
had arrived. Now the boot line in the console reads
`[ANUPRESS] Advanced Charts v3.2.4 · live document`, the Settings panel ends
with the same version, `index.html` carries it in a meta tag, and the bundle is
loaded as `app.js?v=3.2.4`, so a fresh index can never pair with a stale bundle
from the build before it.

## [3.2.3] — 2026-09-06

Picking **Slicer** in the Add Element chooser opened "Add chart". Reported on the
community thread within a day of 3.2.0.

The builder's per-type starting shapes were a hand-maintained chain of branches
ending in the chart fallback, and neither the slicer nor the barcode had been
given one, so both new types fell through to it. Editing an existing slicer was
fine, which is why the demo (whose slicer is part of the design) never showed
it. The defaults now live in their own module with a branch for every catalog
entry, an unknown type throws instead of quietly becoming a chart, and a test
holds the defaults against the catalog: a block type can no longer be added to
the chooser without a starting shape. A new slicer starts on a Choice column
where the table has one, then a reference column, then the first text-like
column, so its chips appear the moment the editor opens.

## [3.2.2] — 2026-09-05

Embedded in a web page's iframe without `?demo`, the widget stayed blank.
`connect()` took `grist.ready()` resolving as proof of a Grist host, but
`ready()` returns nothing: it posts "ready" to whatever the parent window is
and returns at once, so inside any iframe the app went live and its first real
request waited for a host that was never there. The handshake is now what a
Grist host actually does on ready, at every access level: it answers with a
message. No answer within four seconds means no Grist, and the demo is drawn.
`?demo=1` still skips the wait and remains the right flag for an embed. The
timed wrapper also clears its timer now, which stops the test process idling
for two minutes after its last assertion.

## [3.2.1] — 2026-09-05

A widget list for self-hosted Grist. `manifest.json` now follows the schema of
Grist's own gallery and lists both ANUPRESS widgets, Advanced Charts and
Invoice Studio, with absolute URLs. A Grist started with `GRIST_WIDGET_LIST_URL`
pointing at `https://anupress.github.io/grist-advanced-charts/manifest.json`
offers both in its Custom widget picker with nothing to paste. The previous
file had a relative URL and a key Grist does not read, so it listed nothing
anywhere.

## [3.2.0] — 2026-09-05

The block that turns a dashboard someone looks at into one they can ask a
question of. Asked for on the community thread as "something closer to a BI
tool".

### Added

- **Slicer block.** A row of chips or a menu built from one column. Pick a value
  and every other block on the page narrows to match — the KPI cards and their
  trend deltas, the charts, the table, the map, the calendar. Twenty-four block
  types now.

  Deciding *which* blocks a slicer should reach was the hard part, and the rules
  are the ones the request itself proposed, composed: a block is filtered if it
  reads the slicer's table, or a table with a column of the same name, or a
  table joined to it by a reference column in either direction — Grist's own
  "select by", which the reference work in 3.1.0 made possible. Anything else is
  left whole. The editor shows the answer live ("Filters 9 blocks on this page:
  …") before a reader ever asks, and the author can name the blocks explicitly
  instead.

  Several slicers AND together; values within one OR. Selections are session
  state — a reader's exploration is never written into the design. No block
  renderer changed: every block already reads through one provider call, and a
  slicer hands each block a provider that returns fewer rows.
- **The demo checks its own coverage.** A test now fails if any block type in the
  catalog is missing from the demo site, or if the pricing card's "All N block
  types" disagrees with the catalog. It happened once by hand; not again.

## [3.1.0] — 2026-08-26

Barcodes, printing onto label stock, and a long-standing bug in how reference
columns were displayed — which turned out to affect every block that groups or
labels by a column.

### Added

- **Barcode block** — Code 128, EAN-13, EAN-8 and UPC-A, bringing the library to
  23 block types. Encoded in the browser like the QR code beside it, and **sized
  in millimetres rather than pixels**: a linear barcode is read by timing bar
  widths against the narrowest one, so a symbol the browser scaled to fit is a
  symbol that no longer scans. It overflows visibly instead. EAN and UPC compute
  the check digit, so a number pastes in with or without it.
- **Any page size for Print/PDF.** Four office sizes, four label stocks (business
  card, shipping, address, small), a size you type, and an adjustable margin.
  Label stock defaults to no margin, because a die-cut label has no waste edge.
- **Repeat a printout once per record.** Pick a table and the selected blocks
  repeat per row, 1 to 6 across or one per page — a sheet of labels, or every
  unpaid invoice in one run. Blocks that mean something for a single row are
  rebound (an Invoice is told which row it is, a barcode or QR interpolates
  `%Column`); a chart of a whole table is left alone.
- **A test suite in the repository**, run in CI before every deploy: 117
  assertions across barcodes, references, the data editor's view logic, and the
  integrity of all ten shipped designs.

### Fixed

- **Reference columns showed the row id instead of what they point at.** A client
  called Meridian Biotech read as "2", a Reference List as "L,1,2", and a chart
  grouped by a reference drew one bar per number. Now resolved through the
  document's own visible column, in tables, charts, breakdowns, calendars and
  maps. One whole-table fetch per referenced table, never one per row.
- **ChoiceList was never handled at all** — a multi-select tag column rendered as
  "L,Urgent,Billable". Attachments shared the fault and now show a file count.
- **The data editor could write a broken cell.** Reference, Reference List,
  ChoiceList and Attachments columns were editable as free text, so editing one
  sent Grist a string where it expected a row id or a list. They are read-only
  now, alongside formula columns, and say which reason applies.
- **Search, filters and sorting agree with what is on screen.** Searching a
  client's name could not match the id in the cell, and clicking a column heading
  sorted by insertion order.
- **Printed pages could be narrower than the paper.** The sheet carried a fixed
  12mm inset while its contents were sized to the full page width, so on an 85mm
  card every block hung 24mm off the edge.
- **Page counts were wrong for side-by-side blocks.** Pagination added every
  item's height in sequence, but two half-width blocks occupy one row of paper
  between them.
- **The block width control** sat below the block it changed and was destroyed by
  its own click. It sits above it now, holds open while you try sizes, and has
  Keep and Cancel.

## [3.0.0] — 2026-08-13

The release that turns the widget from a chart tool into a page builder. v2 could
draw your data; v3 can publish it — 22 block types, nine industry starter designs
that install their own tables, printable layouts, and a demo site that teaches
the whole thing before you connect a document.

### Added

- **Seventeen new block types**, bringing the library to 22.
  *Live Data Table* (search, sort, paginate, cell highlighting), *Calendar* with
  two-way Grist sync, *Invoice* (turns one row into a document you can send, in
  four styles), *Image* (upload or Grist attachment column), *Testimonials*,
  *Progress bar*, *Counter*, *Accordion*, *Timeline*, *Pricing table*,
  *Countdown*, *QR code*, *Button*, *Icon*, *Divider*, *Spacer*, and a sandboxed
  *HTML/CSS/JS Embed* that is deliberately given no access to your document.
- **Nine industry starter templates** — Research Labs, Nonprofits, Legal, Higher
  Education, Marketing, Finance & Accounting, Developers, Small Business, Sports
  Facility. Each is a complete multi-page design, not a layout sketch: it ships
  realistic sample data, and applying it to a live document **creates the tables
  it needs** and maps its blocks onto tables you already have where the names
  match. Two carry explicit privacy rules — student rows are anonymised for
  FERPA, donor rows are shown as initials — because publishing is the point.
- **The demo dashboard is itself a template.** The design the widget opens with is
  on the list, so you can get back to it, and it is the one that covers every
  block type and all 11 chart types on a page where each makes sense.
- **Start from scratch.** A genuinely blank design, which never touches your own
  tables or data — only the demo tables the widget created.
- **A 509-icon library** across 28 categories, with search, 227 aliases, and a
  full-window grid browser for when you would rather look than type.
- **Printable layouts.** Collect blocks while browsing, arrange them by span,
  and print — on white, with real page margins, tables unpaginated so a 200-row
  ledger prints as 200 rows rather than one screenful.
- **Editing data from the block**, not just its settings, with a full-screen mode,
  search, multi-select filters and sorting for large tables.
- **A Settings menu** gathering theme, design, pages, header and templates behind
  one button, and warning before a template overwrites work you have done.
- **Six more palettes and two more font pairings** (16 and 7), every one of them
  checked to 4.5:1 contrast in both light and dark.
- **A Refresh button** that is a real re-read of the document.

### Changed

- **The demo site was rebuilt to teach.** Six pages that explain each capability
  where it is used, rather than showing off in the abstract.
- **Every control is keyboard-operable**, decorative markup is no longer announced
  to screen readers, sortable table headers are real buttons carrying `aria-sort`.
- **Dates are read and written in the column's own timezone**, not the browser's.
- Charts pick the shape the question needs: funnels can be built from staged
  measures, categories are never silently dropped, and axis labels rotate rather
  than overlap.

### Fixed

- **Critical: the built widget overwrote Leaflet.** The obfuscator hoists its
  string-array helpers to the top level of the program, outside esbuild's IIFE,
  and named one of them `L` — Leaflet's global. Maps then threw from inside a
  forEach, which aborted the whole render and could leave a template install
  frozen partway through. The output is wrapped, generated names are prefixed,
  and Leaflet is captured before anything can take it.
- **One failing block no longer takes the page with it.** Mount steps and
  individual maps are isolated, and a design naming tables this document does not
  have is skipped with one warning instead of a stream of sandbox errors.
- **Security: the Text block no longer executes markup from the config table.**
- **Highlighted cells addressed the wrong columns** in four shipped templates —
  spreadsheet letters index the table's column order, not the block's.
- Saving no longer blanks the page; applying a template no longer flips your
  theme or hijacks the data table; the same template installed twice says so.
- Config is resolved from whichever of the two stores is newer, so a design no
  longer appears to revert.
- The Edit button silently failed on GitHub Pages until `.nojekyll` was added.
- Print output: margins on every page, maps and numbers where a reader expects
  them, invoices on white with branding inherited from the site.

### Performance

- The calendar only polls while it is actually on screen.
- Bookkeeping writes read the config table once instead of twice, and opening the
  editor no longer refetches every table in the document.

## [2.0.0] — 2026

### Fixed
- **Critical: "Add a block" crashed silently on self-hosted Grist.**
  The obfuscator's `transformObjectKeys` option was mangling object literal keys
  (`{ class:'…', onClick:fn }`), which broke the reflective `el()` helper in the
  built widget. Clicks fired, but the follow-up drawer never opened. Removed the
  risky obfuscation options (`transformObjectKeys`, `controlFlowFlattening`,
  `deadCodeInjection`) and hardened `el()` so any future name-mangling can no
  longer crash a whole render.
- **"Add a block" chooser text now stacks correctly.**
  Title and description are on their own lines regardless of flex support.

### Added
- **Guided chart wizard — "Not sure? Let me help".**
  New top item in the block chooser. Opens a 3-step wizard in plain language:
  1. Which table? 2. What do you want to compare? (X) 3. What number do you want
  to see? (Y — leave blank to just count entries). Then it suggests the best chart
  type for your columns, shows a live preview, and adds the finished chart to the
  page. Built for people who don't know statistics.

### Performance
- **Grist schema fetches cached for the session.**
  `_grist_Tables` and `_grist_Tables_column` are now fetched once and reused
  across every `getColumns()` call — cuts a 9-table doc from 18 metadata
  round-trips down to 2 on load.

## [1.0.0] — 2026

Initial public release. Features included at launch:

- Website-style shell: header (logo, title, slogan), tabbed body, footer with
  always-on "Built with ANUPRESS" credit.
- **Stat cards** with KPI + trend delta + sparkline, custom icon uploads.
- **Charts** (Apache ECharts): column, bar, line, area, pie, doughnut, treemap,
  funnel, radar, scatter, gauge — with column-type recommendations and a live
  preview in the editor.
- **Breakdown** blocks: group-wise counts with coloured dots + %, or shown as a
  donut / pie / bar / column chart.
- **Map** block: Leaflet with marker clustering, lat/long auto-detection, up to
  4 tooltip fields, Street/Satellite/Terrain layers.
- **Text** blocks with heading + rich text.
- **Hero / image slider** per page, fully designable (align, size, font, colour,
  vertical position, on/off).
- **Dynamic subtitles** with live placeholders (`%count`, `%total`, `%groups`…).
- **Pages & menu**: multi-page dashboards with URL-only menu items.
- **Theme**: 10 palettes, custom primary/accent, font pairs, light/dark toggle.
- **Global Design panel**: corners, density, content width, shadows, text size.
- **Privacy**: everything runs in the browser; design saves into a single
  `ANUPRESS_Config` table in the user's own document; no ANUPRESS server.
