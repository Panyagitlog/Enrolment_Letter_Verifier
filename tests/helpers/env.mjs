// Node-side wiring for tests: PDF.js (legacy build), canvas, Tesseract with local language data.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { createCanvas } from "@napi-rs/canvas";
import { createWorker } from "tesseract.js";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { createOcrEngine } from "../../src/features/ocr/ocrEngine.js";

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, "../..");
export const FIXTURES = path.join(ROOT, "tests/fixtures");
const require = createRequire(import.meta.url);
export { pdfjs, createCanvas };
export const pdfStandardFonts = path.join(path.dirname(require.resolve("pdfjs-dist/package.json")), "standard_fonts") + path.sep;
export const makeDeps = (extra = {}) => ({ pdfjs, createCanvas: (w, h) => createCanvas(w, h), pdfOptions: { standardFontDataUrl: pdfStandardFonts }, ...extra });
export function makeOcrEngine() {
  const langPath = path.join(ROOT, "node_modules/@tesseract.js-data/eng/4.0.0_best_int");
  return createOcrEngine({ createWorker, workerOptions: { langPath, gzip: true, cachePath: path.join(ROOT, "node_modules/.cache/tess"), cacheMethod: "write" }, toImage: (c) => c.toBuffer("image/png") });
}
export const readFixture = (...p) => new Uint8Array(fs.readFileSync(path.join(FIXTURES, ...p)));
