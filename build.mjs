// Production build: bundle + minify (esbuild) then obfuscate (javascript-obfuscator).
// Runs in CI (GitHub Actions has Node) — local development needs NO build step,
// because src/ runs directly in the browser as native ES modules.
//
// Output: dist/ contains index.html, vendored libs, assets, and a split, minified,
// comment-free JS bundle. The Grist custom-widget URL points at dist/.

import { build } from 'esbuild';
import JsObfuscator from 'javascript-obfuscator';
import fs from 'node:fs';
import path from 'node:path';

const OUT = 'dist';
const root = process.cwd();
// The one version string, from package.json, stamped into the bundle (src/version.js reads the
// define), into index.html as a meta tag, and onto the script URL so a new index never pairs
// with a cached bundle from the build before it.
const VERSION = JSON.parse(fs.readFileSync('package.json', 'utf8')).version;

function rmrf(p) { fs.rmSync(p, { recursive: true, force: true }); }
function cp(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src, dest, { recursive: true });
}
function copyIfExists(src, dest) { if (fs.existsSync(src)) cp(src, dest); }

rmrf(OUT);
fs.mkdirSync(OUT, { recursive: true });

// 1. Bundle the whole app into a single IIFE (dynamic imports are inlined). IIFE obfuscates
//    far more reliably than split ESM (no import/export bindings to preserve). The dist still
//    ships multiple files (vendored libs + styles + this bundle).
const result = await build({
  entryPoints: { app: 'src/boot.js' },
  bundle: true,
  format: 'iife',
  splitting: false,
  minify: true,
  legalComments: 'none',
  target: ['es2019'],
  define: { __AP_VERSION__: JSON.stringify(VERSION), __AP_I18N_BASE__: JSON.stringify('assets/i18n/') },
  outdir: path.join(OUT, 'assets'),
  metafile: true,
  write: false,
});

// 2. Obfuscate every emitted JS chunk, write the rest verbatim.
// NOTE: We intentionally do NOT use these options — they break the reflective el() helper
// (which inspects object literal keys at runtime) and cause silent DOMException failures
// in embedded Grist widgets. Learned the hard way in v1 on self-hosted Grist:
//   - transformObjectKeys: mangles our { class:'…', onClick:fn } props objects
//   - controlFlowFlattening + deadCodeInjection: added a lot of noise for little gain
// Identifier mangling + string-array + base64 still makes the code hard to casually read.
//
// identifiersPrefix is not cosmetic. The mangled generator hands out single letters, and it once
// handed out `L` — which is Leaflet's global. Every generated name now starts with `ap`, so it
// cannot collide with a vendored library's global no matter what the shuffle produces.
const obfOpts = {
  compact: true,
  identifierNamesGenerator: 'mangled-shuffled',
  identifiersPrefix: 'ap',
  numbersToExpressions: true,
  simplify: true,
  splitStrings: true,
  splitStringsChunkLength: 10,
  stringArray: true,
  stringArrayThreshold: 0.75,
  stringArrayEncoding: ['base64'],
  unicodeEscapeSequence: false,
};
for (const file of result.outputFiles) {
  const rel = path.relative(root, file.path);
  fs.mkdirSync(path.dirname(file.path), { recursive: true });
  if (file.path.endsWith('.js')) {
    const obf = JsObfuscator.obfuscate(file.text, obfOpts).getObfuscatedCode();
    // esbuild's IIFE keeps OUR code off the global object, but the obfuscator runs afterwards and
    // hoists its own string-array and decoder to the top level of the program — outside that IIFE.
    // In a classic <script> a top-level `function L(){…}` IS `window.L`, and that is precisely what
    // shipped: the decoder was named `L`, it overwrote Leaflet, and every map block died on
    // `L.tileLayer is not a function`. Wrapping the finished file puts those helpers in a function
    // scope where they belong. Nothing here is meant to be reachable from outside.
    fs.writeFileSync(file.path, ';(function(){\n' + obf + '\n})();\n');
    console.log('obfuscated', rel);
  } else {
    fs.writeFileSync(file.path, file.contents);
    console.log('emitted   ', rel);
  }
}

// 3. Static assets + vendored libs + styles (data & SVGs are JS modules => bundled).
// .nojekyll: GitHub Pages runs Jekyll by default, which silently drops any file/folder
// starting with "_" (e.g. src/data/templates/_helpers.js) — harmless once bundled in here,
// but this marker is cheap insurance against ever serving dist/ unprocessed.
copyIfExists('.nojekyll', path.join(OUT, '.nojekyll'));
copyIfExists('vendor', path.join(OUT, 'vendor'));
copyIfExists('src/styles', path.join(OUT, 'assets/styles'));
copyIfExists('src/assets/brand', path.join(OUT, 'assets/media/brand'));
// Translations: one JSON file per language, fetched by the reader's browser only for its own
// language (src/i18n.js), so they stay out of the bundle. Rewritten compact.
fs.mkdirSync(path.join(OUT, 'assets/i18n'), { recursive: true });
for (const f of fs.readdirSync('src/i18n').filter((n) => n.endsWith('.json'))) {
  fs.writeFileSync(path.join(OUT, 'assets/i18n', f), JSON.stringify(JSON.parse(fs.readFileSync(path.join('src/i18n', f), 'utf8'))));
}
copyIfExists('examples', path.join(OUT, 'examples'));
copyIfExists('manifest.json', path.join(OUT, 'manifest.json'));

// 4. Production index.html — load the obfuscated entry chunk.
const indexHtml = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1.0"/>
<title>Advanced Charts — by ANUPRESS</title>
<meta name="ap-version" content="${VERSION}"/>
<link rel="icon" href="assets/media/brand/favicon.png" type="image/png"/>
<link rel="apple-touch-icon" href="assets/media/brand/favicon.png"/>
<link rel="stylesheet" href="assets/styles/tokens.css?v=${VERSION}"/>
<link rel="stylesheet" href="assets/styles/base.css?v=${VERSION}"/>
<link rel="stylesheet" href="assets/styles/site.css?v=${VERSION}"/>
<link rel="stylesheet" href="assets/styles/builder.css?v=${VERSION}"/>
<link rel="stylesheet" href="vendor/leaflet.css"/>
<link rel="stylesheet" href="vendor/MarkerCluster.css"/>
<link rel="stylesheet" href="vendor/MarkerCluster.Default.css"/>
<script src="vendor/grist-plugin-api.js"></script>
<script src="vendor/echarts.min.js"></script>
<script src="vendor/Sortable.min.js"></script>
<script src="vendor/leaflet.js"></script>
<script src="vendor/leaflet.markercluster.js"></script>
<script>window.__apLeaflet = window.L;</script>
</head><body><div id="anupress-root" class="ap-root" aria-live="polite"></div>
<script src="assets/app.js?v=${VERSION}"></script></body></html>`;
fs.writeFileSync(path.join(OUT, 'index.html'), indexHtml);

console.log('\\nBuild complete -> dist/');
