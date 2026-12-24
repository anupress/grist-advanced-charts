// The page lines on a display that is not at 100% (3.24.3). Chrome and Firefox lay a page out in the
// pixels of the display, so at 125% or 150% a line of 1px is thinner than on paper, a page-long table is
// up to 3 mm shorter on the sheet than in print, and the sheet showed a page too few. It is zoomed back to
// exactly 100% while it is measured (print/measure.js).
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(resolve(ROOT, p), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('  FAIL ' + msg); } };
const eq = (name, got, want) => ok(JSON.stringify(got) === JSON.stringify(want), `${name}\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`);

// A sheet with one table, laid out like a browser does it: a line under every row, cut to whole pixels of
// the display, all of it times the zoom of the sheet.
const LINES = 20, ROW = 30, WIDTH = 700;
let dpr = 1, told = null, vendor = 'Google Inc.', knowsZoom = true, zoomInRects = true, onPage = true;
Object.defineProperty(globalThis, 'navigator', { configurable: true, get: () => ({ vendor }) });
globalThis.window = { get devicePixelRatio() { return told ?? dpr; } };
globalThis.getComputedStyle = () => ({ width: WIDTH + 'px' });

const seen = [];   // what the sheet and the paper looked like whenever something was measured
const view = { scrollTop: 0, clientHeight: 600, scrollHeight: 1000 };
const paper = { parentElement: view, style: { minHeight: '' }, getBoundingClientRect: () => ({ top: 0, bottom: 900, height: 900, width: 800 }) };
const cls = new Set();
// a line of 1px, put on the sheet to see whether it is one
let onSheet = 0;
globalThis.document = { createElement: () => ({ style: {}, append() {}, remove() { onSheet--; }, getBoundingClientRect() { return rect(0, /^1px /.test(this.style.borderTop) ? line() : 0); } }) };
const sheet = {
  appendChild: (n) => { onSheet++; return n; },
  parentElement: paper, style: { zoom: '' },
  classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c) },
  getBoundingClientRect: () => rect(0, 0, WIDTH),
};
const zoomNow = () => (knowsZoom && sheet.style.zoom ? Number(sheet.style.zoom) : 1);
function rect(top, height, width = 0) {
  if (!onPage) return { top: 0, bottom: 0, height: 0, width: 0 };
  const z = zoomInRects ? zoomNow() : 1;
  return { top: top * z, bottom: (top + height) * z, height: height * z, width: width * z };
}
// 1px, in px of the sheet: whole pixels of the display, at least one
const line = () => { const real = dpr * zoomNow(); return Math.max(1, Math.floor(real + 1e-6)) / real; };
const table = {
  getBoundingClientRect() {
    seen.push({ zoomed: sheet.style.zoom !== '', measuring: cls.has('is-measured'), held: paper.style.minHeight });
    return rect(100, LINES * (ROW + line()));
  },
};
const back = () => [sheet.style.zoom, paper.style.minHeight, cls.size + onSheet];

const { measured, rectOf } = await import(pathToFileURL(resolve(ROOT, 'src/print/measure.js')).href);
const heightAt = (scale) => { dpr = scale; seen.length = 0; return +measured(sheet, () => rectOf(table).height).toFixed(6); };
const PAPER = LINES * (ROW + 1);

eq('at 100% the sheet is as high as on paper', heightAt(1), PAPER);
eq('and nothing but the marks is touched for it', seen, [{ zoomed: false, measuring: true, held: '' }]);
dpr = 1.5;
ok(rectOf(table).height < PAPER - 5, 'on a display at 150% the same table is shorter');
for (const scale of [0.5, 0.67, 0.8, 0.9, 1.1, 1.25, 1.5, 1.65, 1.75, 2, 2.25, 2.625, 3]) {
  eq(`measured at ${Math.round(scale * 100)}% it has the height of the paper`, heightAt(scale), PAPER);
  eq('and the sheet is as before', back(), ['', '', 0]);
}
eq('it is zoomed meanwhile, and the paper keeps its height', (heightAt(1.5), seen), [{ zoomed: true, measuring: true, held: '900px' }]);

// The view: page lines that come in above it make the sheet 57px longer.
const scrolled = (scale, from) => { dpr = scale; Object.assign(view, { scrollTop: from, scrollHeight: 1000 }); measured(sheet, () => { view.scrollHeight = 1057; }); return Math.min(view.scrollTop, view.scrollHeight - view.clientHeight); };
eq('a view at the end of the sheet stays at the end', scrolled(1.5, 400), 457);
eq('with the end a fraction of a pixel away as well', scrolled(1.25, 399.2), 457);
eq('any other stays where it is', [scrolled(1.5, 250), scrolled(1.5, 0)], [250, 0]);
Object.assign(view, { clientHeight: 1000 }); eq('and a sheet that fits into the window does not scroll', scrolled(1.5, 0), 0); view.clientHeight = 600;
eq('at 100% the view is left to the browser', scrolled(1, 400), 400);

dpr = 1.5;
eq('a place on the sheet is in px of the sheet as well', measured(sheet, () => { const r = rectOf(table); return [Math.round(r.top), Math.round(r.bottom)]; }), [100, 100 + PAPER]);
eq('what the plan finds comes back', measured(sheet, () => 'pages'), 'pages');
let thrown = ''; try { measured(sheet, () => { throw new Error('no plan'); }); } catch (e) { thrown = e.message; }
eq('if the plan fails, the sheet is as before', [thrown, ...back()], ['no plan', '', '', 0]);
ok(Math.abs(rectOf(paper).height - 900) < 1e-9, 'and the next number is not divided by an old zoom');

// Chrome before 128 leaves the zoom out of the numbers
zoomInRects = false; eq('a browser that takes the zoom out of its numbers', heightAt(1.5), PAPER); zoomInRects = true;
// Firefox before 126 has no zoom: as it was
const asBefore = +(LINES * (ROW + 1 / 1.5)).toFixed(6);
knowsZoom = false; eq('a browser without zoom measures as before', heightAt(1.5), asBefore); knowsZoom = true;
// Firefox can hide the real scale (resistFingerprinting) and says 2 instead
told = 2;
eq('a browser that says 200% at 100%: the sheet is right as it is', [heightAt(1), seen[0].zoomed, ...back()], [PAPER, false, '', '', 0]);
eq('and at 150% it is no worse than before', [heightAt(1.5), ...back()], [asBefore, '', '', 0]);
told = 1; eq('one that says 100% is believed', [heightAt(1.5), seen[0].zoomed], [asBefore, false]); told = null;
vendor = 'Apple Computer, Inc.'; eq('Safari sets its text in CSS pixels: it is left alone', [heightAt(2), seen[0].zoomed], [PAPER, false]); vendor = 'Google Inc.';
onPage = false; eq('a sheet closed before its pictures came has no size, and no error', heightAt(1.5), 0); onPage = true;
paper.parentElement = null; eq('nor does one without a view', heightAt(1.5), PAPER); paper.parentElement = view;

// A number read past rectOf would be in px of the zoomed sheet.
const printout = read('src/print/printout.js');
const plans = printout.slice(printout.indexOf('function rowsOf('), printout.indexOf('export function openLayout('));
ok(plans.includes('rectOf(') && !plans.includes('getBoundingClientRect'), 'the page lines are measured with rectOf only');
ok(/const pages = measured\(sheet, \(\) => plan\(sheet, paperOf\(\)\)\);/.test(printout), 'and only while the sheet is as it prints');

console.log(`print-measure: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
