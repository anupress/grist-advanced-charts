// Read an uploaded image file as a data URL, optionally downscaling it (canvas) so we don't
// store huge base64 blobs in the config. Used for every picture that is uploaded: logo, hero
// slides, icons, the Image block, photos, invoices and labels.
//
// What came out before 3.26.0 was a PNG for a PNG and a JPEG for anything else. A JPEG has no
// see-through parts, so a logo sent as SVG or WebP got a black background as soon as it had to be
// made smaller. And a file no browser can show (a photo from an iPhone in Apple's own format) was
// kept as it was and showed nothing, without a word.

import { toast } from '../util.js';
import { tr } from '../i18n.js';

/** Up to this size a drawing stays a drawing, sharp on any screen and on paper. A larger one mostly holds a photo. */
const SVG_MAX = 80 * 1024;

const read = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onerror = () => reject(new Error('unreadable'));
  reader.onload = () => resolve(reader.result);
  reader.readAsDataURL(blob);
});
const load = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('not a picture'));
  img.src = src;
});

const isSvg = (file) => /svg/i.test(file.type) || (!file.type && /\.svg$/i.test(file.name || ''));

/** The drawing with its size written on it. Without one Firefox gives it none, and draws nothing from it. */
async function sizedSvg(file) {
  const doc = new DOMParser().parseFromString(await file.text(), 'image/svg+xml'), root = doc.documentElement;
  if (!root || root.localName !== 'svg' || doc.querySelector('parsererror')) throw new Error('not a picture');
  const box = (root.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
  const own = (name) => { const v = root.getAttribute(name) || ''; return v && !v.includes('%') ? parseFloat(v) : 0; };
  let w = own('width'), h = own('height');
  if (!(w > 0 && h > 0)) {
    [w, h] = box.length === 4 && box[2] > 0 && box[3] > 0 ? [box[2], box[3]] : [300, 150];
    root.setAttribute('width', w); root.setAttribute('height', h);
  }
  return { blob: new Blob([new XMLSerializer().serializeToString(doc)], { type: 'image/svg+xml' }), w, h };
}

const seeThrough = (g, w, h) => {
  const { data } = g.getImageData(0, 0, w, h);
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true;
  return false;
};

/** The file as a data URL, no side longer than `maxPx`. Throws for a file this browser cannot show. */
export async function readFileAsDataURL(file, maxPx = 0) {
  const svg = isSvg(file) ? await sizedSvg(file) : null;
  const dataUrl = await read(svg ? svg.blob : file);
  const img = await load(dataUrl);
  if (svg && svg.blob.size <= SVG_MAX) return dataUrl;
  const width = svg ? svg.w : img.width, height = svg ? svg.h : img.height, longest = Math.max(width, height);
  // A type only some browsers know is drawn again too, or the picture would be missing for everyone else.
  const everywhere = /^image\/(png|jpe?g|gif|webp|avif)$/i.test(file.type);
  if (!svg && everywhere && (!maxPx || longest <= maxPx)) return dataUrl;
  // A drawing has no pixels of its own, so it is drawn as large as it may get.
  const scale = maxPx ? (svg ? maxPx / longest : Math.min(1, maxPx / longest)) : 1;
  const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const g = canvas.getContext('2d');
  g.drawImage(img, 0, 0, w, h);
  const png = /image\/(png|gif)/i.test(file.type) || (!/image\/jpe?g/i.test(file.type) && seeThrough(g, w, h));
  return canvas.toDataURL(png ? 'image/png' : 'image/jpeg', 0.88);
}

/** The same, for an upload button: null for a file that is no picture, once the reader was told. */
export async function pictureOf(file, maxPx = 0) {
  try { return await readFileAsDataURL(file, maxPx); }
  catch { toast(tr('This file could not be read as a picture. PNG, JPEG, WebP and SVG files work.'), 'err'); return null; }
}

// A hidden file input that calls back with the chosen file.
export function pickImage(onPick) {
  const input = document.createElement('input');
  input.type = 'file'; input.accept = 'image/*'; input.style.display = 'none';
  input.addEventListener('change', () => { const f = input.files?.[0]; if (f) onPick(f); input.remove(); });
  document.body.appendChild(input);
  input.click();
}
