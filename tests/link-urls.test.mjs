// Links written in the shared config: el() keeps ordinary addresses and drops any that could run code.
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join, resolve } from 'node:path';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fake = (tag) => ({ tagName: tag.toUpperCase(), style: {}, dataset: {}, setAttribute(k, v) { this[k] = v; }, append() {}, addEventListener() {} });
globalThis.document = { createElement: fake, createTextNode: (t) => ({ nodeType: 3, textContent: t }) };
const { el } = await import(pathToFileURL(join(ROOT, 'src/util.js')).href);

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
for (const u of ['https://example.com/a?b=c:d', 'http://example.com', 'mailto:a@example.com', 'tel:+33100000000',
  '#', '/page', 'docs/guide.html', 'notes/2026: review', '//example.com']) ok(el('a', { href: u }).href === u, `kept: ${u}`);
for (const u of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' \u0001javascript:alert(1)', 'java\tscript:alert(1)', 'java\nscript:alert(1)',
  'data:text/html,<script>alert(1)</script>', 'vbscript:x', 'blob:https://example.com/x', 'file:///etc/hosts']) ok(el('a', { href: u }).href === undefined, `dropped: ${JSON.stringify(u)}`);

// Where a link opens: a new tab, or this browser tab, but never the widget's own frame.
const { linkTarget } = await import(pathToFileURL(join(ROOT, 'src/util.js')).href);
const at = (url, newTab, want) => ok(linkTarget(url, newTab) === want, `${url} ${newTab}: ${linkTarget(url, newTab)}, not ${want}`);
for (const u of ['https://example.com', ' HTTP://example.com', '//example.com']) { at(u, true, '_blank'); at(u, false, '_top'); at(u, undefined, '_top'); }
for (const u of ['#', '', undefined, 'mailto:a@example.com', 'tel:+33100000000', 'docs/guide.html']) at(u, false, null);

console.log(`link-urls: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
