// Browser-side wiring for PDF.js and Tesseract.js. All files are served locally (app://); nothing is downloaded.
import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { createWorker } from "tesseract.js";
import { createOcrEngine } from "../features/ocr/ocrEngine.js";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
const base = (p) => new URL(p, document.baseURI).href;
export { pdfjs };
export const createCanvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
export const pdfOptions = () => ({ standardFontDataUrl: base("./pdfjs/standard_fonts/"), cMapUrl: base("./pdfjs/cmaps/"), cMapPacked: true });
export function newOcrEngine() {
  return createOcrEngine({ createWorker, workerOptions: { workerPath: base("./ocr/worker.min.js"), corePath: base("./ocr/core/"), langPath: base("./ocr/lang/"), gzip: true, workerBlobURL: false, cacheMethod: "none" } });
}
