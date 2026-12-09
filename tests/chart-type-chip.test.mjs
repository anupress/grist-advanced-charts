// The chart-type chip ("Line", "Funnel"…) on chart cards can be hidden site-wide (design.chartTypeChip).
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { applyDesign } = await import(pathToFileURL(resolve(ROOT, 'src/theme/apply.js')).href);

let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) pass++; else { fail++; console.log('  FAIL ' + name); } };
const fakeRoot = () => ({ style: { setProperty() {}, removeProperty() {} }, dataset: {} });

const r = fakeRoot();
applyDesign({}, r);
ok(r.dataset.apChartType === undefined, 'shown by default: no attribute');
applyDesign({ chartTypeChip: false }, r);
ok(r.dataset.apChartType === 'hidden', 'hidden when switched off');
applyDesign({ chartTypeChip: true }, r);
ok(r.dataset.apChartType === undefined, 'shown again when switched back on');

const css = readFileSync(resolve(ROOT, 'src/styles/site.css'), 'utf8');
ok(css.includes('[data-ap-chart-type="hidden"] .ap-chartcard__type { display: none; }'), 'the stylesheet hides the chip under the attribute');
const blocks = readFileSync(resolve(ROOT, 'src/render/blocks.js'), 'utf8');
ok(blocks.includes("class: 'ap-chip ap-chartcard__type'"), 'the chart card chip carries the class the rule targets');
const editor = readFileSync(resolve(ROOT, 'src/builder/index.js'), 'utf8');
ok(editor.includes("field(tr('Chart type labels')"), 'the Design panel offers the setting');
// The Printable layout is built on document.body, outside the root that carries the attribute.
const printout = readFileSync(resolve(ROOT, 'src/print/printout.js'), 'utf8');
ok(printout.includes("if (config?.design?.chartTypeChip === false) overlay.dataset.apChartType = 'hidden';"), 'the Printable layout hides the labels too');

console.log(`chart-type-chip: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
