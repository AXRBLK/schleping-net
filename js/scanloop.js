// "Scan line" progress shown while a bag photo is cleaned up.
// Four passes, 25% each. Every pass sweeps a neon line across the schleper's own photo and
// leaves it sharper behind the line: 12 → 24 → 48 → 96 blocks → the full photo.
//
//   const scan = startScanLoop(box, file, (pct) => label.textContent = ...);
//   ... scan.setProgress(0.3) when real progress is known (the model download) ...
//   await scan.finish();   // runs the rest of the last pass, then removes itself
//
// Between real updates progress creeps toward 90% so the line never stalls, and never
// claims 100% until finish(). Honors prefers-reduced-motion (no sweep, label only).
const SIZE = 216, LEVELS = [12, 24, 48, 96, 0]; // 0 = full resolution

export function startScanLoop(host, file, onPercent = () => {}) {
  const css = getComputedStyle(document.documentElement);
  const neon = css.getPropertyValue('--neon').trim() || '#39ff14';
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cv = document.createElement('canvas');
  cv.width = cv.height = SIZE;
  cv.className = 'scan-loop';
  cv.setAttribute('aria-hidden', 'true');
  host.prepend(cv);
  const ctx = cv.getContext('2d');
  let raf = 0, stopped = false, layers = null, shown = 0, real = 0, done = false, last = performance.now(), lastPct = -1;
  let resolveDone; const finished = new Promise((r) => { resolveDone = r; });

  const render = (img, n) => {
    const w = img.naturalWidth, h = img.naturalHeight, out = document.createElement('canvas');
    out.width = out.height = SIZE;
    const o = out.getContext('2d');
    if (!n) { const s = Math.min(SIZE / w, SIZE / h); o.drawImage(img, (SIZE - w * s) / 2, (SIZE - h * s) / 2, w * s, h * s); return out; }
    const small = document.createElement('canvas'); small.width = small.height = n;
    const s = Math.min(n / w, n / h);
    small.getContext('2d').drawImage(img, (n - w * s) / 2, (n - h * s) / 2, w * s, h * s);
    o.imageSmoothingEnabled = false; o.drawImage(small, 0, 0, SIZE, SIZE);
    return out;
  };
  const report = () => { const pct = Math.floor(shown * 100); if (pct !== lastPct) { lastPct = pct; onPercent(pct); } };

  function frame(now) {
    if (stopped) return;
    const dt = Math.min(100, now - last); last = now;
    // Progress: never behind real progress; creeps toward 90% while waiting; runs to 100% once done.
    if (done) shown = Math.min(1, shown + dt / 900);
    else shown = Math.max(shown, real, shown + (0.9 - shown) * (dt / 5000));
    report();
    if (layers && !reduce) {
      const p = Math.min(shown, 0.9999), pass = Math.floor(p * 4), f = p * 4 - pass;
      const down = pass % 2 === 0, y = Math.round((down ? f : 1 - f) * SIZE);
      ctx.clearRect(0, 0, SIZE, SIZE);
      ctx.drawImage(layers[pass], 0, 0); // not yet swept: this pass's starting sharpness
      const [top, h] = down ? [0, y] : [y, SIZE - y]; // swept: one level sharper
      if (h > 0) ctx.drawImage(layers[pass + 1], 0, top, SIZE, h, 0, top, SIZE, h);
      if (shown < 1) { ctx.fillStyle = neon; ctx.shadowColor = neon; ctx.shadowBlur = 10; ctx.fillRect(0, Math.min(SIZE - 3, Math.max(0, y - 1)), SIZE, 3); ctx.shadowBlur = 0; }
      else ctx.drawImage(layers[4], 0, 0);
    }
    if (done && shown >= 1) { resolveDone(); return; }
    raf = requestAnimationFrame(frame);
  }

  const url = URL.createObjectURL(file), img = new Image();
  img.onload = () => { URL.revokeObjectURL(url); if (!stopped) { layers = LEVELS.map((n) => render(img, n)); if (reduce) ctx.drawImage(layers[0], 0, 0); } };
  img.onerror = () => { URL.revokeObjectURL(url); cv.remove(); };
  img.src = url;
  raf = requestAnimationFrame(frame);

  return {
    setProgress(p) { if (isFinite(p)) real = Math.max(real, Math.min(0.95, p)); },
    async finish() { done = true; if (reduce) { shown = 1; report(); resolveDone(); } await finished; stop(); },
    stop,
  };
  function stop() { stopped = true; cancelAnimationFrame(raf); cv.remove(); }
}
