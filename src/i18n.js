// Interface language. Separate from the number/date locale in util.js on purpose: a French reader
// can open a document whose numbers are written the US way, and the reverse.
//
// No library, for the same reason the widget has no runtime dependencies. A message is looked up by
// key in the active language, then in English; a key missing from both is shown as itself, so a
// forgotten string is visible rather than blank. Placeholders are written {name}. A message that
// depends on a count has `_one` / `_other` (and `_few`, `_many`… where the language needs them)
// variants, picked by Intl.PluralRules — the same convention i18next and Weblate use, so the
// dictionaries can later be handed to translators as they are.
//
// Which language: Grist's ?language= (the reader's Grist interface language), then the language of
// Grist's ?culture= (the document locale), then the browser. Anything without a dictionary falls
// back to English.

import en from './i18n/en.js';
import fr from './i18n/fr.js';

export const DICTIONARIES = { en, fr };
export const DEFAULT_LANG = 'en';

let LANG = null;

/** The base language code ("fr" for "fr-FR" or "fr_CA") if a dictionary exists for it, else null. */
function supported(code) {
  if (!code) return null;
  const base = String(code).trim().toLowerCase().replace(/_/g, '-').split('-')[0];
  return Object.prototype.hasOwnProperty.call(DICTIONARIES, base) ? base : null;
}

export function uiLanguage() {
  if (LANG) return LANG;
  let params = null;
  try { params = new URLSearchParams(globalThis.location?.search || ''); } catch {}
  const candidates = [
    params?.get('language'),
    params?.get('culture'),
    ...(globalThis.navigator?.languages || []),
    globalThis.navigator?.language,
  ];
  for (const c of candidates) { const l = supported(c); if (l) return (LANG = l); }
  return (LANG = DEFAULT_LANG);
}

/** For the tests, and for a page that learns its language after loading. null re-detects. */
export function setLanguage(lang) { LANG = lang == null ? null : (supported(lang) || DEFAULT_LANG); }

function lookup(lang, key) {
  const d = DICTIONARIES[lang];
  return d && Object.prototype.hasOwnProperty.call(d, key) ? d[key] : undefined;
}

function pluralKey(lang, key, count) {
  let cat = 'other';
  try { cat = new Intl.PluralRules(lang).select(count); } catch {}
  return lookup(lang, `${key}_${cat}`) ?? lookup(lang, `${key}_other`);
}

/**
 * The message `key` in the interface language, with {placeholders} filled from `vars`.
 * Pass `vars.count` (a number) to choose a plural form.
 */
export function t(key, vars = {}) {
  const lang = uiLanguage();
  const counted = typeof vars.count === 'number';
  let msg;
  for (const l of lang === DEFAULT_LANG ? [lang] : [lang, DEFAULT_LANG]) {
    msg = counted ? (pluralKey(l, key, vars.count) ?? lookup(l, key)) : lookup(l, key);
    if (msg !== undefined) break;
  }
  if (msg === undefined) msg = key;
  return String(msg).replace(/\{(\w+)\}/g, (m, name) => (name in vars ? String(vars[name]) : m));
}
