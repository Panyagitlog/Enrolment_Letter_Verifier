// Builds an image-only ("scanned") PDF from a searchable one, optionally rotated, noisy or blurred. Deterministic.
import { jsPDF } from "jspdf";
import { createCanvas } from "@napi-rs/canvas";
import { pdfjs, pdfStandardFonts } from "./env.mjs";
function rng(seed) { let s = seed >>> 0; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
export async function rasterisePdf(bytes, { dpi = 200, rotateDeg = 0, noise = 0, blur = 0, quality = 0.8, seed = 7, contrast = 1 } = {}) {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), standardFontDataUrl: pdfStandardFonts, verbosity: 0 }).promise;
  const pg = await doc.getPage(1);
  const vp = pg.getViewport({ scale: dpi / 72 });
  const base = createCanvas(Math.ceil(vp.width), Math.ceil(vp.height));
  const bctx = base.getContext("2d");
  bctx.fillStyle = "#fff"; bctx.fillRect(0, 0, base.width, base.height);
  await pg.render({ canvasContext: bctx, viewport: vp }).promise;
  const out = createCanvas(base.width, base.height);
  const ctx = out.getContext("2d");
  ctx.fillStyle = "#f4f2ee"; ctx.fillRect(0, 0, out.width, out.height);
  ctx.save(); ctx.translate(out.width / 2, out.height / 2); ctx.rotate((rotateDeg * Math.PI) / 180);
  if (blur) ctx.filter = `blur(${blur}px)`;
  ctx.drawImage(base, -base.width / 2, -base.height / 2); ctx.restore();
  if (noise || contrast !== 1) {
    const img = ctx.getImageData(0, 0, out.width, out.height);
    const r = rng(seed);
    for (let i = 0; i < img.data.length; i += 4) {
      const n = (r() - 0.5) * noise;
      for (let c = 0; c < 3; c++) img.data[i + c] = Math.max(0, Math.min(255, (img.data[i + c] - 128) * contrast + 128 + n));
    }
    ctx.putImageData(img, 0, 0);
  }
  const jpeg = out.toBuffer("image/jpeg", Math.round(quality * 100));
  const w = (out.width / dpi) * 25.4, h = (out.height / dpi) * 25.4;
  const pdf = new jsPDF({ unit: "mm", format: [w, h], orientation: w > h ? "l" : "p" });
  pdf.addImage(jpeg, "JPEG", 0, 0, w, h);
  await doc.destroy();
  return new Uint8Array(pdf.output("arraybuffer"));
}
