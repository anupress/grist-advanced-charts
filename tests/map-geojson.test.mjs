// Map in "areas" mode (3.14.0): the key matching and the classes a choropleth fills by.

import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
globalThis.document = { getElementById: () => null, documentElement: {} };
globalThis.window = {};
const { areaKey, classBreaks, classOf, mixHex, areaColors, areaSteps, equalBreaks, areaScale, gradientAt } = await import(pathToFileURL(resolve(ROOT, 'src/render/map.js')).href);

let pass = 0, fail = 0;
const eq = (name, got, want) => {
  if (JSON.stringify(got) === JSON.stringify(want)) pass++;
  else { fail++; console.log(`  FAIL ${name}\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`); }
};

eq('number matches zero-padded text', areaKey(1), areaKey('01'));
eq('Corsica keeps its letter', areaKey(' 2a '), '2A');
eq('zero stays zero', areaKey('00'), '0');
eq('blank is no key', areaKey(null), '');

eq('ten values, five classes', classBreaks([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), [3, 5, 7, 9]);
eq('ties collapse', classBreaks([5, 5, 5, 5, 9]), [9]);
eq('one value, one class', classBreaks([4]), []);
eq('non-numbers ignored', classBreaks([NaN, null, 2, 8]), [8]);
eq('three steps', classBreaks([1, 2, 3, 4, 5, 6, 7, 8, 9], 3), [4, 7]);
eq('steps default to 5', areaSteps({}), 5);
eq('steps clamp to 2..9', [areaSteps({ steps: 1 }), areaSteps({ steps: 12 }), areaSteps({ steps: '3' })], [2, 9, 3]);
eq('0 to 100 in 4 equal steps', equalBreaks(0, 100, 4), [25, 50, 75]);
// The scale as drawAreas builds it, fixed range included.
const vals = [10, 20, 30, 40, 50];
eq('no range: quantiles over the data', areaScale(vals, {}), { lo: 10, hi: 50, breaks: [20, 30, 40, 50] });
eq('fixed 0..100, 4 steps: equal intervals', areaScale(vals, { rangeMin: '0', rangeMax: '100', steps: 4 }), { lo: 0, hi: 100, breaks: [25, 50, 75] });
eq('only a min: max from the data', areaScale(vals, { rangeMin: '0', steps: 5 }), { lo: 0, hi: 50, breaks: [10, 20, 30, 40] });
eq('blank inputs mean "from the data"', areaScale(vals, { rangeMin: '', rangeMax: '' }), areaScale(vals, {}));
eq('ends typed backwards are swapped', areaScale(vals, { rangeMin: '100', rangeMax: '0', steps: 4 }), { lo: 0, hi: 100, breaks: [25, 50, 75] });
eq('min = max: one step', areaScale(vals, { rangeMin: '5', rangeMax: '5' }).breaks, []);
{
  const { breaks } = areaScale(vals, { rangeMin: '20', rangeMax: '40', steps: 2 });
  eq('below the range: first step', classOf(-5, breaks), 0);
  eq('above the range: last step', classOf(999, breaks), 1);
}
eq('gradient below the range: low colour', gradientAt(-5, 0, 100), 0);
eq('gradient above the range: high colour', gradientAt(150, 0, 100), 1);
eq('gradient midpoint', gradientAt(25, 0, 100), 0.25);
eq('lowest value in class 0', classOf(1, [3, 5, 7, 9]), 0);
eq('a break opens its class', classOf(3, [3, 5, 7, 9]), 1);
eq('highest value in last class', classOf(10, [3, 5, 7, 9]), 4);

eq('t=0 is the start', mixHex('#000000', '#ffffff', 0), '#000000');
eq('t=1 is the end', mixHex('#336699', '#ffffff', 1), '#ffffff');
eq('halfway', mixHex('#000000', '#ff0080', 0.5), '#800040');
eq('non-hex passes through', mixHex('red', '#ffffff', 0.5), 'red');
eq('picked colours win', areaColors({ colorLow: '#ffffff', colorHigh: '#ff0000' }, '#000000'), { low: '#ffffff', high: '#ff0000' });
eq('defaults: pale tint to the theme colour', areaColors({}, '#000000'), { low: '#d9d9d9', high: '#000000' });

console.log(`map-geojson: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
