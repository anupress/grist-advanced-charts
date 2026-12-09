// Interface language. Separate from the number/date locale in util.js on purpose: a French reader
// can open a document whose numbers are written the US way, and the reverse.
//
// No library, for the same reason the widget has no runtime dependencies. The English text in the
// code is the key (gettext style), so the code reads as it always did and English needs no
// dictionary:
//
//   tr('Add chart')                                  → "Ajouter un graphique"
//   tr('Edit the data in {table}', { table })        → {placeholders} filled from the second argument
//   trn('{count} row updated', '{count} rows updated', n)  → plural form for n; {count} is n
//
// A translation is looked up in src/i18n/<lang>.json; a message missing there is shown in English.
// A plural entry is an object of Intl.PluralRules categories: { "one": "…", "other": "…" } (German
// and French need only those two; other languages add "few", "many"…), keyed by the English plural.
//
// The industry templates are content, not code: localizeTemplate() swaps their visible text (titles,
// labels, prose — never table or column names) from src/i18n/<lang>.templates.json.
//
// `npm run i18n` (scripts/i18n-check.mjs) lists every message the code and templates use and
// reports what each language is missing.
//
// Which language: Grist's ?language= (the reader's Grist interface language), then the language of
// Grist's ?culture= (the document locale), then the browser. Anything without a dictionary is English.
//
// JSON modules (import attributes) need Chrome/Edge 123+, Firefox 138+ or Safari 17.2+ when src/
// runs unbundled; the production build inlines them, so dist/ has no such requirement.

import fr from './i18n/fr.json' with { type: 'json' };
import frTemplates from './i18n/fr.templates.json' with { type: 'json' };
import de from './i18n/de.json' with { type: 'json' };
import deTemplates from './i18n/de.templates.json' with { type: 'json' };

export const DEFAULT_LANG = 'en';
export const DICTIONARIES = { en: {}, fr, de };
export const TEMPLATE_DICTIONARIES = { en: {}, fr: frTemplates, de: deTemplates };

let LANG = null;

/** The base language code ("fr" for "fr-FR" or "fr_CA") if there is a dictionary for it, else null. */
function supported(code) {
  if (!code) return null;
  const base = String(code).trim().toLowerCase().replace(/_/g, '-').split('-')[0];
  return Object.prototype.hasOwnProperty.call(DICTIONARIES, base) ? base : null;
}

export function uiLanguage() {
  if (LANG) return LANG;
  let params = null;
  try { params = new URLSearchParams(globalThis.location?.search || ''); } catch {}
  // The browser's languages only in a browser: Node (the tests, the i18n script) has a navigator too,
  // and following the developer's system locale there would make the suite pass or fail by machine.
  const nav = globalThis.process?.versions?.node ? null : globalThis.navigator;
  const candidates = [
    params?.get('language'),
    params?.get('culture'),
    ...(nav?.languages || []),
    nav?.language,
  ];
  for (const c of candidates) { const l = supported(c); if (l) return (LANG = l); }
  return (LANG = DEFAULT_LANG);
}

/** For the tests, and for a page that learns its language after loading. null re-detects. */
export function setLanguage(lang) { LANG = lang == null ? null : (supported(lang) || DEFAULT_LANG); }

const own = (o, k) => o != null && Object.prototype.hasOwnProperty.call(o, k);

function fill(msg, vars) {
  return String(msg).replace(/\{(\w+)\}/g, (m, name) => (own(vars, name) ? String(vars[name]) : m));
}

/** `text` (the English message) in the interface language, with {placeholders} filled from `vars`. */
export function tr(text, vars) {
  const d = DICTIONARIES[uiLanguage()];
  const msg = own(d, text) && typeof d[text] === 'string' && d[text] !== '' ? d[text] : text;
  return vars ? fill(msg, vars) : msg;
}

/** The singular or plural message for `count`; {count} and any other {placeholders} are filled. */
export function trn(one, other, count, vars = {}) {
  const lang = uiLanguage();
  const d = DICTIONARIES[lang];
  const all = { count, ...vars };
  const entry = own(d, other) ? d[other] : null;
  if (entry && typeof entry === 'object') {
    const msg = entry[pluralCategory(lang, count)] || entry.other;
    if (msg) return fill(msg, all);
  }
  return fill(pluralCategory('en', count) === 'one' ? one : other, all);
}

// CLDR plural category for `count` in `lang`: "one", "other", and in some languages "zero", "two",
// "few", "many". French puts 0 and 1 in "one" ("0 ligne"), English and German only 1.
function pluralCategory(lang, count) {
  try { return new Intl.PluralRules(lang).select(count); } catch { return count === 1 ? 'one' : 'other'; }
}

// Fields of a template config that hold text a reader sees. Everything else (ids, table and column
// names, chart types, colours, code) is left alone, so a translation can never rename a column.
export const TEMPLATE_TEXT_KEYS = new Set([
  'title', 'label', 'features', 'subtitle', 'html', 'heading', 'name', 'q', 'a', 'description', 'date',
  'price', 'period', 'buttonLabel', 'quote', 'caption', 'text', 'tagline', 'slogan', 'alt',
  'expiredText', 'documentTitle', 'singleLineLabel', 'terms', 'taxLabel', 'taxIdLabel',
  'referenceLabel', 'totalLabel', 'paymentDetailsLabel', 'paymentDetails', 'thanksText', 'suffix',
]);

/** Visit every translatable string of a template: fn(text) returns its replacement. */
export function mapTemplateText(value, fn, key = null) {
  if (typeof value === 'string') return TEMPLATE_TEXT_KEYS.has(key) ? fn(value) : value;
  if (Array.isArray(value)) return value.map((v) => mapTemplateText(v, fn, key));
  if (value && typeof value === 'object') {
    if (value.type === 'embed') return value;   // the author's own HTML/CSS/JS: code, not copy
    if (key === 'requested' || key === 'mappings') return value;   // a nested widget's column contract
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = mapTemplateText(v, fn, k);
    return out;
  }
  return value;
}

/** A copy of a template with its visible text in the interface language. */
export function localizeTemplate(template) {
  const d = TEMPLATE_DICTIONARIES[uiLanguage()];
  if (!d || !Object.keys(d).length) return template;
  return mapTemplateText(template, (s) => (own(d, s) && typeof d[s] === 'string' && d[s] !== '' ? d[s] : s));
}
