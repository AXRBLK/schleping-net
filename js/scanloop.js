// "Scan line" loop shown while a bag photo is being cleaned up.
// The schleper's own photo is drawn pixelated; a neon line sweeps across it, and the side it
// has passed shows finer pixels, as if cleaned. The sweep reverses each pass and loops until
// stop() is called. Honors prefers-reduced-motion (static pixelated photo, no sweep).
const SIZE = 216;

export function startScanLoop(host, file) {
  const css = getComputedStyle(document.documentElement);
  const neon = css.getPropertyValue('--neon').trim() || '#39ff14';
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cv = document.createElement('canvas');
  cv.width = cv.height = SIZE;
  cv.className = 'scan-loop';
  cv.setAttribute('aria-hidden', 'true');
  host.prepend(cv);
  const ctx = cv.getContext('2d');
  let raf = 0, stopped = false, coarse = null, fine = null;

  // Pre-render the photo at two pixel sizes so each frame is just two clipped copies.
  const pixelate = (img, n) => {
    const w = img.naturalWidth, h = img.naturalHeight, s = Math.min(n / w, n / h);
    const small = document.createElement('canvas'); small.width = small.height = n;
    small.getContext('2d').drawImage(img, (n - w * s) / 2, (n - h * s) / 2, w * s, h * s);
    const big = document.createElement('canvas'); big.width = big.height = SIZE;
    const b = big.getContext('2d'); b.imageSmoothingEnabled = false; b.drawImage(small, 0, 0, SIZE, SIZE);
    return big;
  };
  const url = URL.createObjectURL(file), img = new Image();
  img.onload = () => {
    URL.revokeObjectURL(url);
    if (stopped) return;
    coarse = pixelate(img, 18); fine = pixelate(img, 72);
    if (reduce) { ctx.drawImage(coarse, 0, 0); return; }
    const t0 = performance.now(), pass = 1400;
    const frame = (now) => {
      if (stopped) return;
      const k = (now - t0) / pass, down = Math.floor(k) % 2 === 0, f = k % 1;
      const y = Math.round((down ? f : 1 - f) * SIZE);
      ctx.clearRect(0, 0, SIZE, SIZE);
      // Cleaned side: above the line going down, below it coming back up.
      const [ct, ch] = down ? [0, y] : [y, SIZE - y];
      ctx.drawImage(coarse, 0, 0);
      if (ch > 0) ctx.drawImage(fine, 0, ct, SIZE, ch, 0, ct, SIZE, ch);
      ctx.fillStyle = neon; ctx.shadowColor = neon; ctx.shadowBlur = 10;
      ctx.fillRect(0, Math.min(SIZE - 3, Math.max(0, y - 1)), SIZE, 3);
      ctx.shadowBlur = 0;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  };
  img.onerror = () => { URL.revokeObjectURL(url); cv.remove(); };
  img.src = url;

  return { stop() { stopped = true; cancelAnimationFrame(raf); cv.remove(); } };
}
