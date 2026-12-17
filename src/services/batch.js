// Batch processing: reads each PDF through the bridge, extracts fields (text first, OCR when needed), supports
// pause / cancel, and evaluates results against the Excel master.
import { extractFromPdf, sha256Hex } from "../features/pdf-processing/pipeline.js";
import { isCancelled } from "../features/pdf-processing/errors.js";
import { verifyDocument, buildMasterIndex } from "../features/verification/engine.js";
import { normId } from "../features/verification/normalize.js";
import { CORE_FIELDS, FULL_FIELDS } from "../features/verification/fields.js";
import { api } from "./api.js";
import { pdfjs, createCanvas, pdfOptions, newOcrEngine } from "./runtime.js";

export const activeFieldsFor = (mode) => (mode === "full" ? FULL_FIELDS : CORE_FIELDS);
export const requiredKeysFor = (mode) => ["enrolmentNumber", "studentName", ...activeFieldsFor(mode)];
export const verifySettings = (s) => ({ reviewLowConfidence: s.reviewLowConfidence, ocrConfidenceThreshold: s.ocrConfidenceThreshold, dateOrder: s.dateOrder, aadhaarChecksum: s.aadhaarChecksum, activeFields: activeFieldsFor(s.fieldMode) });

export function masterFor(excel, mode) {
  if (!excel) return null;
  return { index: buildMasterIndex(excel.records), missingColumns: requiredKeysFor(mode).filter((k) => !(k in excel.columns)) };
}

/** Final result of every document (duplicates are judged across the whole batch). */
export function evaluateAll(docs, excel, settings) {
  const master = masterFor(excel, settings.fieldMode);
  if (!master) return [];
  const vs = verifySettings(settings);
  const firstByHash = new Map(), dupOf = new Map(), enrolGroups = new Map();
  const effEnrol = (d) => normId(d.reviews?.enrolmentNumber?.confirmedValue || d.extraction?.fields?.enrolmentNumber?.value || "");
  for (const d of docs) {
    if (!d.extraction) continue;
    if (d.hash && firstByHash.has(d.hash)) { dupOf.set(d.id, firstByHash.get(d.hash)); continue; }
    if (d.hash) firstByHash.set(d.hash, d.name);
    const k = effEnrol(d);
    if (k) enrolGroups.set(k, [...(enrolGroups.get(k) ?? []), d]);
  }
  return docs.filter((d) => d.state === "done" || d.state === "failed").map((d) => {
    const same = d.extraction && !dupOf.has(d.id) ? (enrolGroups.get(effEnrol(d)) ?? []).filter((o) => o.id !== d.id).map((o) => o.name) : [];
    const r = verifyDocument({
      filename: d.name, extraction: d.extraction, master, settings: vs, reviews: d.reviews ?? {},
      context: { id: d.id, hash: d.hash, path: d.path, processedAt: d.processedAt, error: d.error ?? null, duplicateOf: dupOf.get(d.id) ?? null, sameEnrolmentAs: same },
    });
    r.fileId = d.fileId; r.manualName = d.manualName || "";
    return r;
  });
}

export class BatchRunner {
  constructor({ settings, onDoc, onProgress }) {
    this.settings = settings; this.onDoc = onDoc; this.onProgress = onProgress;
    this.controller = new AbortController(); this.paused = false; this.waiters = []; this.ocr = null; this.cancelled = false;
  }
  pause() { this.paused = true; }
  resume() { this.paused = false; this.waiters.splice(0).forEach((w) => w()); }
  async cancel() { this.cancelled = true; this.controller.abort(); this.resume(); if (this.ocr) await this.ocr.terminate(); }
  async gate() { while (this.paused && !this.cancelled) await new Promise((r) => this.waiters.push(r)); }
  async run(docs) {
    const requiredKeys = requiredKeysFor(this.settings.fieldMode);
    let done = 0;
    for (const d of docs) {
      if (this.cancelled) { this.onDoc({ ...d, state: "cancelled" }); continue; }
      await this.gate();
      if (this.cancelled) { this.onDoc({ ...d, state: "cancelled" }); continue; }
      this.onDoc({ ...d, state: "processing" });
      this.onProgress({ index: done, total: docs.length, name: d.name, message: "Reading file" });
      try {
        const bytes = await api.readPdf(d.fileId);
        const hash = await sha256Hex(bytes);
        if (!this.ocr) this.ocr = newOcrEngine();
        const extraction = await extractFromPdf(bytes, { pdfjs, createCanvas, ocr: this.ocr, signal: this.controller.signal, pdfOptions: pdfOptions(), onProgress: (p) => this.onProgress({ index: done, total: docs.length, name: d.name, message: p.message }) },
          { quality: this.settings.ocrQuality, confidenceThreshold: this.settings.ocrConfidenceThreshold, requiredKeys });
        this.onDoc({ ...d, state: "done", hash, extraction, error: null, processedAt: new Date().toISOString() });
      } catch (e) {
        if (isCancelled(e) || this.cancelled) { this.onDoc({ ...d, state: "cancelled" }); continue; }
        const ocrDown = e?.name === "OcrUnavailableError";
        this.onDoc({ ...d, state: "failed", extraction: null, error: { kind: e?.kind === "unreadable" ? "unreadable" : "processing", code: ocrDown ? "OCR_UNAVAILABLE" : e?.code, message: e?.message || String(e) }, processedAt: new Date().toISOString() });
      }
      done++;
      this.onProgress({ index: done, total: docs.length, name: d.name, message: "Done" });
    }
    if (this.ocr) { await this.ocr.terminate(); this.ocr = null; }
    return { cancelled: this.cancelled };
  }
}
