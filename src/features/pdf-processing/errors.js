export class PdfProcessingError extends Error {
  /** @param {'unreadable'|'processing'} kind */
  constructor(message, kind = "unreadable", code = "UNREADABLE") { super(message); this.name = "PdfProcessingError"; this.kind = kind; this.code = code; }
}
export class CancelledError extends Error {
  constructor(message = "Processing was cancelled.") { super(message); this.name = "CancelledError"; }
}
export const isCancelled = (e) => e?.name === "CancelledError" || e?.name === "AbortError";
