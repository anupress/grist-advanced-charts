// Interface language: detection, English fallback, placeholders, plurals through Intl.PluralRules,
// template localisation, and that every dictionary matches the messages the code uses.
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve as _resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = _resolve(dirname(fileURLToPath(import.meta.url)), '..');
const i = await import(pathToFileURL(_resolve(ROOT, 'src/i18n.js')).href);
import { readFileSync as _read } from 'node:fs';
const dict = (f) => JSON.parse(_read(_resolve(ROOT, 'src/i18n', f), 'utf8'));
for (const l of i.LANGUAGES.filter((x) => x !== 'en')) i.registerLanguage(l, dict(l + '.json'), dict(l + '.templates.json'));

let pass = 0, fail = 0;
const eq = (n, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) pass++; else { fail++; console.log(`  FAIL ${n}\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`); } };

function detect(search, languages = []) {
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  globalThis.location = { search };
  Object.defineProperty(globalThis, 'navigator', { value: { languages, language: languages[0] }, configurable: true });
  const proc = globalThis.process; globalThis.process = undefined;   // as in a browser
  i.setLanguage(null);
  const l = i.uiLanguage();
  globalThis.process = proc;
  delete globalThis.location;
  if (saved) Object.defineProperty(globalThis, 'navigator', saved); else delete globalThis.navigator;
  return l;
}

// ---- detection order: ?language= (Grist UI), then ?culture= (document), then the browser
eq('language param', detect('?language=fr&culture=en-US'), 'fr');
eq('language with region', detect('?language=de-AT'), 'de');
eq('culture when no language', detect('?culture=fr-FR'), 'fr');
eq('culture with underscore', detect('?culture=de_CH'), 'de');
eq('unsupported language → culture', detect('?language=xx&culture=fr-FR'), 'fr');
eq('browser languages', detect('', ['es-ES', 'de-DE']), 'de');
eq('nothing supported → en', detect('?language=es&culture=es-ES', ['es']), 'en');
eq('nothing at all → en', detect(''), 'en');
eq('english asked → en', detect('?language=en&culture=fr-FR'), 'en');

// ---- outside a browser the system locale is ignored, so the suite runs the same on every machine
{
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: { languages: ['fr-FR'], language: 'fr-FR' }, configurable: true });
  i.setLanguage(null);
  eq('node ignores navigator', i.uiLanguage(), 'en');
  if (saved) Object.defineProperty(globalThis, 'navigator', saved); else delete globalThis.navigator;
}

// ---- tr: English is the key
i.setLanguage('en');
eq('en is the text', i.tr('Add chart'), 'Add chart');
eq('en placeholder', i.tr('Edit the data in {table}', { table: 'Sales' }), 'Edit the data in Sales');
i.setLanguage('fr');
eq('fr', i.tr('Add chart'), 'Ajouter le graphique');
eq('fr placeholder', i.tr('Edit the data in {table}', { table: 'Ventes' }), 'Modifier les données de Ventes');
eq('missing → English', i.tr('A sentence nobody translated'), 'A sentence nobody translated');
eq('unfilled placeholder kept', i.tr('Could not refresh — {error}'), 'Impossible d’actualiser — {error}');
i.setLanguage('de');
eq('de', i.tr('Add chart'), 'Diagramm hinzufügen');

// ---- trn: the category comes from Intl.PluralRules
i.setLanguage('en');
eq('en 0', i.trn('{count} row', '{count} rows', 0), '0 rows');
eq('en 1', i.trn('{count} row', '{count} rows', 1), '1 row');
eq('en 2', i.trn('{count} row', '{count} rows', 2), '2 rows');
i.setLanguage('fr');   // CLDR: 0 and 1 are "one" in French
eq('fr 0', i.trn('{count} row', '{count} rows', 0), '0 ligne');
eq('fr 1', i.trn('{count} row', '{count} rows', 1), '1 ligne');
eq('fr 2', i.trn('{count} row', '{count} rows', 2), '2 lignes');
eq('fr extra vars', i.trn('{count} unsaved change · {scope}', '{count} unsaved changes · {scope}', 3, { scope: 'X' }), '3 modifications non enregistrées · X');
i.setLanguage('de');
eq('de 0', i.trn('{count} row', '{count} rows', 0), '0 Zeilen');
eq('de 1', i.trn('{count} row', '{count} rows', 1), '1 Zeile');
eq('untranslated plural → English rules', i.trn('{count} thing', '{count} things', 1), '1 thing');

// ---- a language needing more categories: the dictionary's "few" is used when Intl says so
i.DICTIONARIES.fr['{count} test items'] = { one: 'un', few: 'quelques', other: 'beaucoup' };
const realPR = Intl.PluralRules;
Intl.PluralRules = class { select(n) { return n > 1 && n < 5 ? 'few' : n === 1 ? 'one' : 'other'; } };
i.setLanguage('fr');
eq('few category', i.trn('{count} test item', '{count} test items', 3), 'quelques');
eq('other category', i.trn('{count} test item', '{count} test items', 9), 'beaucoup');
Intl.PluralRules = realPR;
delete i.DICTIONARIES.fr['{count} test items'];

// ---- templates: visible text only, never table or column names
const tpl = { name: 'Legal', config: { tabs: [{ title: 'Overview', blocks: [
  { type: 'stat', config: { table: 'Overview', label: 'Overview', column: 'Overview' } },
  { type: 'embed', config: { html: 'Overview' } },
  { type: 'widget', config: { title: 'Overview', mappings: { Overview: 'Overview' }, requested: { columns: [{ name: 'Overview', title: 'Overview' }] } } },
] }] } };
i.TEMPLATE_DICTIONARIES.fr.Overview = 'Vue d’ensemble';
i.setLanguage('fr');
const loc = i.localizeTemplate(tpl);
eq('title translated', loc.config.tabs[0].title, 'Vue d’ensemble');
eq('label translated', loc.config.tabs[0].blocks[0].config.label, 'Vue d’ensemble');
eq('table name kept', loc.config.tabs[0].blocks[0].config.table, 'Overview');
eq('column name kept', loc.config.tabs[0].blocks[0].config.column, 'Overview');
eq('embed code kept', loc.config.tabs[0].blocks[1].config.html, 'Overview');
eq('widget title translated', loc.config.tabs[0].blocks[2].config.title, 'Vue d’ensemble');
eq('widget column contract kept', loc.config.tabs[0].blocks[2].config.requested.columns[0].name, 'Overview');
eq('original untouched', tpl.config.tabs[0].title, 'Overview');
i.setLanguage('en');
eq('en returns as is', i.localizeTemplate(tpl), tpl);

// ---- loadLanguage: English fetches nothing; a language downloads its two files once; a failure
// leaves the widget in English rather than half-translated
{
  const seen = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => { seen.push(url); return { ok: true, json: async () => ({ Hello: url.includes('templates') ? 'T' : 'Bonjour' }) }; };
  i.setLanguage('en');
  eq('en loads nothing', [await i.loadLanguage(), seen.length], ['en', 0]);
  const savedFr = [i.DICTIONARIES.fr, i.TEMPLATE_DICTIONARIES.fr];
  delete i.DICTIONARIES.fr; delete i.TEMPLATE_DICTIONARIES.fr;
  i.setLanguage('fr');
  eq('fr loads its two files', [await i.loadLanguage(), seen.map((u) => u.replace(/\?.*/, ''))], ['fr', ['src/i18n/fr.json', 'src/i18n/fr.templates.json']]);
  eq('and uses them', i.tr('Hello'), 'Bonjour');
  eq('a second call fetches nothing', [await i.loadLanguage('fr'), seen.length], ['fr', 2]);
  delete i.DICTIONARIES.de; const savedDe = i.TEMPLATE_DICTIONARIES.de;
  globalThis.fetch = async () => ({ ok: false, status: 404 });
  const warn = console.warn; console.warn = () => {};
  i.setLanguage('de');
  eq('a missing file falls back to English', [await i.loadLanguage(), i.uiLanguage(), i.tr('Add chart')], ['en', 'en', 'Add chart']);
  console.warn = warn;
  globalThis.fetch = realFetch;
  i.registerLanguage('fr', ...savedFr);
  i.registerLanguage('de', dict('de.json'), savedDe);
}

// ---- every dictionary matches the code (scripts/i18n-check.mjs: unused entries, placeholders)
const r = spawnSync(process.execPath, [_resolve(ROOT, 'scripts/i18n-check.mjs')], { encoding: 'utf8' });
eq('i18n-check passes', r.status, 0);
if (r.status) console.log(r.stdout + r.stderr);

console.log(`i18n: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
