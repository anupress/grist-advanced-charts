// Image block: either a plain uploaded image (base64, works anywhere, no Grist needed) or a
// live reference to a Grist Attachments-column cell (resolved lazily — see media-mount.js,
// mirroring the mountCharts/mountMaps pattern). Optionally wrapped in a link, same idea as
// Button/Icon's clickTarget in blocks.js but wrapping an existing child instead of building one.

import { el, linkTarget, fromHTML } from '../util.js';
import { EMPTY_ART } from '../assets/icons.js';
import { markAttachmentImg } from './media-mount.js';

import { tr, trn } from '../i18n.js';
function emptyState() {
  return el('div', { class: 'ap-empty ap-image__empty' }, [fromHTML(EMPTY_ART), el('div', { text: tr('No image set yet.') })]);
}

// See blocks.js's clickTarget for why ctx.edit === null is the "genuinely live page" signal:
// real link-following/tab-nav must not fire while editing or inside the editor's own preview.
function wrapLink(node, link, ctx) {
  if (!link?.kind) return node;
  const isLivePage = ctx.edit === null;
  if (link.kind === 'url' && link.url) {
    const a = el('a', { class: 'ap-image__link', href: link.url, target: linkTarget(link.url, link.newTab), rel: link.newTab ? 'noopener noreferrer' : null }, [node]);
    a.addEventListener('click', (e) => { if (!isLivePage) e.preventDefault(); });
    return a;
  }
  if (link.kind === 'tab' && link.tab) {
    const b = el('button', { class: 'ap-image__link', type: 'button' }, [node]);
    b.addEventListener('click', (e) => { if (!isLivePage) { e.preventDefault(); return; } ctx.onNav?.(link.tab); });
    return b;
  }
  return node;
}

/** How much of the block's width the picture takes, in percent. 100 is the picture edge to edge. */
export const IMAGE_SIZES = [100, 75, 50, 25];
const sizeOf = (c) => (IMAGE_SIZES.includes(Number(c.size)) ? Number(c.size) : 100);

export function renderImage(block, ctx) {
  const c = block.config || {};
  const size = sizeOf(c);
  // 'cover' and 'contain' fill a 16:10 frame; 'natural' has no frame, so the block is as tall as the picture.
  const fit = c.fit === 'contain' || c.fit === 'natural' ? 'contain' : 'cover';
  const mediaHost = el('div', { class: 'ap-image__media' });

  if (c.mode === 'attachment' && c.ref?.table && c.ref?.column && c.ref?.row != null) {
    const img = el('img', { alt: c.alt || '', style: { objectFit: fit } });
    markAttachmentImg(img, { provider: ctx.provider, table: c.ref.table, column: c.ref.column, row: c.ref.row });
    // On paper a row without a picture leaves its place blank; "No image set yet" is for the screen.
    img.addEventListener('ap-att-empty', () => { if (ctx.sheet) card.style.visibility = 'hidden'; else mediaHost.replaceChildren(emptyState()); });
    mediaHost.append(img);
  } else if (c.mode !== 'attachment' && c.imageData) {
    mediaHost.append(el('img', { src: c.imageData, alt: c.alt || '', style: { objectFit: fit } }));
  } else {
    mediaHost.append(emptyState());
  }

  const card = el('div', { class: 'ap-card ap-image' + (c.fit === 'natural' ? ' ap-image--natural' : '') + (size < 100 ? ' is-smaller' : '') + (c.caption ? ' has-caption' : ''), dataset: { blockId: block.id } }, [
    wrapLink(mediaHost, c.link, ctx),
    c.caption ? el('div', { class: 'ap-image__caption', text: c.caption }) : null,
  ]);
  if (size < 100) card.style.setProperty('--ap-image-size', String(size / 100));
  const own = [block.style?.padding, block.style?.margin].reduce((sum, box) => sum + (Number(box?.t) || 0) + (Number(box?.b) || 0), 0);
  if (own) card.style.setProperty('--ap-image-own', own + 'px');
  return card;
}
