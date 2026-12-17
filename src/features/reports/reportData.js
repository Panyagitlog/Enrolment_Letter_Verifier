import { FIELDS, STATUS, FIELD_RESULT_LABEL } from "../verification/fields.js";
import { maskAadhaar, formatAadhaar } from "../verification/aadhaar.js";
import { isoToDisplay } from "../verification/dates.js";

export const APP_NAME = "Enrolment Letter Verifier";
export const DEVELOPER = "Pranav Phalke";
export const DEVELOPER_LINE = `Developed by ${DEVELOPER}`;

export function fieldDisplay(f, side, { maskAadhaarValues = true } = {}) {
  const raw = side === "excel" ? f.excel : f.pdf;
  if (!raw) return "";
  if (f.key === "aadhaarNumber") return maskAadhaarValues ? maskAadhaar(raw) : formatAadhaar(raw);
  if (f.key === "commencement" || f.key === "expectedCompletion") {
    const iso = side === "excel" ? f.excelIso : f.pdfIso;
    return iso ? isoToDisplay(iso) : raw;
  }
  return raw;
}
export function summarise(results) {
  const by = (s) => results.filter((r) => r.status === s).length;
  const s = {
    total: results.length, verified: by(STATUS.VERIFIED), mismatch: by(STATUS.MISMATCH) + by(STATUS.INVALID),
    missing: by(STATUS.MISSING_PDF) + by(STATUS.MISSING_EXCEL), ocrReview: by(STATUS.OCR_REVIEW), notFound: by(STATUS.NOT_FOUND),
    duplicateEnrolment: by(STATUS.DUP_ENROLMENT), duplicatePdf: by(STATUS.DUP_PDF), failures: by(STATUS.UNREADABLE) + by(STATUS.PROCESSING_ERROR),
  };
  s.needsAttention = s.total - s.verified;
  s.byStatus = Object.fromEntries(Object.values(STATUS).map((st) => [st, by(st)]));
  return s;
}
export const resultLabel = (r) => FIELD_RESULT_LABEL[r] ?? r;
export const fmtDateTime = (d) => {
  const x = d instanceof Date ? d : new Date(d);
  const p = (n) => String(n).padStart(2, "0");
  return `${p(x.getDate())}/${p(x.getMonth() + 1)}/${x.getFullYear()} ${p(x.getHours())}:${p(x.getMinutes())}`;
};
export { FIELDS };
