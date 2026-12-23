// Counter block: a static start->end number that counts up once it scrolls into view
// (Elementor-style). renderCounter() builds the at-rest DOM (showing the start value);
// mountCounters() — called from site.js's mountTab(), mirroring mountCharts/mountMaps — wires
// up the actual animation once the node is in the document.

import { el } from '../util.js';
import { icon } from '../assets/icons.js';

function fmtCounterValue(n, c) {
  const decimals = Math.max(0, Math.min(4, Number(c.decimals) || 0));
  return (c.prefix || '') + Number(n).toFixed(decimals) + (c.suffix || '');
}

export function renderCounter(block) {
  const c = block.config || {};
  const start = Number(c.start) || 0;
  const card = el('div', { class: 'ap-card ap-counter', dataset: { blockId: block.id } }, [
    (c.icon || c.iconData) ? el('div', { class: 'ap-counter__icon' }, [
      c.iconData ? el('img', { src: c.iconData, alt: '', style: { width: '22px', height: '22px', objectFit: 'contain' } }) : icon(c.icon || 'sparkles'),
    ]) : null,
    el('div', { class: 'ap-counter__value', text: fmtCounterValue(start, c) }),
    c.label ? el('div', { class: 'ap-counter__label', text: c.label }) : null,
  ]);
  card._apCounter = c;
  return card;
}

// Per-node dedupe (module-level, survives across mount passes) — mountTab() calls its mount
// functions twice in quick succession (immediate + a settle timeout), and a tab can be
// revisited; without this a counter would get a second IntersectionObserver each time.
const _seen = new WeakSet();
let _reduceMotion = null;
function prefersReducedMotion() {
  if (_reduceMotion == null) {
    try { _reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { _reduceMotion = false; }
  }
  return _reduceMotion;
}

/** `atOnce` shows the final number without counting up: paper does not scroll (print/printout.js). */
export function mountCounters(scope, { atOnce = false } = {}) {
  finishBeforePrinting();
  (scope || document).querySelectorAll('.ap-counter').forEach((card) => {
    if (_seen.has(card)) return;
    _seen.add(card);
    const c = card._apCounter;
    const valueEl = card.querySelector('.ap-counter__value');
    if (!c || !valueEl) return;
    const start = Number(c.start) || 0;
    const end = Number(c.end ?? 100);
    if (atOnce || prefersReducedMotion()) { valueEl.textContent = fmtCounterValue(end, c); return; }
    let stop = null;
    const io = new IntersectionObserver((entries) => {
      if (stop || !entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      stop = animate(valueEl, start, end, c);
    }, { threshold: 0.4 });
    io.observe(card);
    card._apFinish = () => { io.disconnect(); if (stop) stop(); else valueEl.textContent = fmtCounterValue(end, c); };
  });
}

// A page printed from the browser: a counter nobody had scrolled to yet printed its start value,
// usually 0 (3.24.0). Counters on a page that is not shown keep theirs, and still count up later.
let _printWired = false;
function finishBeforePrinting() {
  if (_printWired || typeof window === 'undefined') return;
  _printWired = true;
  window.addEventListener('beforeprint', () => document.querySelectorAll('.ap-counter').forEach((card) => {
    if (!card.closest('[hidden]')) card._apFinish?.();
  }));
}

// Counts up, and returns what ends it at the final number.
function animate(valueEl, start, end, c) {
  const duration = Math.max(200, Number(c.duration) || 1400);
  const t0 = performance.now();
  let done = false;
  function finish() {
    if (done) return;
    done = true;
    valueEl.textContent = fmtCounterValue(end, c);
  }
  function tick(now) {
    if (done) return;
    const p = Math.min(1, (now - t0) / duration);
    if (p >= 1) { finish(); return; }
    const eased = 1 - Math.pow(1 - p, 3); // ease-out cubic
    valueEl.textContent = fmtCounterValue(start + (end - start) * eased, c);
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
  // Safety net: rAF never fires while the page is not compositing (an inactive Grist tab, a
  // background preview). Without this the counter would sit on its START value — a card reading
  // a permanent "0 Block types" — because the animation that was going to fill it never ran.
  // setTimeout does fire when backgrounded, so it snaps to the real number.
  setTimeout(finish, duration + 120);
  return finish;
}
