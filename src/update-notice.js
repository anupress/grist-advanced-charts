// A release reaches every widget by itself, so the first load after one says so, once, with a link to
// what changed. Only in a real document that already had a design, and only to someone who can edit:
// a new install has nothing to compare with, and a viewer has nothing to do about it.
//
// What each person has already been told is kept in their own browser, not in the document, so
// closing the notice writes nothing there.

import { el } from './util.js';
import { tr } from './i18n.js';
import { icon } from './assets/icons.js';
import { WHATS_NEW_URL, VERSION } from './version.js';

export const SEEN_KEY = 'apSeenVersion';

const isRelease = (v) => /^\d+\.\d+\.\d+/.test(v);

/** True when a is a later release than b ("3.19.0" is later than "3.9.2"). */
export function isNewer(a, b) {
  const x = String(a).split('.').map((n) => parseInt(n, 10));
  const y = String(b).split('.').map((n) => parseInt(n, 10));
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

export function markSeen(version, storage) {
  try { storage.setItem(SEEN_KEY, version); } catch { /* storage refused: the notice comes back */ }
}

/**
 * The version to announce on this load, or null. `hadDesign` is whether the document already held a
 * design. When there is nothing to say to a new person, the version is remembered for next time.
 */
export function updateToAnnounce({ version, hadDesign, storage }) {
  if (!isRelease(version)) return null; // 'dev': the unbuilt source
  let seen;
  try { seen = storage.getItem(SEEN_KEY); } catch { return null; } // no storage: it could never be closed
  if (seen && isRelease(seen)) return isNewer(version, seen) ? version : null;
  if (hadDesign) return version;
  markSeen(version, storage);
  return null;
}

export function announceUpdate({ hadDesign, version = VERSION }) {
  let storage;
  try { storage = window.localStorage; } catch { return; }
  if (!updateToAnnounce({ version, hadDesign, storage })) return;

  const close = () => {
    markSeen(version, storage);
    setTimeout(() => box.remove(), 0); // after the click, so a link still opens
  };
  const box = el('div', { class: 'ap-update', role: 'status' }, [
    el('span', { text: tr('Advanced Charts was updated to {version} automatically.', { version }) }),
    el('a', { href: WHATS_NEW_URL, target: '_blank', rel: 'noopener noreferrer', text: tr('What changed'), onClick: close }),
    el('button', { class: 'ap-update__close', type: 'button', 'aria-label': tr('Close'), onClick: close }, [icon('close')]),
  ]);
  document.body.append(box);
}
