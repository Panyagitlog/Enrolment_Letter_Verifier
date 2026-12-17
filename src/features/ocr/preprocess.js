// Image preprocessing for OCR: grayscale, contrast stretch, adaptive threshold, deskew. Works in the renderer and in Node tests.
export function toGray(rgba, width, height) {
  const g = new Uint8ClampedArray(width * height);
  for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (rgba[i] * 299 + rgba[i + 1] * 587 + rgba[i + 2] * 114) / 1000;
  return g;
}
export function stretchContrast(gray, loPct = 1, hiPct = 99) {
  const hist = new Uint32Array(256);
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
  const total = gray.length;
  let acc = 0, lo = 0, hi = 255;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= (total * loPct) / 100) { lo = v; break; } }
  acc = 0;
  for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= (total * (100 - hiPct)) / 100) { hi = v; break; } }
  if (hi - lo < 16) return gray;
  const out = new Uint8ClampedArray(gray.length);
  const scale = 255 / (hi - lo);
  for (let i = 0; i < gray.length; i++) out[i] = Math.max(0, Math.min(255, (gray[i] - lo) * scale));
  return out;
}
export function otsuThreshold(gray) {
  const hist = new Uint32Array(256);
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
  const total = gray.length;
  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * hist[t];
  let sumB = 0, wB = 0, max = 0, thr = 127;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > max) { max = between; thr = t; }
  }
  return thr;
}
/** Bradley adaptive threshold (integral image) – copes with uneven lighting. */
export function adaptiveThreshold(gray, width, height, windowDiv = 16, t = 0.15) {
  const integral = new Float64Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      row += gray[y * width + x];
      integral[(y + 1) * (width + 1) + (x + 1)] = integral[y * (width + 1) + (x + 1)] + row;
    }
  }
  const s = Math.max(8, Math.floor(width / windowDiv));
  const out = new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - s), y1 = Math.min(height - 1, y + s);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - s), x1 = Math.min(width - 1, x + s);
      const count = (x1 - x0 + 1) * (y1 - y0 + 1);
      const sum = integral[(y1 + 1) * (width + 1) + (x1 + 1)] - integral[y0 * (width + 1) + (x1 + 1)] - integral[(y1 + 1) * (width + 1) + x0] + integral[y0 * (width + 1) + x0];
      out[y * width + x] = gray[y * width + x] * count <= sum * (1 - t) ? 0 : 255;
    }
  }
  return out;
}
/** Estimate page skew in degrees via projection-profile variance. */
export function estimateSkewAngle(gray, width, height, maxAngle = 6) {
  const step = Math.max(1, Math.floor(Math.max(width, height) / 1000));
  const thr = otsuThreshold(gray);
  const pts = [];
  for (let y = 0; y < height; y += step) for (let x = 0; x < width; x += step) if (gray[y * width + x] < thr) pts.push(x / step, y / step);
  if (pts.length < 200) return 0;
  const h = Math.ceil(height / step), w = Math.ceil(width / step);
  const bins = new Int32Array(h + w + 8);
  const off = Math.ceil(w) + 4;
  const score = (deg) => {
    const rad = (deg * Math.PI) / 180, c = Math.cos(rad), s = Math.sin(rad);
    bins.fill(0);
    for (let i = 0; i < pts.length; i += 2) {
      const yy = Math.round(pts[i + 1] * c - pts[i] * s) + off;
      if (yy >= 0 && yy < bins.length) bins[yy]++;
    }
    let sq = 0;
    for (let i = 0; i < bins.length; i++) sq += bins[i] * bins[i];
    return sq;
  };
  let best = 0, bestScore = -1;
  for (let a = -maxAngle; a <= maxAngle + 1e-9; a += 0.5) { const sc = score(a); if (sc > bestScore) { bestScore = sc; best = a; } }
  const c0 = best;
  for (let a = c0 - 0.5; a <= c0 + 0.5 + 1e-9; a += 0.1) { const sc = score(a); if (sc > bestScore) { bestScore = sc; best = a; } }
  if (Math.abs(best) < 0.2 || bestScore < score(0) * 1.01) return 0;
  return Math.round(best * 10) / 10;
}
function putGray(ctx, gray, width, height) {
  const img = ctx.createImageData(width, height);
  for (let i = 0, j = 0; j < gray.length; i += 4, j++) { img.data[i] = img.data[i + 1] = img.data[i + 2] = gray[j]; img.data[i + 3] = 255; }
  ctx.putImageData(img, 0, 0);
}
export function preprocessCanvas(canvas, { createCanvas, binarize = false, deskew = true }) {
  const { width, height } = canvas;
  const img = canvas.getContext("2d").getImageData(0, 0, width, height);
  let gray = stretchContrast(toGray(img.data, width, height));
  const angle = deskew ? estimateSkewAngle(gray, width, height) : 0;
  if (binarize) gray = adaptiveThreshold(gray, width, height);
  const out = createCanvas(width, height);
  putGray(out.getContext("2d"), gray, width, height);
  if (angle) {
    const rotated = createCanvas(width, height);
    const rctx = rotated.getContext("2d");
    rctx.fillStyle = "#fff"; rctx.fillRect(0, 0, width, height);
    rctx.translate(width / 2, height / 2);
    rctx.rotate((-angle * Math.PI) / 180);
    rctx.drawImage(out, -width / 2, -height / 2);
    out.width = 0; out.height = 0;
    return { canvas: rotated, angle };
  }
  return { canvas: out, angle: 0 };
}
export function releaseCanvas(c) { try { if (c) { c.width = 0; c.height = 0; } } catch { /* ignore */ } }
