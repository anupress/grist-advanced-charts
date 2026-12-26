// The currency of the document (3.28.0). With "Local currency" in the document settings Grist writes euros in an
// Italian document, but tells a widget "USD": the amounts of a table stood there in dollars.
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve as _resolve } from 'node:path';

const ROOT = _resolve(dirname(fileURLToPath(import.meta.url)), '..');
const R = (p) => pathToFileURL(_resolve(ROOT, p)).href;
let pass = 0, fail = 0;
const eq = (name, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) pass++; else { fail++; console.log(`  FAIL ${name}\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`); } };
const plain = (s) => String(s).replace(/\s+/g, ' ');

// ---- a document that answers the way Grist does ----
let settings = null, readable = true;
const meta = {
  _grist_Tables: { id: [1], tableId: ['Payments'] },
  _grist_Tables_column: { id: [1, 2, 3], parentId: [1, 1, 1], colId: ['Amount', 'Fee', 'Pieces'], label: ['Amount', 'Fee', 'Pieces'], type: ['Numeric', 'Numeric', 'Int'],
    visibleCol: [0, 0, 0], isFormula: [false, false, false], formula: ['', '', ''],
    widgetOptions: ['{"numMode":"currency","decimals":2}', '{"numMode":"currency","currency":"GBP","decimals":2}', ''] },
};
const listeners = [];
globalThis.window = globalThis.self = globalThis;
globalThis.top = {};
globalThis.location = { search: '?culture=it-IT&currency=USD' };
globalThis.grist = {
  ready: () => setTimeout(() => listeners.forEach((f) => f({ settings: { accessLevel: 'full' } })), 5),
  on: (evt, fn) => { if (evt === 'message') listeners.push(fn); },
  docApi: {
    listTables: async () => ['Payments'],
    fetchTable: async (name) => {
      if (name === '_grist_DocInfo') { if (!readable) throw new Error('no access'); return { id: [1], documentSettings: [settings] }; }
      return meta[name] || { id: [1], Amount: [12345.5], Fee: [2], Pieces: [3] };
    },
  },
};

const { localCurrency, currencyOf } = await import(R('src/grist/currency.js'));
const u = await import(R('src/util.js'));
const bridge = await import(R('src/grist/bridge.js'));
const { GristProvider, adaptTemplateToTable, adaptConfigToTable } = await import(R('src/data/provider.js'));
const { TEMPLATES } = await import(R('src/data/templates/index.js'));
const { DEFAULT_SITE } = await import(R('src/data/default-site.js'));

// ---- the country's currency ----
eq('by the country of the locale', ['it-IT', 'de-DE', 'de-CH', 'en-US', 'en-GB', 'fr-CA', 'es-MX', 'pt-BR', 'bn-BD', 'da-DK', 'en-AG', 'fr-SN'].map(localCurrency),
  ['EUR', 'EUR', 'CHF', 'USD', 'GBP', 'CAD', 'MXN', 'BRL', 'BDT', 'DKK', 'XCD', 'XOF']);
eq('the same as Grist, also where a country has changed its currency', localCurrency('hr-HR'), 'HRK');
eq('no country, no answer', ['en', '', null, 'xx-YY', 'EUR'].map(localCurrency), [null, null, null, null, null]);
eq('a currency that was picked wins', currencyOf('{"locale":"it-IT","currency":"CHF"}'), 'CHF');
eq('"Local currency" is saved as nothing', [currencyOf('{"locale":"it-IT"}'), currencyOf('{"locale":"it-IT","currency":null}')], ['EUR', 'EUR']);
eq('settings that say nothing', [currencyOf(''), currencyOf(null), currencyOf('{}'), currencyOf('{"locale":"it-IT","currency":"euros"}')], [null, null, null, null]);

// ---- the amounts of a document ----
eq('the fake host connects', await bridge.connect(500), true);
const amounts = async (search, saved, canRead = true) => {
  globalThis.location.search = search; settings = saved; readable = canRead;
  u.setLocale(null);
  const p = await new GristProvider().init();
  await p.prime(['Payments']);
  const row = p.records('Payments')[0];
  return p.columns('Payments').map((c) => plain(u.formatCellValue(row[c.id], c)));
};
const IT = '?culture=it-IT&currency=USD';
eq('an Italian document with "Local currency": euros, though the address says USD', await amounts(IT, '{"locale":"it-IT"}'), ['12.345,50 €', '2,00 £', '3']);
eq('dollars picked in an Italian document stay dollars', await amounts(IT, '{"locale":"it-IT","currency":"USD"}'), ['12.345,50 USD', '2,00 £', '3']);
eq('another currency picked', await amounts('?culture=it-IT&currency=CHF', '{"locale":"it-IT","currency":"CHF"}'), ['12.345,50 CHF', '2,00 £', '3']);
eq('an American document stays as it was', await amounts('?culture=en-US&currency=USD', '{"locale":"en-US"}'), ['$12,345.50', '£2.00', '3']);
eq('settings this reader may not see: the address counts, as before', await amounts('?culture=de-DE&currency=EUR', null, false), ['12.345,50 €', '2,00 £', '3']);
eq('settings that are not JSON do no harm', await amounts('?culture=de-DE&currency=EUR', '{"locale'), ['12.345,50 €', '2,00 £', '3']);

// ---- what the widget prices by itself ----
const { all } = await import(R('tests/page.mjs'));
const { newBlock } = await import(R('src/builder/new-block.js'));
const { renderInvoice } = await import(R('src/render/invoice.js'));
const signs = (config) => JSON.stringify(config).match(/"(?:currency|prefix)":"[^"]*"/g)?.filter((s) => !/:""/.test(s)) || [];
const provider = { defaultTable: () => 'Payments', tables: () => [{ id: 'Payments' }], columns: () => [{ id: 'Amount', type: 'Numeric' }] };
const ours = [...TEMPLATES.map((t) => t.config), DEFAULT_SITE];
const put = () => ours.map((c) => [adaptTemplateToTable(c, provider), adaptConfigToTable(c, provider)]);
u.setLocale('it-IT', 'EUR');
eq('a ready-made design has the sign of the document', [...new Set(signs(put()))].sort(), ['"currency":"€"', '"prefix":"€"']);
eq('and the design itself is not changed', signs(ours).every((s) => s.endsWith('"$"')), true);
eq('the sign', u.currencySign(), '€');
const bill = (currency) => {
  const p = { ...provider, columns: () => [{ id: 'No', type: 'Text' }, { id: 'Amount', type: 'Numeric' }], records: () => [{ id: 1, No: 'R-1', Amount: 20 }] };
  const block = newBlock('invoice', { table: 'Payments', provider: p });
  block.config.terms = '';   // drawing it needs a real page
  if (currency !== undefined) block.config.currency = currency;
  return [block.config.currency, [...new Set(plain(all(renderInvoice(block, { provider: p, config: {}, edit: null })).map((n) => n.textContent).join(' ')).match(/20,00 ?\S/g))]];
};
eq('a new invoice bills in it', bill(), ['€', ['20,00 €']]);
eq('and so does one whose symbol was left empty', bill(''), ['', ['20,00 €']]);
eq('a symbol somebody typed stays', bill('$'), ['$', ['20,00 $']]);
u.setLocale('en-US', 'USD');
eq('in dollars nothing changes', [...new Set(signs(put()))].sort(), ['"currency":"$"', '"prefix":"$"']);
u.setLocale('en-US', null);
eq('outside Grist it is a dollar, as before', u.currencySign(), '$');
u.setLocale('de-CH', 'CHF');
eq('a currency without a sign of its own', u.currencySign(), 'CHF');
eq('in front of a number it has a space after it', [...new Set(signs(put()))].sort(), ['"currency":"CHF"', '"prefix":"CHF\u00a0"']);

console.log(`currency: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
