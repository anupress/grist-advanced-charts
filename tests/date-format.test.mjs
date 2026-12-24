// A date reads as its Grist column shows it: in %Column text and in a data table. The widget holds dates as
// YYYY-MM-DD, and until 3.24.5 it wrote them that way too. Codes, CSV files, charts and slicers still do.
import { formatDate, showCell, formatCellValue, formatCategory } from '../src/util.js';
import { displayRow, bindTokens, fillText } from '../src/data/record.js';

let pass = 0, fail = 0;
const eq = (name, got, want) => { if (got === want) pass++; else { fail++; console.log(`  FAIL ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); } };

// The formats Grist offers in its list, and some typed by hand.
for (const [format, want] of Object.entries({
  'YYYY-MM-DD': '2014-03-03', 'MM-DD-YYYY': '03-03-2014', 'MM/DD/YYYY': '03/03/2014', 'MM-DD-YY': '03-03-14', 'MM/DD/YY': '03/03/14',
  'DD MMM YYYY': '03 Mar 2014', 'MMMM Do, YYYY': 'March 3rd, 2014', 'DD-MM-YYYY': '03-03-2014',
  'DD.MM.YYYY': '03.03.2014', 'D.M.YY': '3.3.14', 'dddd, D MMMM YYYY': 'Monday, 3 March 2014', 'ddd D. MMM': 'Mon 3. Mar', 'D [de] MMMM [de] YYYY': '3 de March de 2014', 'DD.MM.YYYY г.': '03.03.2014 г.',
})) eq(format, formatDate('2014-03-03', format), want);
for (const [day, want] of [['01', '1st'], ['02', '2nd'], ['11', '11th'], ['12', '12th'], ['13', '13th'], ['21', '21st'], ['22', '22nd'], ['30', '30th'], ['31', '31st']]) eq(`Do ${day}`, formatDate(`2014-03-${day}`, 'Do'), want);
// A part that is not known, no format, no date: the value stays as it is.
for (const format of ['DD.MM.YYYY HH:mm', 'DDDD', 'DDD YYYY', '[W]WW', 'L', 'Y', 'do', '', undefined, null]) eq(`left alone: ${format}`, formatDate('2014-03-13', format), '2014-03-13');
for (const value of ['', 'to be decided', '2014-13-45', '13.03.2014']) eq(`not a date: ${value}`, formatDate(value, 'DD.MM.YYYY'), value);

const date = { id: 'date', type: 'Date', widgetOptions: { dateFormat: 'DD.MM.YYYY', isCustomDateFormat: true } };
eq('a cell', showCell('2014-03-13', date), '13.03.2014');
eq('a DateTime cell', showCell('2014-03-13', { ...date, type: 'DateTime:Europe/Berlin' }), '13.03.2014');
eq('a text column that looks like a date', showCell('2014-03-13', { ...date, type: 'Text' }), '2014-03-13');
eq('a column without options', showCell('2014-03-13', { id: 'date', type: 'Date' }), '2014-03-13');
eq('an empty cell', showCell(null, date), '');
eq('a number keeps its format', showCell(0.25, { id: 'n', type: 'Numeric', widgetOptions: { numMode: 'percent' } }), formatCellValue(0.25, { id: 'n', type: 'Numeric', widgetOptions: { numMode: 'percent' } }));
eq('CSV files and labels', formatCellValue('2014-03-13', date), '2014-03-13');
eq('a slicer or a chart group', formatCategory('2014-03-13', date), '2014-03-13');

// %date in every kind of text, and in codes. A printout copies one record's values over the page's.
const vars = { ...displayRow({ id: 7, date: '2020-12-31' }, [date]), ...displayRow({ id: 1, date: '2014-03-13', name: 'Pump' }, [date, { id: 'name', type: 'Text' }]) };
const text = bindTokens({ type: 'text', config: { title: '%name, %date', heading: 'From %date', html: '<b>%date</b>' } }, vars).config;
eq('Text block, body', text.html, '<b>13.03.2014</b>');
eq('Text block, heading', text.heading, 'From 13.03.2014');
eq('title', text.title, 'Pump, 13.03.2014');
eq('header and footer', fillText('Edition of %date', vars), 'Edition of 13.03.2014');
eq('no record picked', fillText('Edition of %date', { date: null }), 'Edition of —');
const qr = bindTokens({ type: 'qrcode', config: { mode: 'text', text: '%name/%date', caption: 'Made %date' } }, vars).config;
eq('QR code, content', qr.text, 'Pump/2014-03-13');
eq('QR code, caption', qr.caption, 'Made 13.03.2014');
eq('barcode', bindTokens({ type: 'barcode', config: { value: '%date' } }, vars).config.value, '2014-03-13');
eq('in a Grid', bindTokens({ type: 'grid', config: { cells: [{ type: 'text', config: { html: '%date' } }] } }, vars).config.cells[0].config.html, '13.03.2014');

console.log(`date-format: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
