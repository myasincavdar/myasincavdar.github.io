// Draws the avatar as coloured ASCII on a canvas.
// On load the characters settle into place once, then a few of them shimmer.
// The pointer brightens the characters near it.
(() => {
  const canvas = document.querySelector(".helmet");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const RAMP = " .:-=+*#%@";
  const STAR = ".";
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const SETTLE_MS = 1500;
  const TWINKLE_MS = 380;
  const FRAME_MS = 50;
  const LENS = 6; // pointer radius, in cells

  let source = null;
  let cells = [];
  let cols = 0;
  let rows = 0;
  let cw = 0;
  let ch = 0;
  let fontPx = 0;
  let dpr = 1;
  let startedAt = 0;
  let settled = false;
  let lastFrame = 0;
  let raf = 0;
  let onScreen = true;
  let pointer = null;

  const rand = (n) => Math.floor(Math.random() * n);

  function build() {
    const box = canvas.getBoundingClientRect();
    if (!box.width || !source) return false;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(box.width * dpr);
    canvas.height = Math.round(box.height * dpr);

    fontPx = Math.max(7, Math.min(13, box.width / 38)) * dpr;
    cw = fontPx * 0.62;
    ch = fontPx * 1.08;
    cols = Math.floor(canvas.width / cw);
    rows = Math.floor(canvas.height / ch);

    const probe = document.createElement("canvas");
    probe.width = cols;
    probe.height = rows;
    const pctx = probe.getContext("2d", { willReadFrequently: true });
    pctx.imageSmoothingQuality = "high";
    pctx.drawImage(source, 0, 0, cols, rows);
    const data = pctx.getImageData(0, 0, cols, rows).data;

    cells = new Array(cols * rows);
    for (let i = 0; i < cols * rows; i++) {
      const r = data[i * 4];
      const g = data[i * 4 + 1];
      const b = data[i * 4 + 2];
      const a = data[i * 4 + 3] / 255;
      const lum = ((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255) * a;
      const row = Math.floor(i / cols);

      if (lum < 0.07) {
        // Empty sky: a few faint stars.
        cells[i] = Math.random() < 0.018
          ? { star: true, phase: Math.random() * Math.PI * 2 }
          : null;
        continue;
      }

      const level = Math.min(RAMP.length - 1, Math.max(1, Math.round(Math.pow(lum, 0.75) * (RAMP.length - 1))));
      // Push the nebula colours apart a little, then lift them so they read on the dark page.
      const mean = (r + g + b) / 3;
      const sr = Math.max(0, mean + (r - mean) * 1.7);
      const sg = Math.max(0, mean + (g - mean) * 1.7);
      const sb = Math.max(0, mean + (b - mean) * 1.7);
      const top = Math.max(sr, sg, sb) || 1;
      const k = (165 + 90 * Math.min(1, lum * 1.4)) / top;
      const c = (v) => Math.min(255, Math.round(v * k));
      cells[i] = {
        level,
        rgb: `${c(sr)},${c(sg)},${c(sb)}`,
        lockAt: Math.random() * 850 + (row / rows) * 550,
        twinkleUntil: 0,
        twinkleShift: 0,
      };
    }

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `600 ${fontPx}px Recursive, ui-monospace, Consolas, monospace`;
    return true;
  }

  function lensBoost(i) {
    if (!pointer) return 0;
    const x = (i % cols) - pointer.x;
    const y = (Math.floor(i / cols) - pointer.y) * (ch / cw);
    const d = Math.hypot(x, y);
    return d < LENS ? 1 - d / LENS : 0;
  }

  function drawCell(i, now) {
    const cell = cells[i];
    const x = (i % cols) * cw;
    const y = Math.floor(i / cols) * ch;
    ctx.clearRect(x, y, cw, ch);
    if (!cell) return;

    if (cell.star) {
      const glow = settled && !reduceMotion.matches
        ? 0.25 + 0.2 * Math.sin(now / 900 + cell.phase)
        : 0.3;
      ctx.fillStyle = `rgba(163,160,191,${glow})`;
      ctx.fillText(STAR, x + cw / 2, y + ch / 2);
      return;
    }

    const boost = lensBoost(i);
    let level = cell.level;
    let alpha = 0.78 + 0.22 * boost;

    if (!settled && now - startedAt < cell.lockAt) {
      level = 1 + rand(RAMP.length - 1);
      alpha = 0.3;
    } else if (cell.twinkleUntil > now) {
      level = Math.min(RAMP.length - 1, Math.max(1, level + cell.twinkleShift));
    }
    if (boost > 0.25) level = Math.min(RAMP.length - 1, level + 1);

    ctx.fillStyle = `rgba(${cell.rgb},${alpha})`;
    ctx.fillText(RAMP[level], x + cw / 2, y + ch / 2);
  }

  function drawAll(now) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < cells.length; i++) drawCell(i, now);
  }

  function lensCells(p) {
    if (!p) return [];
    const out = [];
    const reach = Math.ceil(LENS);
    for (let y = Math.max(0, Math.floor(p.y - reach)); y <= Math.min(rows - 1, Math.ceil(p.y + reach)); y++) {
      for (let x = Math.max(0, Math.floor(p.x - reach)); x <= Math.min(cols - 1, Math.ceil(p.x + reach)); x++) {
        out.push(y * cols + x);
      }
    }
    return out;
  }

  function frame(now) {
    raf = 0;
    if (!onScreen || document.hidden) return;
    if (now - lastFrame < FRAME_MS) {
      raf = requestAnimationFrame(frame);
      return;
    }
    lastFrame = now;

    if (!settled) {
      drawAll(now);
      if (now - startedAt > SETTLE_MS) {
        settled = true;
        drawAll(now);
      }
    } else {
      // Shimmer: nudge a handful of characters, redraw only what changed.
      const picks = Math.max(1, Math.round(cells.length * 0.003));
      for (let n = 0; n < picks; n++) {
        const i = rand(cells.length);
        const cell = cells[i];
        if (cell && !cell.star) {
          cell.twinkleUntil = now + TWINKLE_MS;
          cell.twinkleShift = Math.random() < 0.5 ? -1 : 1;
        }
      }
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        if (cell && (cell.star || cell.twinkleUntil > now - FRAME_MS * 2)) drawCell(i, now);
      }
    }
    raf = requestAnimationFrame(frame);
  }

  function run() {
    if (raf || reduceMotion.matches) return;
    raf = requestAnimationFrame(frame);
  }

  function start() {
    if (!build()) return;
    if (reduceMotion.matches) {
      settled = true;
      drawAll(performance.now());
      return;
    }
    startedAt = performance.now();
    settled = false;
    run();
  }

  function rebuild() {
    const wasSettled = settled;
    if (!build()) return;
    settled = wasSettled || reduceMotion.matches;
    drawAll(performance.now());
    run();
  }

  canvas.addEventListener("pointermove", (event) => {
    if (reduceMotion.matches || !cells.length) return;
    const box = canvas.getBoundingClientRect();
    const next = {
      x: ((event.clientX - box.left) * dpr) / cw,
      y: ((event.clientY - box.top) * dpr) / ch,
    };
    const dirty = new Set([...lensCells(pointer), ...lensCells(next)]);
    pointer = next;
    const now = performance.now();
    dirty.forEach((i) => drawCell(i, now));
  });

  canvas.addEventListener("pointerleave", () => {
    const dirty = lensCells(pointer);
    pointer = null;
    const now = performance.now();
    dirty.forEach((i) => drawCell(i, now));
  });

  new IntersectionObserver((entries) => {
    onScreen = entries[0].isIntersecting;
    if (onScreen) run();
  }).observe(canvas);

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) run();
  });

  let resizeTimer = 0;
  new ResizeObserver(() => {
    if (!source) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(rebuild, 120);
  }).observe(canvas);

  const img = new Image();
  img.decoding = "async";
  img.onload = () => {
    source = img;
    const ready = document.fonts ? document.fonts.load("600 12px Recursive") : Promise.resolve();
    ready.catch(() => {}).then(start);
  };
  img.src = canvas.dataset.src;
})();
