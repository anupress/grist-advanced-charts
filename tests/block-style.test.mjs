// The per-block layout/style options, held against the CSS they must produce. What matters: an
// absent style changes nothing, every number is clamped, a row span goes on the wrapper on the page
// and is left to the section inside one (tests/move.test.mjs), the interface language changes no
// style, and ids and classes cannot smuggle in anything but a name.
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { styleFor, hasStyle, MAX_MIN_HEIGHT, MAX_SPACING, applyBlockStyle } = await import(pathToFileURL(join(ROOT, 'src/render/block-style.js')).href);

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('  FAIL ' + msg); } };
const empty = (o) => Object.keys(o).length === 0;

// Nothing set: nothing applied.
for (const s of [undefined, null, {}, { margin: {}, hide: {} }]) {
  const r = styleFor(s);
  ok(empty(r.wrap) && empty(r.inner) && empty(r.cell) && r.classes.length === 0 && r.id === null, `no style gives no CSS (${JSON.stringify(s)})`);
  ok(!hasStyle(s), `hasStyle is false for ${JSON.stringify(s)}`);
}

// Spacing: margin on the wrapper, padding on the card, zeros dropped, limits enforced.
const sp = styleFor({ margin: { t: 24, r: 0, b: 'x', l: 8 }, padding: { t: 12 }, minHeight: 260 });
ok(sp.wrap.marginTop === '24px' && sp.wrap.marginLeft === '8px' && !('marginRight' in sp.wrap) && !('marginBottom' in sp.wrap), 'margin sides map to the wrapper, zero and junk dropped');
ok(sp.inner.paddingTop === '12px' && sp.inner.minHeight === '260px', 'padding and min-height go on the card');
ok(hasStyle({ minHeight: 260 }), 'hasStyle sees a set value');
ok(styleFor({ minHeight: 99999 }).inner.minHeight === MAX_MIN_HEIGHT + 'px', 'min-height clamps');
ok(styleFor({ margin: { t: 9999 } }).wrap.marginTop === MAX_SPACING + 'px', 'margin clamps');

// A margin is CSS, not interface text: until 3.24.0 its sides went through the dictionary, and a
// German or French interface lost every margin and padding.
{
  const i18n = await import(pathToFileURL(join(ROOT, 'src/i18n.js')).href);
  for (const lang of ['de', 'fr']) {
    const dict = JSON.parse(readFileSync(join(ROOT, `src/i18n/${lang}.json`), 'utf8'));
    i18n.registerLanguage(lang, dict); i18n.setLanguage(lang);
    ok(i18n.tr('Top') !== 'Top', `${lang}: "Top" is translated in the interface`);
    const r = styleFor({ margin: { t: 4, r: 8, b: 12, l: 16 }, padding: { t: 1, r: 2, b: 3, l: 4 } });
    ok(JSON.stringify(r.wrap) === '{"marginTop":"4px","marginRight":"8px","marginBottom":"12px","marginLeft":"16px"}', `${lang}: the four margins (got ${JSON.stringify(r.wrap)})`);
    ok(JSON.stringify(r.inner) === '{"paddingTop":"1px","paddingRight":"2px","paddingBottom":"3px","paddingLeft":"4px"}', `${lang}: the four paddings (got ${JSON.stringify(r.inner)})`);
  }
  i18n.setLanguage('en');
}

// Spans: on the page the wrapper spans rows. In a section the spans and the order belong to the
// layout of the whole section (data/grid.js), so the cell takes only the alignment.
const top = styleFor({ rowSpan: 2, colSpan: 2, alignSelf: 'center', order: 3 });
ok(top.wrap.gridRow === 'span 2' && !('gridColumn' in top.wrap) && top.wrap.order === '3' && empty(top.cell), 'page block: row span and order on the wrapper, column span ignored');
const cellS = styleFor({ rowSpan: 2, colSpan: 3, alignSelf: 'center', order: -2 }, { nested: true });
ok(JSON.stringify(cellS.cell) === '{"alignSelf":"center"}' && empty(cellS.wrap), `cell block: only the alignment on the cell (got ${JSON.stringify(cellS.cell)})`);
ok(!('gridRow' in styleFor({ rowSpan: 1 }).wrap) && !('alignSelf' in styleFor({ alignSelf: 'stretch' }, { nested: true }).cell), 'span 1 and stretch are defaults, not written');
ok(styleFor({ rowSpan: 40 }).wrap.gridRow === 'span 4', 'spans clamp to 4');
ok(!('alignSelf' in styleFor({ alignSelf: 'sideways' }, { nested: true }).cell), 'an unknown alignment is ignored');

// Look.
// Padding and border: a card has both from its theme, so a 0 is a choice, and an empty field is not a 0.
// Until 3.24.5 a 0 was dropped and the card kept its padding (18 and 22px) and its border.
const bare = styleFor({ padding: { t: 0, r: '0', b: '', l: null }, margin: { t: 0 }, borderWidth: 0 });
ok(JSON.stringify(bare.inner) === '{"paddingTop":"0px","paddingRight":"0px","borderWidth":"0px","borderStyle":"solid"}', `a padding and a border of 0 are kept (got ${JSON.stringify(bare.inner)})`);
ok(JSON.stringify(bare.wrap) === '{}', 'a margin of 0 is nothing');
ok(hasStyle({ padding: { t: 0 } }) && hasStyle({ borderWidth: 0 }), 'hasStyle sees a 0, so it is saved');
for (const none of ['', null, undefined, false, 'x', {}]) ok(JSON.stringify(styleFor({ padding: { t: none }, borderWidth: none }).inner) === '{}', `an empty field is not a 0: ${JSON.stringify(none)}`);

const look = styleFor({ bg: '#fff3b0', borderWidth: 2, borderColor: '#c00', radius: 0, shadow: 'bold' });
ok(look.inner.background === '#fff3b0' && look.inner.borderWidth === '2px' && look.inner.borderStyle === 'solid' && look.inner.borderColor === '#c00', 'background and border');
ok(look.inner.borderRadius === '0px', 'a radius of 0 is a real choice (square corners)');
ok(look.inner.boxShadow === 'var(--ap-shadow-lg)' && styleFor({ shadow: 'none' }).inner.boxShadow === 'none' && !('boxShadow' in styleFor({ shadow: 'default' }).inner), 'shadow words');

// Print gives every card a thin grey line. One with a border of its own is marked, and keeps it, also one of 0.
const marked = (style) => { const seen = []; applyBlockStyle(style, { inner: { style: {}, classList: { add: (c) => seen.push(c) } } }); return seen.join(); };
ok(marked({ borderWidth: 0 }) === 'has-border' && marked({ borderWidth: 3 }) === 'has-border' && marked({ borderColor: '#c00' }) === 'has-border', 'a border of its own is marked');
ok(marked({ bg: '#fff', padding: { t: 0 }, borderWidth: '' }) === '' && marked(undefined) === '', 'without one, no mark');
const css = readFileSync(new URL('../src/styles/site.css', import.meta.url), 'utf8');
ok(css.includes('.ap-testimonials):where(:not(.has-border)) { border: 1px solid #ccc !important; }') && css.split('border: 1px solid #ccc !important').length === 2, 'the grey line leaves out the marked ones, and is given nowhere else');
ok(css.split('a[href^="http"]::after { content: " (" attr(href) ")"; font-size: 10px; color: #555; }').length === 3, 'the sheet writes the address after a link as paper does');

// Visibility and attributes.
const vis = styleFor({ hide: { phone: true, desktop: true }, cssClass: 'promo  hero-card <bad>', cssId: 'kpi one!', zIndex: 5 });
ok(vis.classes.join(' ') === 'ap-hide-phone ap-hide-desktop promo hero-card', `hide flags and safe classes only (got ${vis.classes.join(' ')})`);
ok(vis.id === 'kpione', `id keeps only name characters (got ${vis.id})`);
ok(vis.wrap.zIndex === '5' && vis.wrap.position === 'relative', 'z-index positions the wrapper');
ok(styleFor({ zIndex: '' }).wrap.zIndex === undefined, 'an empty z-index is unset');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
