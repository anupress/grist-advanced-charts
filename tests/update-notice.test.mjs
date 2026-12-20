// The notice after a release: shown once, to people whose document already had a design.
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join, resolve } from 'node:path';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fake = (tag) => ({ tagName: tag.toUpperCase(), style: {}, dataset: {}, setAttribute(k, v) { this[k] = v; }, append() {}, addEventListener() {} });
globalThis.document = { createElement: fake, createTextNode: (t) => ({ nodeType: 3, textContent: t }) };
const { isNewer, updateToAnnounce, markSeen, SEEN_KEY } = await import(pathToFileURL(join(ROOT, 'src/update-notice.js')).href);

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const store = (seen) => { const m = new Map(seen ? [[SEEN_KEY, seen]] : []); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const ask = (s, version = '3.19.0', hadDesign = true) => updateToAnnounce({ version, hadDesign, storage: s });

ok(isNewer('3.19.0', '3.18.0') && isNewer('3.10.0', '3.9.2') && isNewer('4.0.0', '3.99.99'), 'later releases are newer');
ok(!isNewer('3.18.0', '3.18.0') && !isNewer('3.9.2', '3.10.0'), 'same or earlier releases are not');

let s = store('3.18.0');
ok(ask(s) === '3.19.0', 'an earlier version was seen: announce');
ok(ask(s) === '3.19.0', 'and again until it is closed');
markSeen('3.19.0', s);
ok(ask(s) === null, 'closed: not again');
ok(ask(s, '3.20.0') === '3.20.0', 'the next release is announced');
ok(ask(store('3.20.0'), '3.19.0') === null, 'an older build than the one seen says nothing');

s = store();
ok(ask(s, '3.19.0', true) === '3.19.0', 'never told, document has a design: announce');
s = store();
ok(ask(s, '3.19.0', false) === null && s.getItem(SEEN_KEY) === '3.19.0', 'new install: silent, and remembered');
ok(ask(s, '3.19.0', true) === null, 'so its own design is not an update later');

ok(ask(store('3.18.0'), 'dev') === null, 'the unbuilt source announces nothing');
const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
ok(ask(blocked) === null, 'storage refused: say nothing, it could never be closed');
ok(ask({ getItem: () => null, setItem() { throw new Error('full'); } }, '3.19.0', false) === null, 'a failed write is not an error');

console.log(`update-notice: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
