// Interface language: detection, fallback to English, placeholders, plurals, and that every
// dictionary only uses keys English has, with the same placeholders.
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve as _resolve } from 'node:path';
import { readFileSync, readdirSync } from 'node:fs';

const ROOT = _resolve(dirname(fileURLToPath(import.meta.url)), '..');
const i = await import(pathToFileURL(_resolve(ROOT, 'src/i18n.js')).href);

let pass = 0, fail = 0;
const eq = (n, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) pass++; else { fail++; console.log(`  FAIL ${n}\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`); } };

function detect(search, languages = []) {
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  globalThis.location = { search };
  Object.defineProperty(globalThis, 'navigator', { value: { languages, language: languages[0] }, configurable: true });
  i.setLanguage(null);
  const l = i.uiLanguage();
  delete globalThis.location;
  if (saved) Object.defineProperty(globalThis, 'navigator', saved); else delete globalThis.navigator;
  return l;
}

// ---- detection order: ?language= (Grist UI), then ?culture= (document), then the browser
eq('language param', detect('?language=fr&culture=en-US'), 'fr');
eq('language with region', detect('?language=fr-CA'), 'fr');
eq('culture when no language', detect('?culture=fr-FR'), 'fr');
eq('culture with underscore', detect('?culture=fr_BE'), 'fr');
eq('unsupported language → culture', detect('?language=xx&culture=fr-FR'), 'fr');
eq('browser languages', detect('', ['de-DE', 'fr-FR']), 'fr');
eq('nothing supported → en', detect('?language=de&culture=de-DE', ['de']), 'en');
eq('nothing at all → en', detect(''), 'en');

// ---- lookup, fallback, placeholders
i.setLanguage('fr');
eq('fr message', i.t('error.unknown'), 'erreur inconnue');
eq('placeholder', i.t('refresh.failed', { error: 'boom' }), 'Impossible d’actualiser — boom');
eq('nested message', i.t('access.canStillPrint', { help: 'X.' }), 'X. Vous pouvez quand même imprimer la mise en page.');
eq('unknown key shows itself', i.t('no.such.key'), 'no.such.key');
eq('unfilled placeholder kept', i.t('refresh.failed'), 'Impossible d’actualiser — {error}');
// French: 0 and 1 are singular
eq('fr plural 0', i.t('refresh.done', { count: 0 }), '0 table rechargée depuis votre document');
eq('fr plural 1', i.t('refresh.done', { count: 1 }), '1 table rechargée depuis votre document');
eq('fr plural 3', i.t('refresh.done', { count: 3 }), '3 tables rechargées depuis votre document');

i.setLanguage('en');
eq('en plural 1', i.t('refresh.done', { count: 1 }), 'Refreshed 1 table from your document');
eq('en plural 0', i.t('refresh.done', { count: 0 }), 'Refreshed 0 tables from your document');
eq('setLanguage unsupported → en', (i.setLanguage('zz'), i.uiLanguage()), 'en');

// ---- a key missing from a translation falls back to English
i.DICTIONARIES.en['test.onlyEnglish'] = 'Only in English';
i.setLanguage('fr');
eq('missing fr → en', i.t('test.onlyEnglish'), 'Only in English');
delete i.DICTIONARIES.en['test.onlyEnglish'];

// ---- dictionaries agree with English
const en = i.DICTIONARIES.en;
const baseKey = (k) => k.replace(/_(zero|one|two|few|many|other)$/, '');
const enBase = new Set(Object.keys(en).map(baseKey));
const holes = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join(',');
for (const [lang, dict] of Object.entries(i.DICTIONARIES)) {
  if (lang === 'en') continue;
  for (const [k, v] of Object.entries(dict)) {
    eq(`${lang}: key ${k} exists in en`, enBase.has(baseKey(k)), true);
    const ref = en[k] ?? en[`${baseKey(k)}_other`] ?? en[baseKey(k)];
    if (ref !== undefined) eq(`${lang}: placeholders of ${k}`, holes(v), holes(ref));
  }
}

// ---- every t('key') in src/ exists in English
function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => d.isDirectory() ? walk(_resolve(dir, d.name)) : d.name.endsWith('.js') ? [_resolve(dir, d.name)] : []);
}
for (const f of walk(_resolve(ROOT, 'src'))) {
  for (const m of readFileSync(f, 'utf8').matchAll(/\bt\('([\w.]+)'/g)) {
    eq(`used key ${m[1]} (${f.slice(ROOT.length + 1)})`, enBase.has(m[1]), true);
  }
}

console.log(`i18n: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
