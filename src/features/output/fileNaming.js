// Output file naming (pure string logic; disk checks happen in the caller).
import { STATUS_FOLDER } from "../verification/fields.js";

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
const MAX_BASE = 150;

/** Remove characters invalid in Windows/macOS/Linux file names; keep readable spaces. */
export function sanitizeFileNamePart(input) {
  let s = String(input ?? "").normalize("NFKC")
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().replace(/[. ]+$/g, "").replace(/^[. ]+/g, "");
  if (RESERVED.test(s)) s = `_${s}`;
  if (s.length > MAX_BASE) s = s.slice(0, MAX_BASE).trim();
  return s;
}
/** "ENROLMENT_NUMBER_STUDENT NAME" from the verified EXCEL values, or null when the result may not be trusted. */
export function canonicalBaseName(result) {
  if (!result?.renameEligible || !result.excelCanonical) return null;
  const id = sanitizeFileNamePart(result.excelCanonical.enrolmentNumber).replace(/\s+/g, "");
  const name = sanitizeFileNamePart(result.excelCanonical.studentName);
  if (!id || !name) return null;
  return sanitizeFileNamePart(`${id}_${name}`);
}
export function fallbackBaseName(originalFileName) {
  const stem = String(originalFileName ?? "document").replace(/\.pdf$/i, "");
  return `REVIEW_REQUIRED_${sanitizeFileNamePart(stem) || "document"}`;
}
export function baseNameFor(result, manualOverride) {
  const manual = manualOverride ? sanitizeFileNamePart(String(manualOverride).replace(/\.pdf$/i, "")) : "";
  if (manual) return { base: manual, kind: "manual" };
  const canon = canonicalBaseName(result);
  if (canon) return { base: canon, kind: "verified" };
  return { base: fallbackBaseName(result?.filename), kind: "fallback" };
}
/** Unique names inside one batch (case-insensitive): first keeps the plain name, later ones get _02, _03 … */
export function allocateNames(items, join, reserved = new Set()) {
  const taken = new Set(reserved);
  return items.map((it) => {
    let n = 1, name = `${it.base}${it.ext}`;
    while (taken.has(join(it.dir, name).toLowerCase())) { n++; name = `${it.base}_${String(n).padStart(2, "0")}${it.ext}`; }
    taken.add(join(it.dir, name).toLowerCase());
    return { key: it.key, fileName: name, suffix: n - 1 };
  });
}
export const folderForStatus = (status, organise) => (organise ? STATUS_FOLDER[status] ?? "OCR_Review" : "");
