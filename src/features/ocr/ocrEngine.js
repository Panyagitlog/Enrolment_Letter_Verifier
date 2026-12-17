// Tesseract.js worker lifecycle: created lazily, reused for a whole batch, terminable at any time (cancel).
export class OcrUnavailableError extends Error {
  constructor(message, cause) { super(message); this.name = "OcrUnavailableError"; this.cause = cause; }
}
export function createOcrEngine({ createWorker, workerOptions = {}, toImage = (c) => c }) {
  let worker = null, starting = null, currentPsm = null;
  async function ensure() {
    if (worker) return worker;
    if (!starting) {
      starting = (async () => {
        try {
          const w = await createWorker("eng", 1, { cacheMethod: "none", ...workerOptions });
          await w.setParameters({ preserve_interword_spaces: "1", user_defined_dpi: "300" });
          worker = w; currentPsm = null;
          return w;
        } catch (e) {
          throw new OcrUnavailableError(`The OCR engine could not start (${e?.message || e}). The English language data or OCR files may be missing from the installation.`, e);
        } finally { starting = null; }
      })();
    }
    return starting;
  }
  return {
    ready: ensure,
    async recognize(canvas, { psm = 6 } = {}) {
      const w = await ensure();
      if (currentPsm !== psm) { await w.setParameters({ tessedit_pageseg_mode: String(psm) }); currentPsm = psm; }
      const { data } = await w.recognize(toImage(canvas));
      return data;
    },
    async terminate() {
      const w = worker;
      worker = null; starting = null; currentPsm = null;
      if (w) { try { await w.terminate(); } catch { /* already gone */ } }
    },
    get active() { return !!worker; },
  };
}
