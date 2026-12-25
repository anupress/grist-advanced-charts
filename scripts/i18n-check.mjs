// Lists every message the widget shows and checks each translation against it.
//
//   node scripts/i18n-check.mjs            report, per language: missing, empty and unused entries
//   node scripts/i18n-check.mjs --write    also add every missing message to each dictionary with
//                                          an empty value (shown in English until filled in) and
//                                          drop entries nothing uses any more
//
// Interface messages are the English strings passed to tr() and trn() in src/; template messages
// are the visible text of every industry template and of the demo site (i18n.js decides which
// fields count). The English text is the key, so English itself needs no dictionary.
//
// Exits non-zero when a dictionary holds a message nothing uses or a placeholder the English does
// not have, so CI can catch a translation left behind by an edited English string.

import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = resolve(ROOT, 'src');
const I18N = resolve(SRC, 'i18n');
const WRITE = process.argv.includes('--write');

// ---- interface messages: the literal arguments of tr( and trn( ------------------------------
const STR = String.raw`'((?:[^'\\\n]|\\.)*)'`;
const TR = new RegExp(String.raw`\btr\(\s*` + STR, 'g');
const TRN = new RegExp(String.raw`\btrn\(\s*` + STR + String.raw`\s*,\s*` + STR, 'g');
const unescape = (s) => s.replace(/\\(.)/g, (m, c) => (c === 'n' ? '\n' : c));

function jsFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = resolve(dir, d.name);
    return d.isDirectory() ? jsFiles(p) : d.name.endsWith('.js') && p !== resolve(SRC, 'i18n.js') ? [p] : [];
  });
}

export function interfaceMessages() {
  const singles = new Map();   // message -> first file using it
  const plurals = new Map();   // other -> one
  for (const f of jsFiles(SRC)) {
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(TR)) { const k = unescape(m[1]); if (!singles.has(k)) singles.set(k, relative(ROOT, f)); }
    for (const m of src.matchAll(TRN)) plurals.set(unescape(m[2]), unescape(m[1]));
  }
  return { singles, plurals };
}

// ---- template messages ------------------------------------------------------------------------
export async function templateMessages() {
  globalThis.location = { search: '?language=en' };   // read the templates in English
  const i18n = await import(pathToFileURL(resolve(SRC, 'i18n.js')).href);
  i18n.setLanguage('en');
  const { TEMPLATES } = await import(pathToFileURL(resolve(SRC, 'data/templates/index.js')).href);
  const out = new Set();
  for (const t of TEMPLATES) i18n.mapTemplateText(t, (s) => { if (/\p{L}{2}/u.test(s.replace(/%\w+/g, '')) && !/^(https?:|data:)/.test(s)) out.add(s); return s; });
  return out;
}

// ---- compare ----------------------------------------------------------------------------------
const holes = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join(' ');

function check(lang, file, wanted, englishOf) {
  const path = resolve(I18N, file);
  let dict = {};
  try { dict = JSON.parse(readFileSync(path, 'utf8')); } catch { /* a new language */ }
  const missing = [], empty = [], unused = [], badHoles = [];
  for (const [k, shape] of wanted) {
    if (!(k in dict)) { missing.push(k); continue; }
    const v = dict[k];
    const forms = shape === 'plural' ? (v && typeof v === 'object' ? Object.values(v) : []) : [v];
    if (!forms.length || forms.some((x) => typeof x !== 'string' || x === '')) { empty.push(k); continue; }
    const want = holes(englishOf(k));
    for (const x of forms) {
      const have = holes(x);
      // a singular form may drop {count} ("Une table" for one table)
      if (have !== want && !(shape === 'plural' && have === want.replace(/\{count\} ?/, '').trim())) { badHoles.push(k); break; }
    }
  }
  for (const k of Object.keys(dict)) if (!wanted.has(k)) unused.push(k);

  console.log(`${file}: ${wanted.size - missing.length - empty.length}/${wanted.size} translated`
    + (missing.length ? `, ${missing.length} missing` : '') + (empty.length ? `, ${empty.length} empty` : '')
    + (unused.length ? `, ${unused.length} unused` : '') + (badHoles.length ? `, ${badHoles.length} with wrong placeholders` : ''));
  for (const k of unused) console.log(`  unused: ${JSON.stringify(k).slice(0, 100)}`);
  for (const k of badHoles) console.log(`  placeholders differ: ${JSON.stringify(k).slice(0, 100)}`);

  if (WRITE) {
    const next = {};
    for (const [k, shape] of wanted) next[k] = k in dict ? dict[k] : (shape === 'plural' ? { one: '', other: '' } : '');
    writeFileSync(path, JSON.stringify(next, null, 2) + '\n');
  }
  return unused.length + badHoles.length;
}

const { singles, plurals } = interfaceMessages();
const ui = new Map([...singles.keys()].map((k) => [k, 'single']));
for (const k of plurals.keys()) ui.set(k, 'plural');
const tpl = new Map([...(await templateMessages())].map((k) => [k, 'single']));

const langs = readdirSync(I18N).filter((f) => /^[a-z]{2,3}\.json$/.test(f)).map((f) => f.slice(0, -5));
let problems = 0;
// A dictionary nobody can load, or a language listed without its files, is a mistake either way.
const { LANGUAGES } = await import(pathToFileURL(resolve(SRC, 'i18n.js')).href);
for (const l of langs) if (!LANGUAGES.includes(l)) { console.log(`${l}.json exists but '${l}' is not in LANGUAGES (src/i18n.js)`); problems++; }
for (const l of LANGUAGES) if (l !== 'en' && !langs.includes(l)) { console.log(`'${l}' is in LANGUAGES but src/i18n/${l}.json is missing`); problems++; }
console.log(`${ui.size} interface messages (${plurals.size} with plurals), ${tpl.size} template messages\n`);
for (const lang of langs) {
  problems += check(lang, `${lang}.json`, ui, (k) => k);
  problems += check(lang, `${lang}.templates.json`, tpl, (k) => k);
}
process.exit(problems && !WRITE ? 1 : 0);
