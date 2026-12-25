// Editor body for a tab's hero: headline/subtitle for the gradient banner, plus an optional
// image slideshow (full-width, capped at 340px tall). Add images to switch to slider mode.

import { el } from '../util.js';
import { icon } from '../assets/icons.js';
import { field, textInput, checkboxRow, segmented, selectInput, colorInput, subhead, divider } from './ui.js';
import { pickImage, pictureOf } from './imageutil.js';

import { tr, trn } from '../i18n.js';
export function heroEditorBody(tab, { onChange }) {
  const hero = (tab.hero ||= {});
  hero.slides ||= [];

  const slidesHost = el('div');
  // Once a photo exists, the render side (render/hero.js) switches to the slider and stops
  // reading hero.title/subtitle entirely in favor of each slide's own title/subtitle — so
  // leaving these editable here would silently do nothing. Disabling them (rather than hiding)
  // keeps the field visible with an explanation, instead of it just vanishing.
  const titleInput = textInput(hero.title || '', (v) => { hero.title = v; onChange(); }, { placeholder: tr('Big welcome headline') });
  const subtitleInput = textInput(hero.subtitle || '', (v) => { hero.subtitle = v; onChange(); }, { textarea: true, placeholder: tr('A friendly one-liner') });
  function syncTopFieldsDisabled() {
    const hasPhoto = hero.slides.length > 0;
    titleInput.disabled = hasPhoto;
    subtitleInput.disabled = hasPhoto;
  }

  function renderSlides() {
    slidesHost.replaceChildren(
      subhead(tr('Slideshow (optional)')),
      el('div', { class: 'ap-muted', style: { fontSize: '12px', marginBottom: '10px' },
        text: tr('Add images to turn the hero into a full-width slider (max 340px tall). With no images, the gradient banner with your headline is shown.') }),
    );
    syncTopFieldsDisabled();
    hero.slides.forEach((slide, i) => {
      const thumb = el('img', { src: slide.image, alt: '', style: { width: '54px', height: '40px', objectFit: 'cover', borderRadius: '8px', flex: 'none' } });
      const row = el('div', { class: 'ap-tabedit', style: { alignItems: 'flex-start', gap: '10px' } }, [
        thumb,
        el('div', { style: { flex: '1', display: 'flex', flexDirection: 'column', gap: '6px' } }, [
          textInput(slide.title || '', (v) => { slide.title = v; onChange(); }, { placeholder: tr('Slide headline (optional)') }),
          textInput(slide.subtitle || '', (v) => { slide.subtitle = v; onChange(); }, { placeholder: tr('Slide caption (optional)') }),
        ]),
        el('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px' } }, [
          i > 0 ? iconBtn('arrowUp', tr('Move up'), () => { swap(i, i - 1); }) : null,
          i < hero.slides.length - 1 ? iconBtn('arrowDown', tr('Move down'), () => { swap(i, i + 1); }) : null,
          iconBtn('trash', tr('Remove'), () => { hero.slides.splice(i, 1); renderSlides(); onChange(); }, 'ap-btn--danger'),
        ]),
      ]);
      slidesHost.append(row);
    });
    slidesHost.append(el('button', { class: 'ap-btn ap-btn--soft', onClick: addSlide }, [icon('image'), tr('Add image')]));
    if (hero.slides.length > 1) {
      slidesHost.append(divider());
      slidesHost.append(checkboxRow(tr('Auto-play slides'), hero.autoplay !== false, (v) => { hero.autoplay = v; onChange(); }));
      slidesHost.append(field(tr('Seconds per slide'), secondsInput()));
    }
  }

  function secondsInput() {
    const inp = el('input', { class: 'ap-input', type: 'number', min: '2', max: '20', value: String(hero.interval || 5) });
    inp.addEventListener('input', () => { hero.interval = Math.max(2, Math.min(20, Number(inp.value) || 5)); onChange(); });
    return inp;
  }
  function swap(a, b) { const s = hero.slides; [s[a], s[b]] = [s[b], s[a]]; renderSlides(); onChange(); }
  function addSlide() {
    pickImage(async (f) => { const image = await pictureOf(f, 1600); if (!image) return; hero.slides.push({ image, title: '', subtitle: '' }); renderSlides(); onChange(); });
  }

  renderSlides();

  return [
    checkboxRow(tr('Show hero on this page'), hero.enabled !== false, (v) => { hero.enabled = v; onChange(); }),
    field(tr('Headline'), titleInput, tr('Only used when there\'s no photo below — once you add one, each slide gets its own headline instead.')),
    field(tr('Subtitle'), subtitleInput, tr('Same here — a photo\'s own caption takes over from this.')),
    divider(),
    subhead(tr('Layout')),
    field(tr('Width'), segmented([{ value: 'boxed', label: tr('Boxed') }, { value: 'stretched', label: tr('Stretched') }],
      hero.layout || (hero.slides.length ? 'stretched' : 'boxed'), (v) => { hero.layout = v; onChange(); }),
      tr('Stretched runs the hero edge-to-edge; Boxed keeps it inside the page margins like the rest of your content.')),
    field(tr('Minimum height (pixels)'), textInput(String(hero.minHeight || ''), (v) => { hero.minHeight = v ? Math.max(80, Math.min(800, Number(v) || 0)) : null; onChange(); }, { type: 'number', placeholder: tr('Auto') }),
      tr('Leave blank to size automatically based on your content.')),
    divider(),
    subhead(tr('Text design')),
    field(tr('Alignment'), segmented([{ value: 'left', label: tr('Left') }, { value: 'center', label: tr('Center') }, { value: 'right', label: tr('Right') }], hero.align || 'left', (v) => { hero.align = v; onChange(); })),
    field(tr('Vertical position'), segmented([{ value: 'top', label: tr('Top') }, { value: 'center', label: tr('Middle') }, { value: 'bottom', label: tr('Bottom') }], hero.vAlign || 'bottom', (v) => { hero.vAlign = v; onChange(); })),
    field(tr('Headline size'), segmented([{ value: 's', label: 'S' }, { value: 'm', label: 'M' }, { value: 'l', label: 'L' }, { value: 'xl', label: 'XL' }], hero.size || 'xl', (v) => { hero.size = v; onChange(); })),
    field(tr('Headline font'), selectInput([{ value: 'default', label: tr('Theme default') }, { value: 'serif', label: tr('Serif') }, { value: 'sans', label: tr('Sans') }, { value: 'display', label: tr('Display') }, { value: 'mono', label: tr('Mono') }], hero.font || 'default', (v) => { hero.font = v; onChange(); })),
    el('div', { class: 'ap-field' }, [
      el('label', { class: 'ap-label', text: tr('Text color') }),
      el('div', { class: 'ap-row' }, [
        colorInput(hero.textColor || '#ffffff', (v) => { hero.textColor = v; onChange(); }),
        el('button', { class: 'ap-btn ap-btn--ghost ap-btn--sm', text: tr('Auto'), onClick: () => { hero.textColor = null; onChange(); } }),
      ]),
    ]),
    divider(),
    slidesHost,
  ];
}

function iconBtn(ic, title, on, extra = '') {
  return el('button', { class: 'ap-btn ap-btn--icon ap-btn--sm ' + extra, title, 'aria-label': title, onClick: on }, [icon(ic)]);
}
