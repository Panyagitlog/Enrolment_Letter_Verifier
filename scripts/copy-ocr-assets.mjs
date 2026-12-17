// Copies OCR / PDF.js runtime files into public/ so the app works fully offline.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const nm = (...p) => path.join(root, "node_modules", ...p);
const out = (...p) => path.join(root, "public", ...p);
const copy = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); };
copy(nm("tesseract.js", "dist", "worker.min.js"), out("ocr", "worker.min.js"));
for (const f of fs.readdirSync(nm("tesseract.js-core"))) if (/^tesseract-core.*\.wasm\.js$/.test(f)) copy(nm("tesseract.js-core", f), out("ocr", "core", f));
copy(nm("@tesseract.js-data", "eng", "4.0.0", "eng.traineddata.gz"), out("ocr", "lang", "eng.traineddata.gz"));
for (const dir of ["standard_fonts", "cmaps"]) {
  const src = nm("pdfjs-dist", dir);
  if (!fs.existsSync(src)) continue;
  for (const f of fs.readdirSync(src)) copy(path.join(src, f), out("pdfjs", dir, f));
}
console.log("OCR and PDF.js assets copied to public/");
