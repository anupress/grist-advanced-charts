// Writing the text of a Text block with buttons (3.27.0). Its editor was a box for HTML until then, and
// whoever wanted one bold word had to know <b>. What is saved is what it was, HTML in config.html, so every
// text written before opens here, and the box is one click away.
//
// Nothing is written before something is typed or pressed, so looking at a text leaves it as it is. And
// a text with something in it that only the box can keep stays in the box (onlyHtml).
//
// The formatting is the browser's own (execCommand). It is called deprecated and works in every browser,
// it knows undo, and nothing has come to take its place.

import { el, escapeHtml, fromHTML } from '../util.js';
import { sanitizeHtml, sanitizeToFragment, urlOk } from '../security/sanitize.js';
import { selectInput, textInput } from './ui.js';
import { tr } from '../i18n.js';

const S = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONS = {
  bullets: S('<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>'),
  numbers: S('<path d="M10 6h10M10 12h10M10 18h10M4 5l1.2-.8V9M3.8 9h2.7M3.8 15.2c.2-1.5 2.6-1.4 2.5 0-.1 1.2-2.5 1.9-2.5 3.6h2.7"/>'),
  left: S('<path d="M4 6h16M4 11h10M4 16h16M4 21h10"/>'),
  center: S('<path d="M4 6h16M7 11h10M4 16h16M7 21h10"/>'),
  right: S('<path d="M4 6h16M10 11h10M4 16h16M10 21h10"/>'),
  link: S('<path d="M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.3l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1"/>'),
  clear: S('<path d="M6 5h13M12.5 5l-1.3 5M9.8 15 9 19M4 4l16 16"/>'),
  html: S('<path d="m8 6-5 6 5 6M16 6l5 6-5 6"/>'),
};
const BLOCKS = new Set(['P', 'DIV', 'SECTION', 'ARTICLE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'DL', 'TABLE', 'BLOCKQUOTE', 'PRE', 'FIGURE', 'HR']);
const NOT_WORDS = 'img, hr, table, li';

const unwrap = (n) => n.replaceWith(...n.childNodes);
const inBox = (html) => { const box = document.createElement('div'); box.append(sanitizeToFragment(html)); return box; };

/** What somebody typed for a link as an address: '' for nothing, null for one that cannot be used. */
export function linkAddress(text) {
  const t = String(text || '').trim();
  if (!t) return '';
  if (/^[^\s@/:?#]+@[^\s@/]+\.[^\s@/]+$/.test(t)) return 'mailto:' + t;
  if (/^(localhost|\d{1,3}(\.\d{1,3}){3})(:\d+)?([/?#]|$)/i.test(t)) return 'http://' + t;
  // "anupress.com/tools" without its https:// would be looked for inside the widget
  if (/^[\p{L}\d-]+(\.[\p{L}\d-]+)*\.\p{L}{2,}(:\d+)?([/?#]|$)/u.test(t)) return 'https://' + t;
  return /\s/.test(t) || !urlOk(t) ? null : t;
}

/**
 * Is there a %Column that only the HTML box can keep? One between the rows of a table, where a browser
 * moves it out, or in an attribute that is no valid one before a record has filled it in.
 */
export function onlyHtml(html) {
  if (!/%\w/.test(html)) return false;
  const parse = (s) => new DOMParser().parseFromString(s, 'text/html').body;
  const comments = document.createTreeWalker(parse(html.replace(/%\w+/g, '<!--$&-->')), NodeFilter.SHOW_COMMENT);
  while (comments.nextNode()) if (/^(TABLE|THEAD|TBODY|TFOOT|TR|COLGROUP)$/.test(comments.currentNode.parentNode.tagName)) return true;
  const inAttributes = (root) => [...root.querySelectorAll('*')].flatMap((n) => [...n.attributes]).reduce((sum, a) => sum + (a.value.match(/%\w+/g) || []).length, 0);
  return inAttributes(parse(html)) !== inAttributes(sanitizeToFragment(html));
}

// ---- pasting --------------------------------------------------------------------------------------------
// Pasted text arrives in the look of where it was: Word's margins, a web page's fonts. What the buttons can
// do comes along and the rest stays behind. So do pictures: they would be loaded from where they were each
// time somebody opens the page, and an Image block is the place for one.
const PASTE = new Set(['P', 'BR', 'H2', 'H3', 'H4', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'DEL', 'SUB', 'SUP', 'UL', 'OL', 'LI', 'A', 'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TH', 'TD', 'CAPTION', 'BLOCKQUOTE', 'HR', 'PRE', 'CODE']);
const RENAME = { H1: 'h2', H5: 'h4', H6: 'h4' };
function pasted(html) {
  const box = inBox(html);
  const comments = document.createTreeWalker(box, NodeFilter.SHOW_COMMENT), gone = [];
  while (comments.nextNode()) gone.push(comments.currentNode);
  gone.forEach((n) => n.remove());
  for (const n of [...box.querySelectorAll('*')].reverse()) {   // children first, so an outer one sees them clean
    const style = n.getAttribute('style') || '', tag = n.tagName;
    if (tag === 'IMG' || (tag === 'P' && !n.textContent.trim())) { n.remove(); continue; }
    if (tag === 'P' && n.parentElement?.tagName === 'LI' && n.parentElement.querySelectorAll('p').length === 1) { unwrap(n); continue; }
    // Google Docs wraps everything in a <b> that is not bold
    if (/^(B|STRONG)$/.test(tag) && /font-weight:\s*(normal|[1-4]00)/i.test(style)) { unwrap(n); continue; }
    if (tag === 'SPAN') for (const [as, is] of [['b', /font-weight:\s*(bold|[6-9]00)/i], ['i', /font-style:\s*italic/i], ['u', /text-decoration[^;]*underline/i]]) {
      if (is.test(style) && !n.closest('h1, h2, h3, h4, h5, h6, a')) { const inner = document.createElement(as); inner.append(...n.childNodes); n.append(inner); }
    }
    const as = RENAME[tag] || (/^(DIV|SECTION|ARTICLE)$/.test(tag) && ![...n.children].some((k) => BLOCKS.has(k.tagName)) ? 'p' : null);
    if (as) { const p = document.createElement(as); p.append(...n.childNodes); if (p.textContent.trim()) n.replaceWith(p); else n.remove(); continue; }
    if (!PASTE.has(tag)) { unwrap(n); continue; }
    for (const a of [...n.attributes]) if (!/^(href|colspan|rowspan|start)$/.test(a.name)) n.removeAttribute(a.name);
    if (tag === 'A') { if (n.getAttribute('href')) n.setAttribute('target', '_blank'); else unwrap(n); }
  }
  return box.innerHTML.replace(/&nbsp;/g, ' ').trim();
}
function typed(text) {
  const parts = text.replace(/\r\n?/g, '\n').trim().split(/\n\s*\n/).map((p) => p.split('\n').map(escapeHtml).join('<br>'));
  return parts.length > 1 ? parts.map((p) => `<p>${p}</p>`).join('') : parts[0];
}

// ---- the field ------------------------------------------------------------------------------------------

/** `columns` are choices for selectInput, each value a name to stand behind the %. */
export function richTextField(value, onChange, { columns = [], placeholder = '' } = {}) {
  let html = value || '', range = null;
  const boxOnly = onlyHtml(html);

  const area = el('div', { class: 'ap-rte__area ap-richtext', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': tr('Text'), 'data-placeholder': placeholder });
  const source = textInput(html, (v) => { html = v; onChange(html); }, { textarea: true, placeholder });
  source.classList.add('ap-rte__source');
  source.setAttribute('aria-label', tr('Text as HTML'));

  const paragraph = (nodes) => { const p = document.createElement('p'); p.append(...nodes); return p; };
  // Loose text without a tag around it, line breaks and bold words and all, in paragraphs.
  function wrapLoose(root, done) {
    let run = [];
    const close = () => {
      if (run.some((n) => n.nodeType === 1 || n.textContent.trim())) { const at = document.createTextNode(''); run[0].before(at); const p = paragraph(run); at.replaceWith(p); done(p); }
      run = [];
    };
    for (const n of [...root.childNodes]) { if (n.nodeType === 1 && BLOCKS.has(n.tagName)) close(); else run.push(n); }
    close();
  }
  function fill() {
    area.replaceChildren(sanitizeToFragment(html));
    for (const n of area.querySelectorAll('[style]')) n.dataset.own = '';
    // It is a paragraph while it is being written, or Enter would leave its first line without one. read()
    // takes the tag off again where it stayed alone.
    wrapLoose(area, (p) => { p.dataset.bare = ''; });
    range = null;
    look();
  }
  function look() {
    if (!area.firstElementChild) {
      area.replaceChildren(paragraph([document.createElement('br')]));
      area.firstChild.dataset.bare = '';
      if (document.activeElement === area) getSelection().collapse(area.firstChild, 0);
    }
    area.classList.toggle('is-empty', !area.textContent.trim() && !area.querySelector(NOT_WORDS));
  }

  // Joining a paragraph to a heading, Chrome writes the look it had into the text, sizes and colors and
  // all. Only the styles the text came with are saved, and where the lines begin. The others are out of
  // sight by a rule in builder.css: taking them out of the text itself would confuse the browser's undo.
  function plain(n) {
    if ('own' in n.dataset) return;
    const align = n.style.textAlign;
    if (align) n.setAttribute('style', 'text-align: ' + align); else n.removeAttribute('style');
    if (/^(SPAN|FONT)$/.test(n.tagName) && !n.className) unwrap(n);
  }
  function read() {
    const box = area.cloneNode(true);
    box.querySelectorAll('[style], font').forEach(plain);
    box.querySelectorAll('p:empty').forEach((p) => p.remove());
    wrapLoose(box, (p) => { if (p.lastChild.nodeName === 'BR' && p.childNodes.length > 1) p.lastChild.remove(); });
    const loose = (n) => !!n?.hasAttribute?.('data-bare');
    [...box.querySelectorAll('p[data-bare]')].filter((p) => !loose(p.previousElementSibling) && !loose(p.nextElementSibling) && !p.getAttribute('style')).forEach(unwrap);
    // a list a browser put into a paragraph, where HTML has none
    for (const p of box.querySelectorAll('p')) if (p.querySelector('ul, ol, table')) unwrap(p);
    while (box.lastElementChild?.tagName === 'P' && !box.lastElementChild.textContent.trim() && !box.lastElementChild.querySelector(NOT_WORDS) && !box.lastElementChild.nextSibling?.textContent.trim()) box.lastElementChild.remove();
    return box.textContent.trim() || box.querySelector(NOT_WORDS) ? sanitizeHtml(box.innerHTML) : '';
  }

  const changed = () => { look(); html = read(); onChange(html); };
  area.addEventListener('input', changed);

  // ---- the buttons ----
  const say = (name) => { try { return document.queryCommandState(name); } catch { return false; } };
  const here = () => { const s = getSelection(); return s.rangeCount && area.contains(s.anchorNode) && area.contains(s.focusNode) ? s.getRangeAt(0) : null; };
  function back() {   // the text has the cursor again, where it was
    const was = here() || range;
    area.focus();
    const s = getSelection();
    if (was) { s.removeAllRanges(); s.addRange(was); } else { s.selectAllChildren(area); s.collapseToEnd(); }
  }
  function run(command, arg = null, css = false) {
    back();
    document.execCommand('styleWithCSS', false, css);
    document.execCommand(command, false, arg);
    // Chrome leaves a line that was taken out of a list without a tag
    if (/^insert.*List$/.test(command) && !say(command)) document.execCommand('formatBlock', false, '<p>');
    changed(); mark();
  }
  const buttons = [];
  const button = (label, content, on, command) => {
    const b = el('button', { type: 'button', class: 'ap-rte__btn', title: label, 'aria-label': label, onClick: on }, [typeof content === 'string' ? fromHTML(content) : content]);
    b.addEventListener('mousedown', (e) => e.preventDefault());   // the selection stays in the text
    buttons.push({ b, command });
    return b;
  };
  const does = (label, content, command, css) => button(label, content, () => run(command, null, css), command);
  const kind = selectInput([{ value: 'p', label: tr('Paragraph') }, { value: 'h2', label: tr('Large heading') }, { value: 'h3', label: tr('Heading') }, { value: 'h4', label: tr('Small heading') }],
    'p', (v) => run('formatBlock', `<${v}>`));
  kind.setAttribute('aria-label', tr('Kind of text'));

  function mark() {
    for (const { b, command } of buttons) if (command) b.setAttribute('aria-pressed', say(command) ? 'true' : 'false');
    linkButton.setAttribute('aria-pressed', anchor() ? 'true' : 'false');
    const now = String(document.queryCommandValue('formatBlock') || '').toLowerCase();
    kind.value = /^h[1-6]$/.test(now) ? (now < 'h2' ? 'h2' : now > 'h4' ? 'h4' : now) : 'p';
  }
  let shown = false;
  const follow = () => {
    if (!wrap.isConnected) { if (shown) document.removeEventListener('selectionchange', follow); return; }
    shown = true;
    const r = here();
    if (r) { range = r.cloneRange(); mark(); }
  };
  document.addEventListener('selectionchange', follow);
  // On Windows a double click takes the space after the word along, and a bold word would not count as bold.
  area.addEventListener('dblclick', () => {
    const r = here(), n = r?.endContainer;
    if (!r || n.nodeType !== 3) return;
    let end = r.endOffset;
    const from = n === r.startContainer ? r.startOffset + 1 : 0;
    while (end > from && /\s/.test(n.data[end - 1])) end--;
    if (end !== r.endOffset) getSelection().setBaseAndExtent(r.startContainer, r.startOffset, n, end);
  });
  document.execCommand('defaultParagraphSeparator', false, 'p');

  // ---- a link ----
  const anchor = () => { const r = here() || range, n = r?.commonAncestorContainer; const a = (n?.nodeType === 1 ? n : n?.parentElement)?.closest('a'); return a && area.contains(a) ? a : null; };
  const address = textInput('', () => { wrong.hidden = true; }, { placeholder: 'https://' });
  address.setAttribute('aria-label', tr('Link address'));
  const wrong = el('p', { class: 'ap-rte__wrong', role: 'alert', hidden: true, text: tr('That address does not work as a link. It can start with https://, mailto: or tel:.') });
  const small = (label, on, soft) => el('button', { type: 'button', class: 'ap-btn ap-btn--sm ' + (soft ? 'ap-btn--soft' : 'ap-btn--ghost'), text: label, onClick: on });
  const unlink = small(tr('Remove link'), () => { const a = anchor(); if (a) { back(); getSelection().selectAllChildren(a); document.execCommand('unlink'); changed(); } closeLink(); });
  const linkRow = el('div', { class: 'ap-rte__link', hidden: true }, [address, small(tr('Set link'), setLink, true), unlink, wrong]);
  const linkButton = button(tr('Link'), ICONS.link, () => {
    if (!linkRow.hidden) { closeLink(); return; }
    range = here()?.cloneRange() || range;   // the cursor goes to the address now
    const a = anchor();
    address.value = a?.getAttribute('href') || ''; unlink.hidden = !a; wrong.hidden = true; linkRow.hidden = false;
    address.focus(); address.select();
  });
  function closeLink() { linkRow.hidden = true; back(); mark(); }
  function setLink() {
    const url = linkAddress(address.value), a = anchor();
    if (url === null) { wrong.hidden = false; address.focus(); return; }
    if (!url) { if (a) unlink.click(); else closeLink(); return; }
    back();
    if (a) { a.setAttribute('href', url); a.setAttribute('target', '_blank'); }
    else if (getSelection().isCollapsed) document.execCommand('insertHTML', false, `<a href="${escapeHtml(url)}" target="_blank">${escapeHtml(address.value.trim())}</a>`);
    else {
      document.execCommand('createLink', false, url);
      // Without a target the page would open in here, inside the widget's own frame.
      for (const x of area.querySelectorAll('a:not([target])')) if (x.getAttribute('href') === url) x.setAttribute('target', '_blank');
    }
    changed(); closeLink();
  }
  linkRow.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target === address) { e.preventDefault(); setLink(); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeLink(); }
  });
  area.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); linkButton.click(); } });

  // ---- pasting, and nothing dropped in from outside ----
  area.addEventListener('paste', (e) => {
    const from = e.clipboardData;
    if (!from) return;
    e.preventDefault();
    const rich = from.getData('text/html'), add = rich ? pasted(rich) : typed(from.getData('text/plain'));
    if (add) document.execCommand('insertHTML', false, add);
  });
  let mine = false;
  area.addEventListener('dragstart', () => { mine = true; });
  area.addEventListener('dragend', () => { mine = false; });
  area.addEventListener('drop', (e) => { if (!mine) e.preventDefault(); });

  // ---- a column's value ----
  const insert = !columns.length ? null : selectInput([{ value: '', label: tr('Insert a column…') }, ...columns], '', (v) => {
    insert.value = '';
    if (!v) return;
    if (!source.hidden) {
      const a = source.selectionStart ?? source.value.length, b = source.selectionEnd ?? a;
      source.setRangeText('%' + v + (/\w/.test(source.value[b] || '') ? ' ' : ''), a, b, 'end');
      html = source.value; onChange(html); source.focus();
      return;
    }
    back();
    const r = here(), next = r?.endContainer.nodeType === 3 ? r.endContainer.data[r.endOffset] : '';
    document.execCommand('insertText', false, '%' + v + (/\w/.test(next || '') ? ' ' : ''));   // "%NameKG" would name another column
  });
  insert?.setAttribute('aria-label', tr('Insert a column…'));

  // ---- text or HTML ----
  const letter = (tag, l) => el(tag, { text: l });
  const group = (...kids) => el('span', { class: 'ap-rte__group' }, kids);   // wraps as one
  const bar = el('div', { class: 'ap-rte__bar', role: 'toolbar', 'aria-label': tr('Formatting') }, [
    kind,
    group(does(tr('Bold text'), letter('b', 'B'), 'bold'), does(tr('Italic'), letter('i', 'I'), 'italic'), does(tr('Underline'), letter('u', 'U'), 'underline')),
    group(does(tr('Bulleted list'), ICONS.bullets, 'insertUnorderedList'), does(tr('Numbered list'), ICONS.numbers, 'insertOrderedList')),
    group(does(tr('Align left'), ICONS.left, 'justifyLeft', true), does(tr('Center'), ICONS.center, 'justifyCenter', true), does(tr('Align right'), ICONS.right, 'justifyRight', true)),
    group(linkButton, button(tr('Remove formatting'), ICONS.clear, () => run('removeFormat'))),
  ]);
  const toHtml = el('button', { type: 'button', class: 'ap-rte__btn ap-rte__html', title: tr('Text as HTML'), 'aria-label': tr('Text as HTML'), onClick: () => {
    note.hidden = source.hidden || !onlyHtml(html);   // somebody may have typed such a %Column just now
    if (note.hidden) { show(source.hidden); (source.hidden ? area : source).focus(); }
  } }, [fromHTML(ICONS.html)]);
  const note = el('p', { class: 'ap-rte__note', hidden: !boxOnly, text: tr('This text has a %Column inside its HTML, in a table or an attribute. The buttons would lose it, so it stays as HTML.') });
  bar.append(toHtml);
  function show(asHtml) {
    source.hidden = !asHtml; area.hidden = asHtml; linkRow.hidden = true;
    toHtml.setAttribute('aria-pressed', asHtml ? 'true' : 'false');
    kind.disabled = asHtml; for (const { b } of buttons) b.disabled = asHtml;
    if (asHtml) source.value = html; else fill();
  }
  toHtml.disabled = boxOnly;

  const wrap = el('div', { class: 'ap-rte' }, [bar, linkRow, area, source, note, insert]);
  show(boxOnly);
  return wrap;
}
