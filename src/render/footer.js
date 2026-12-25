// Basic site footer: free text + in-page links on the left, and the (always-on) ANUPRESS
// credit pinned to the right. The credit cannot be disabled.

import { el, linkTarget } from '../util.js';
import { brandLogo } from '../assets/icons.js';

import { tr, trn } from '../i18n.js';
export function buildFooter(config, opts = {}) {
  const f = config.footer || {};
  const links = el('div', { class: 'ap-footer__links' },
    (f.links || []).map((l) =>
      el('a', { href: l.tab ? '#' : (l.href || '#'), text: l.label,
        ...(!l.tab && linkTarget(l.href) ? { target: '_blank', rel: 'noopener' } : {}),
        onClick: (e) => { if (l.tab || opts.editing) e.preventDefault(); if (l.tab) opts.onNav?.(l.tab); } })));

  const credit = el('a', { class: 'ap-footer__credit', href: 'https://anupress.com', target: '_blank', rel: 'noopener',
    title: tr('Built with ANUPRESS'), onClick: (e) => e.stopPropagation() }, [
    brandLogo(20), el('span', { html: tr('Built with <b>ANUPRESS</b>') }),
  ]);

  const inner = el('div', { class: 'ap-footer__inner' + (opts.editing ? ' ap-editable' : '') }, [
    el('div', { class: 'ap-footer__left' }, [
      f.text ? el('div', { class: 'ap-footer__meta', text: f.text }) : null,
    ]),
    el('div', { class: 'ap-footer__right' }, [links, credit]),
    opts.editing ? el('span', { class: 'ap-edit-tag', text: tr('footer') }) : null,
  ]);
  if (opts.editing) inner.addEventListener('click', () => opts.onEditFooter?.());

  return el('footer', { class: 'ap-footer' }, [inner]);
}
