// Bag photo pipeline, all in the browser: downscale, cut the background out,
// trim to the bag, re-encode small. The photo never leaves the device until saved.
//
// Cutout uses @imgly/background-removal (AGPL-3.0), loaded on demand from a CDN.
// First use downloads the model (tens of MB), then the browser caches it.
const LIB = 'https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.7.0/+esm';
let libPromise = null;

function loadBitmap(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob), img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That file is not an image the browser can read')); };
    img.src = url;
  });
}
function toCanvas(img, max) {
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * s)); c.height = Math.max(1, Math.round(img.naturalHeight * s));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c;
}
// Crop transparent margins so every bag fills its card the same way.
function trim(c) {
  const ctx = c.getContext('2d'), { width: w, height: h } = c, d = ctx.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 12) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return c;
  const pad = 8, o = document.createElement('canvas');
  o.width = x1 - x0 + 1 + pad * 2; o.height = y1 - y0 + 1 + pad * 2;
  o.getContext('2d').drawImage(c, x0, y0, x1 - x0 + 1, y1 - y0 + 1, pad, pad, x1 - x0 + 1, y1 - y0 + 1);
  return o;
}
function encode(c, alpha) {
  if (!alpha) return c.toDataURL('image/jpeg', 0.85);
  const webp = c.toDataURL('image/webp', 0.9);
  return webp.startsWith('data:image/webp') ? webp : c.toDataURL('image/png');
}

/** @returns {Promise<{dataUrl:string, cut:boolean, error?:string}>} */
export async function prepareBagPhoto(file, { cutout = true, onStatus = () => {}, onProgress = () => {} } = {}) {
  if (!/^image\//.test(file.type)) throw new Error('Choose an image file');
  if (file.size > 25 * 1024 * 1024) throw new Error('That photo is over 25 MB');
  onStatus('Looks great, sprucing it up a bit…');
  const small = toCanvas(await loadBitmap(file), 1024);
  if (cutout) {
    try {
      onStatus('Looks great, sprucing it up a bit…');
      libPromise = libPromise || import(/* @vite-ignore */ LIB);
      const lib = await libPromise, removeBackground = lib.removeBackground || lib.default;
      const src = await new Promise((res) => small.toBlob(res, 'image/png'));
      // If the cutout stalls (slow or blocked model download), keep the original photo after 60 s.
      // Real progress only exists for the model download (first use); it fills the first half.
      const files = new Map();
      const progress = (key, cur, total) => {
        if (!/^fetch/.test(key) || !total) return;
        files.set(key, cur / total);
        onProgress(0.5 * ([...files.values()].reduce((a, b) => a + b, 0) / files.size));
      };
      // Run the model in a web worker so the page (and the form) keeps scrolling while it works.
      // If the browser can't start the worker, fall back to running it on the page.
      const run = async () => { try { return await removeBackground(src, { progress, proxyToWorker: true }); } catch (e) { return removeBackground(src, { progress }); } };
      const out = await Promise.race([run(), new Promise((_, rej) => setTimeout(() => rej(new Error('Background cleanup timed out')), 60000))]);
      const cutCanvas = trim(toCanvas(await loadBitmap(out), 720));
      return { dataUrl: encode(cutCanvas, true), cut: true };
    } catch (e) {
      libPromise = null;
      return { dataUrl: encode(toCanvas(await loadBitmap(file), 720), false), cut: false, error: e.message || String(e) };
    }
  }
  return { dataUrl: encode(toCanvas(await loadBitmap(file), 720), false), cut: false };
}
