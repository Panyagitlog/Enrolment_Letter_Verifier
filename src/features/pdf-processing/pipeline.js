// Hybrid extraction: (1) open PDF and classify corrupted/encrypted files, (2) read embedded text with PDF.js,
// (3) only when a required field is missing (or the page has no usable text) render the page and run OCR with
// preprocessing and retries, (4) merge, keeping origin (native/OCR) and confidence of every value.
// Environment specifics (PDF.js build, canvas, OCR worker) are injected so the same code runs in Electron and in Node tests.
import { FIELDS } from "../verification/fields.js";
import { parseLetter } from "../verification/letterParser.js";
import { validateValue } from "../verification/engine.js";
import { normText, normId, normAadhaar } from "../verification/normalize.js";
import { groupBoxesIntoLines, boxesFromPdfJsItems, boxesFromOcrWords } from "./lineBuilder.js";
import { preprocessCanvas, releaseCanvas } from "../ocr/preprocess.js";
import { PdfProcessingError, CancelledError } from "./errors.js";

export const QUALITY_PLANS = {
  fast: [{ dpi: 200, binarize: false, psm: 6 }],
  balanced: [{ dpi: 300, binarize: false, psm: 6 }, { dpi: 300, binarize: true, psm: 4 }],
  accurate: [{ dpi: 300, binarize: false, psm: 6 }, { dpi: 300, binarize: true, psm: 4 }, { dpi: 400, binarize: false, psm: 11 }, { dpi: 300, binarize: false, psm: 6, rotate: 180 }, { dpi: 300, binarize: false, psm: 6, rotate: 90 }, { dpi: 300, binarize: false, psm: 6, rotate: 270 }],
};
export const DEFAULT_PIPELINE_OPTIONS = {
  quality: "balanced", maxPages: 6, maxOcrPages: 3, confidenceThreshold: 80, minNativeChars: 40, maxPixels: 28_000_000,
  requiredKeys: ["enrolmentNumber", "studentName", "aadhaarNumber"],
};
const checkAbort = (signal) => { if (signal?.aborted) throw new CancelledError(); };

export async function sha256Hex(bytes) {
  const d = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
/** Hide 12-digit Aadhaar-like numbers in any text that is shown or stored. */
export const maskDigitsInText = (text) => String(text ?? "").replace(/\b(\d{4})[ -]?(\d{4})[ -]?(\d{4})\b/g, "XXXX XXXX $3");

const normForKey = (key, v) => (key === "enrolmentNumber" ? normId(v) : key === "aadhaarNumber" ? normAadhaar(v) : normText(v));
function fieldIsGood(key, f, threshold) {
  if (!f?.found || !f.value) return false;
  if (validateValue(key, f.value)) return false;
  if (f.source === "ocr" && (f.confidence == null || f.confidence < threshold)) return false;
  return true;
}
const allGood = (parsed, threshold, keys) => keys.every((k) => fieldIsGood(k, parsed.fields[k], threshold));
const anyMissing = (parsed, keys) => keys.some((k) => !parsed.fields[k].found);

/** Two OCR passes over the SAME page: a disagreement lowers confidence so the value gets reviewed. */
function mergeAttempts(a, b) {
  const fields = {};
  for (const { key } of FIELDS) {
    const x = a.fields[key], y = b.fields[key];
    if (!x.found) { fields[key] = y; continue; }
    if (!y.found) { fields[key] = x; continue; }
    const xv = !validateValue(key, x.value), yv = !validateValue(key, y.value);
    let pick = x;
    if (xv !== yv) pick = xv ? x : y;
    else if ((y.confidence ?? 0) > (x.confidence ?? 0)) pick = y;
    const other = pick === x ? y : x;
    if (normForKey(key, x.value) !== normForKey(key, y.value)) fields[key] = { ...pick, confidence: Math.min(pick.confidence ?? 0, 70), notes: [...pick.notes, `Another OCR pass read “${other.value}”; check this value.`] };
    else fields[key] = { ...pick, confidence: Math.max(pick.confidence ?? 0, other.confidence ?? 0) };
  }
  return { fields, labelsFound: Math.max(a.labelsFound, b.labelsFound) };
}
function mergePages(a, b) {
  const fields = {};
  for (const { key } of FIELDS) { const x = a.fields[key], y = b.fields[key]; fields[key] = !x.found ? y : { ...x, candidates: [...x.candidates, ...y.candidates] }; }
  return { fields, labelsFound: a.labelsFound + b.labelsFound };
}
function mergeNativeAndOcr(native, ocr) {
  if (!ocr) return native;
  const fields = {};
  for (const { key } of FIELDS) { const n = native.fields[key]; fields[key] = n.found && n.value ? n : ocr.fields[key]; }
  return { fields, labelsFound: native.labelsFound + ocr.labelsFound };
}
async function renderPage(page, dpi, deps, maxPixels, rotation = 0) {
  let scale = dpi / 72;
  const vp0 = page.getViewport({ scale, rotation });
  const px = vp0.width * vp0.height;
  if (px > maxPixels) scale *= Math.sqrt(maxPixels / px);
  const viewport = page.getViewport({ scale, rotation });
  const canvas = deps.createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  return canvas;
}
function classifyOpenError(e) {
  const name = e?.name || "", msg = String(e?.message || e);
  if (name === "PasswordException") return new PdfProcessingError("The PDF is password-protected / encrypted and cannot be read.", "unreadable", "ENCRYPTED");
  if (name === "InvalidPDFException") return new PdfProcessingError("The file is corrupted or is not a valid PDF.", "unreadable", "CORRUPTED");
  if (name === "MissingPDFException") return new PdfProcessingError("The PDF file could not be found.", "unreadable", "MISSING");
  return new PdfProcessingError(`The PDF could not be opened: ${msg}`, "unreadable", "UNREADABLE");
}

/**
 * @param {Uint8Array} bytes
 * @param {{pdfjs:any, createCanvas:(w:number,h:number)=>any, ocr?:any, onProgress?:Function, signal?:AbortSignal, pdfOptions?:object}} deps
 */
export async function extractFromPdf(bytes, deps, options = {}) {
  const opt = { ...DEFAULT_PIPELINE_OPTIONS, ...options };
  const { pdfjs, signal, onProgress } = deps;
  const say = (p) => { try { onProgress?.(p); } catch { /* UI errors must not break processing */ } };
  checkAbort(signal);
  if (!bytes || bytes.length < 8) throw new PdfProcessingError("The file is empty or too small to be a PDF.", "unreadable", "EMPTY");
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, Math.min(bytes.length, 1024)));
  if (!head.includes("%PDF-")) throw new PdfProcessingError("The file is not a PDF document (missing %PDF header).", "unreadable", "NOT_PDF");

  let pdf;
  say({ stage: "open", message: "Opening PDF" });
  try { pdf = await pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, verbosity: 0, ...(deps.pdfOptions || {}) }).promise; }
  catch (e) { throw classifyOpenError(e); }

  const warnings = [];
  const meta = { pages: pdf.numPages, ocrPages: 0, usedOcr: false, attempts: 0, nativeChars: 0, warnings };
  try {
    if (!pdf.numPages) throw new PdfProcessingError("The PDF has no pages.", "unreadable", "NO_PAGES");
    const pageLimit = Math.min(pdf.numPages, opt.maxPages);
    if (pdf.numPages > pageLimit) warnings.push(`Only the first ${pageLimit} of ${pdf.numPages} pages were examined.`);

    const nativeLines = [];
    for (let p = 1; p <= pageLimit; p++) {
      checkAbort(signal);
      say({ stage: "text", page: p, pages: pageLimit, message: `Reading text, page ${p}/${pageLimit}` });
      const page = await pdf.getPage(p);
      const content = await page.getTextContent();
      const lines = groupBoxesIntoLines(boxesFromPdfJsItems(content.items), { source: "native", page: p });
      nativeLines.push(...lines);
      meta.nativeChars += lines.reduce((n, l) => n + l.text.replace(/\s/g, "").length, 0);
      page.cleanup();
    }
    const nativeParsed = parseLetter(nativeLines);
    const allText = nativeLines.map((l) => l.text).join(" ");
    const okChars = (allText.match(/[\p{L}\p{N}\s.,:;/()\-&']/gu) || []).length;
    const garbled = allText.length > 50 && okChars / allText.length < 0.8;
    const needOcr = meta.nativeChars < opt.minNativeChars || garbled || anyMissing(nativeParsed, opt.requiredKeys);

    let ocrParsed = null, rawLines = nativeLines;
    if (needOcr) {
      if (!deps.ocr) warnings.push("Some fields are missing and OCR is not available, so image-only pages were not read.");
      else {
        meta.usedOcr = true;
        const plan = QUALITY_PLANS[opt.quality] ?? QUALITY_PLANS.balanced;
        const ocrLines = [];
        const ocrLimit = Math.min(pageLimit, opt.maxOcrPages);
        for (let p = 1; p <= ocrLimit; p++) {
          checkAbort(signal);
          const page = await pdf.getPage(p);
          let pageBest = null;
          for (let a = 0; a < plan.length; a++) {
            checkAbort(signal);
            const step = plan[a];
            if (step.rotate && (pageBest?.labelsFound ?? 0) > 0) continue;
            say({ stage: "ocr", page: p, pages: ocrLimit, attempt: a + 1, message: `OCR page ${p}/${ocrLimit} (pass ${a + 1}/${plan.length})` });
            let raw = null, prepared = null;
            try {
              raw = await renderPage(page, step.dpi, deps, opt.maxPixels, step.rotate || 0);
              prepared = preprocessCanvas(raw, { createCanvas: deps.createCanvas, binarize: step.binarize, deskew: true });
              checkAbort(signal);
              const data = await deps.ocr.recognize(prepared.canvas, { psm: step.psm });
              meta.attempts++;
              let boxes = boxesFromOcrWords(data.words);
              if (!boxes.length && data.text) boxes = String(data.text).split(/\n/).filter((t) => t.trim()).map((t, i) => ({ text: t.trim(), x0: 0, x1: t.length * 10, y: i * 30, h: 24, conf: data.confidence ?? null }));
              const lines = groupBoxesIntoLines(boxes, { source: "ocr", page: p });
              const parsed = parseLetter(lines);
              if (!pageBest) { pageBest = parsed; pageBest.lines = lines; }
              else if (parsed.labelsFound > 0) { const m = mergeAttempts(pageBest, parsed); m.lines = parsed.labelsFound >= pageBest.labelsFound ? lines : pageBest.lines; pageBest = m; }
              if (allGood(pageBest, opt.confidenceThreshold, opt.requiredKeys)) break;
            } finally { releaseCanvas(raw); releaseCanvas(prepared?.canvas); }
          }
          page.cleanup();
          if (pageBest) {
            ocrParsed = ocrParsed ? mergePages(ocrParsed, pageBest) : pageBest;
            ocrLines.push(...(pageBest.lines ?? []));
            meta.ocrPages++;
            if (allGood(mergeNativeAndOcr(nativeParsed, ocrParsed), opt.confidenceThreshold, opt.requiredKeys)) break;
          }
        }
        if (ocrLines.length) rawLines = [...nativeLines, ...ocrLines];
        if (!ocrParsed || ocrParsed.labelsFound === 0) warnings.push("OCR could not find any recognisable field labels on the page(s).");
      }
    }
    const final = mergeNativeAndOcr(nativeParsed, ocrParsed);
    const rawText = maskDigitsInText(rawLines.map((l) => l.text.replace(/ {3,}/g, "    ")).join("\n")).slice(0, 30000);
    return { fields: final.fields, meta: { ...meta, labelsFound: final.labelsFound, garbledText: garbled }, rawText };
  } catch (e) {
    if (e instanceof PdfProcessingError || e instanceof CancelledError || e?.name === "OcrUnavailableError") throw e;
    throw new PdfProcessingError(`Unexpected error while reading the PDF: ${e?.message || e}`, "processing", "PROCESSING_ERROR");
  } finally { try { await pdf.destroy(); } catch { /* ignore */ } }
}
