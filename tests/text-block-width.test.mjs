// A Text block shows what its editor typed, as wide as the block. Until 3.24.4 one rule held a p, a
// list and a quote to 72ch, while text with no tag around it ran on. So a paragraph was narrower than
// the line after it, on the screen, on the sheet and on paper, and a centred one sat off-centre.
//
// No rule may give the text of a Text block a width of its own again. "No wider than the block" is
// fine, for a picture or a table.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('  FAIL ' + msg); } };

const strip = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
// Every "selector { declarations }" pair, also those inside @media and other at-rules.
function rulesOf(css, out = []) {
  let depth = 0, start = 0, head = '';
  for (let i = 0; i < css.length; i++) {
    if (css[i] === '{' && depth++ === 0) { head = css.slice(start, i).trim(); start = i + 1; }
    else if (css[i] === '}' && --depth === 0) {
      const body = css.slice(start, i);
      if (head.startsWith('@') && body.includes('{')) rulesOf(body, out); else out.push([head, body]);
      start = i + 1;
    }
  }
  return out;
}

const WIDTHS = /(?:^|;)\s*(max-width|max-inline-size|width|inline-size|column-width|columns)\s*:\s*([^;]+)/g;
const HARMLESS = /^(100%|none|auto)(\s*!important)?$/;
// The rules that give something in a Text block a width of its own, as "selector { property: value }".
function limitsIn(css) {
  const out = [];
  for (const [head, body] of rulesOf(strip(css))) {
    if (!/\.ap-(richtext|textblock)/.test(head)) continue;
    for (const m of body.matchAll(WIDTHS)) if (!HARMLESS.test(m[2].trim())) out.push(`${head} { ${m[1]}: ${m[2].trim()} }`);
  }
  return out;
}

// The check itself: it finds the rule of 3.0.0 to 3.24.3, and its likely relatives.
const OLD = '.ap-richtext > p, .ap-richtext > ul, .ap-richtext > ol, .ap-richtext > blockquote { max-width: 72ch; }';
ok(limitsIn(OLD).length === 1, 'the old rule is found');
ok(limitsIn('/* note */ @media (min-width: 1200px) { .ap-richtext > p { color: red; max-width: 60em; } }').length === 1, 'also inside @media');
ok(limitsIn('.ap-textblock p { width: 580px }').length === 1, 'also by the name of the card');
ok(limitsIn('.ap-sheet .ap-richtext li { max-inline-size: 40rem }').length === 1, 'also on the sheet, by the logical name');
ok(limitsIn('.ap-textblock__body { max-width: 72ch }').length === 1, 'also on a part of the block, named the way other blocks name theirs');
ok(limitsIn('.ap-richtext img, .ap-richtext table { max-width: 100%; }').length === 0, 'no wider than the block is allowed');
ok(limitsIn('.ap-hero p { max-width: 60ch; }').length === 0, 'another block is not its business');

// The stylesheets.
for (const f of ['tokens.css', 'base.css', 'site.css', 'builder.css']) {
  const found = limitsIn(read('src/styles/' + f));
  ok(found.length === 0, `${f} gives the text of a Text block a width: ${found.join(' | ')}`);
}

ok(rulesOf(strip(read('src/styles/site.css'))).some(([head]) => head === '.ap-textblock'), 'the rules of the Text block in site.css are read');

// The names this test looks for are still the ones the block has.
const blocks = read('src/render/blocks.js');
ok(/class: 'ap-richtext'/.test(blocks) && /class: 'ap-card ap-textblock'/.test(blocks), 'the Text block still has the classes ap-richtext and ap-textblock');

console.log(`text-block-width: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
