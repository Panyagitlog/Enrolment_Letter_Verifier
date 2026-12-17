// Transparent verification engine (pure functions). A document is "VERIFIED — 0 ERRORS" only if:
//  * exactly one Excel record exists for its enrolment number,
//  * every active field is present in both sources and identical after normalisation,
//  * format/date validation passes for both sources,
//  * no unresolved OCR confidence / ambiguity warning touches an active field,
//  * the file is not a duplicate and no processing problem occurred.
// A blank value is never a match.
import { FIELDS, FIELD_BY_KEY, STATUS, FIELD_RESULT as R, DEFAULT_VERIFY_SETTINGS } from "./fields.js";
import { normId, normText, normAadhaar, confusableVariants, suggestDigits } from "./normalize.js";
import { parseDate, isoToDisplay, suggestDateFix } from "./dates.js";
import { validateAadhaar, maskAadhaar } from "./aadhaar.js";

const ID_FORMAT = /^[A-Z0-9][A-Z0-9\-/_.]{2,39}$/;
const sev = { error: 3, warning: 2, info: 1 };

export const VERDICT = { MATCH: "MATCH", MISMATCH: "MISMATCH", NA: "NOT AVAILABLE" };
/** Simple three-state outcome for staff. */
export function verdictOf(status) {
  if (status === STATUS.VERIFIED) return VERDICT.MATCH;
  if ([STATUS.MISMATCH, STATUS.INVALID, STATUS.DUP_ENROLMENT, STATUS.DUP_PDF].includes(status)) return VERDICT.MISMATCH;
  return VERDICT.NA;
}
export function fieldVerdict(result) {
  if (result === R.MATCH) return VERDICT.MATCH;
  if ([R.MISMATCH, R.INVALID_PDF, R.INVALID_EXCEL].includes(result)) return VERDICT.MISMATCH;
  return VERDICT.NA;
}

export function buildMasterIndex(records) {
  const byId = new Map();
  for (const r of records) {
    const k = normId(r.values?.enrolmentNumber);
    if (!k) continue;
    if (!byId.has(k)) byId.set(k, []);
    byId.get(k).push(r);
  }
  const duplicates = [...byId.entries()].filter(([, rows]) => rows.length > 1).map(([key, rows]) => ({ key, rows: rows.map((r) => r.row) }));
  return { byId, duplicates };
}

function excelDateInfo(record, key, opts) {
  const iso = record?.isoDates?.[key];
  if (iso) return { iso, ambiguous: false, typed: true };
  return parseDate(record?.values?.[key] ?? "", opts);
}

/** Validate a single value. Returns null if fine, else an error message. */
export function validateValue(key, rawValue, opts = {}) {
  const kind = FIELD_BY_KEY[key].kind;
  const v = String(rawValue ?? "").trim();
  if (!v) return null;
  if (kind === "id") return ID_FORMAT.test(normId(v)) ? null : "Enrolment number has an unexpected format (letters, digits and - / _ . only; 3–40 characters).";
  if (kind === "aadhaar") { const a = validateAadhaar(normAadhaar(v)); return a.ok ? null : a.reason; }
  if (kind === "date") { const d = parseDate(v, opts); return d.iso ? null : d.error; }
  if (key === "studentName") {
    if (/\d/.test(v)) return "Student name contains digits.";
    if ((v.match(/\p{L}/gu) || []).length < 2) return "Student name has fewer than two letters.";
    return null;
  }
  if (key === "programName" && (v.match(/\p{L}/gu) || []).length < 3) return "Program name looks incomplete.";
  return null;
}

function compareField({ key, record, extracted, review, settings, missingColumn }) {
  const field = FIELD_BY_KEY[key];
  const kind = field.kind;
  const dateOpts = { order: settings.dateOrder };
  const excelRaw = String(record?.values?.[key] ?? "").trim();
  const extractedValue = String(extracted?.value ?? "").trim();
  const manualValue = review?.confirmedValue != null && String(review.confirmedValue).trim() !== "" ? String(review.confirmedValue).trim() : null;
  const pdfRaw = manualValue ?? extractedValue;
  const source = manualValue != null ? "manual" : extracted?.source ?? null;
  const confidence = extracted?.confidence ?? null;
  const reviewedOk = !!(review?.confirmed || manualValue != null);
  const out = {
    key, label: field.label, excel: excelRaw, pdf: pdfRaw, pdfOriginal: extractedValue, result: R.MATCH, message: "", source, confidence, lowConfidence: false,
    suggestion: null, manual: manualValue != null || review?.confirmed ? { value: manualValue, note: review?.note ?? "", at: review?.at ?? null, confirmed: true } : null,
    excelIso: null, pdfIso: null, ambiguousDate: false, notes: [...(extracted?.notes ?? [])],
  };
  const issues = [];
  const add = (code, severity, message, extra = {}) => issues.push({ code, field: key, label: field.label, severity, message, expected: excelRaw, actual: pdfRaw, ...extra });
  if (!record) { out.result = R.NOT_COMPARED; return { out, issues }; }

  const pdfBlank = pdfRaw === "", excelBlank = excelRaw === "";
  if (pdfBlank && excelBlank) {
    out.result = R.MISSING_BOTH;
    out.message = missingColumn ? "Column missing in the Excel file and value missing in the PDF." : "Blank in both Excel and PDF.";
    add("MISSING_PDF", "error", `${field.label} was not found in the PDF.`);
    add("MISSING_EXCEL", "error", missingColumn ? `${field.label} column is missing from the Excel file.` : `${field.label} is blank in Excel.`);
    return { out, issues };
  }
  if (pdfBlank) {
    out.result = R.MISSING_PDF; out.message = "Value exists in Excel but was not found in the PDF.";
    add("MISSING_PDF", "error", `${field.label} was not found in the PDF (Excel has “${excelRaw}”).`);
    return { out, issues };
  }
  if (excelBlank) {
    out.result = R.MISSING_EXCEL;
    out.message = missingColumn ? "The Excel file has no column for this field." : "Value is present in the PDF but blank in Excel.";
    add("MISSING_EXCEL", "error", missingColumn ? `${field.label} column is missing from the Excel file.` : `${field.label} is blank in Excel but present in the PDF.`);
    return { out, issues };
  }

  const pdfErr = validateValue(key, pdfRaw, dateOpts);
  const excelErr = record.isoDates?.[key] ? null : validateValue(key, excelRaw, dateOpts);
  const pdfFromOcr = source === "ocr";
  if (excelErr) { out.result = R.INVALID_EXCEL; out.message = `Excel value is invalid: ${excelErr}`; add("INVALID_EXCEL", "error", `${field.label} in Excel is invalid. ${excelErr}`); }
  if (pdfErr) {
    out.result = excelErr ? out.result : R.INVALID_PDF;
    out.message = out.message || `PDF value is invalid: ${pdfErr}`;
    if (kind === "aadhaar" && pdfFromOcr) { const s = suggestDigits(pdfRaw); if (validateAadhaar(s).ok) out.suggestion = s; }
    if (kind === "date" && pdfFromOcr) out.suggestion = suggestDateFix(pdfRaw);
    add("INVALID_PDF", "error", `${field.label} in the PDF is invalid. ${pdfErr}`, { ocrCause: pdfFromOcr });
  }
  if (excelErr || pdfErr) return { out, issues };

  let equal = false;
  if (kind === "id") equal = normId(pdfRaw) === normId(excelRaw);
  else if (kind === "aadhaar") equal = normAadhaar(pdfRaw) === normAadhaar(excelRaw);
  else if (kind === "date") {
    const p = parseDate(pdfRaw, dateOpts), e = excelDateInfo(record, key, dateOpts);
    out.pdfIso = p.iso; out.excelIso = e.iso;
    equal = p.iso === e.iso;
    out.ambiguousDate = !!(p.ambiguous || e.ambiguous) && !e.typed;
    if (!equal && (p.alt === e.iso || e.alt === p.iso)) out.message = "The two dates match only if day and month are swapped — check the DD/MM order.";
    else if (equal && out.ambiguousDate) {
      out.notes.push(`Date read as ${settings.dateOrder === "MDY" ? "MM/DD" : "DD/MM"}/YYYY (day and month are both ≤ 12).`);
      add("AMBIGUOUS_DATE", "info", `${field.label}: numeric date read as ${settings.dateOrder === "MDY" ? "MM/DD" : "DD/MM"}/YYYY.`);
    }
  } else equal = normText(pdfRaw) === normText(excelRaw);

  if (!equal) {
    out.result = R.MISMATCH; out.message = out.message || "PDF value differs from the Excel value.";
    add("FIELD_MISMATCH", "error", `${field.label} differs: Excel “${excelRaw}” vs PDF “${pdfRaw}”.`);
  }
  if (pdfFromOcr && !reviewedOk && settings.reviewLowConfidence) {
    const low = confidence == null || confidence < settings.ocrConfidenceThreshold;
    if (low) {
      out.lowConfidence = true;
      if (out.result === R.MATCH) { out.result = R.OCR_REVIEW; out.message = `OCR confidence for this value is ${confidence == null ? "unknown" : Math.round(confidence) + "%"}; confirm it against the PDF.`; }
      add("OCR_LOW_CONFIDENCE", "error", `${field.label}: OCR confidence ${confidence == null ? "unknown" : Math.round(confidence) + "%"} is below the review threshold (${settings.ocrConfidenceThreshold}%).`);
    }
  }
  if (!reviewedOk && extracted?.candidates?.length > 1) {
    const norm = (v) => (kind === "id" ? normId(v) : kind === "aadhaar" ? normAadhaar(v) : normText(v));
    if (new Set(extracted.candidates.map((c) => norm(c.value))).size > 1) {
      out.lowConfidence = true;
      if (out.result === R.MATCH) { out.result = R.OCR_REVIEW; out.message = "The PDF shows different values for this field in different places."; }
      add("AMBIGUOUS_VALUE", "error", `${field.label} appears with different values in the PDF: ${[...new Set(extracted.candidates.map((c) => c.value))].join(" / ")}.`);
    }
  }
  if (kind === "aadhaar" && out.result !== R.INVALID_PDF && out.result !== R.INVALID_EXCEL) {
    const a = validateAadhaar(normAadhaar(pdfRaw));
    if (a.ok && !a.checksumOk) {
      const sevr = settings.aadhaarChecksum === "error" ? "error" : "warning";
      add("AADHAAR_CHECKSUM", sevr, "Aadhaar number fails the Verhoeff checksum (it may contain a typing error).", { ocrCause: false });
      if (sevr === "error" && out.result === R.MATCH) { out.result = R.INVALID_PDF; out.message = "Aadhaar checksum is invalid."; }
    }
  }
  for (const n of out.notes) if (/joined/.test(n)) add("JOINED_VALUE", "info", `${field.label}: ${n}`);
  return { out, issues };
}

const NEXT_ACTION = {
  [STATUS.VERIFIED]: "No action needed. The document can be saved with its verified file name.",
  [STATUS.MISMATCH]: "Compare the highlighted values with the original letter. Correct the letter or the Excel master, then re-run.",
  [STATUS.MISSING_PDF]: "Open the PDF and check the missing field. Re-issue the letter if the value is really absent.",
  [STATUS.MISSING_EXCEL]: "Fill the blank / missing Excel value in the master file and re-run the verification.",
  [STATUS.NOT_FOUND]: "Check the enrolment number on the letter. Add the student to the Excel master or correct the letter.",
  [STATUS.DUP_ENROLMENT]: "The Excel master has this enrolment number more than once. Remove or correct the duplicate rows.",
  [STATUS.DUP_PDF]: "Keep only the correct letter for this enrolment number and remove the duplicate file(s).",
  [STATUS.OCR_REVIEW]: "Open Review, compare the highlighted values with the PDF and confirm or correct them manually.",
  [STATUS.INVALID]: "Correct the invalid value (format, date or Aadhaar) in the letter or in Excel, then re-run.",
  [STATUS.UNREADABLE]: "The file could not be read (corrupted, encrypted or not a PDF). Obtain a valid copy.",
  [STATUS.PROCESSING_ERROR]: "An unexpected error occurred. Retry the document; if it persists, check the file.",
};
export const nextActionFor = (status) => NEXT_ACTION[status] ?? "";

/** Single status from the issue list; the order below is the documented priority. */
export function computeStatus(issues, ctx = {}) {
  const has = (code) => issues.some((i) => i.code === code);
  if (ctx.error) return ctx.error.kind === "processing" ? STATUS.PROCESSING_ERROR : STATUS.UNREADABLE;
  if (has("DUPLICATE_PDF")) return STATUS.DUP_PDF;
  if (has("DUP_ENROLMENT")) return STATUS.DUP_ENROLMENT;
  if (has("ID_UNREADABLE")) return ctx.usedOcr ? STATUS.OCR_REVIEW : STATUS.MISSING_PDF;
  if (has("ID_AMBIGUOUS")) return STATUS.OCR_REVIEW;
  if (has("NOT_FOUND")) return STATUS.NOT_FOUND;
  const blocking = issues.filter((i) => i.severity === "error");
  if (blocking.some((i) => i.code === "FIELD_MISMATCH")) return STATUS.MISMATCH;
  if (blocking.some((i) => (i.code === "INVALID_PDF" && !i.ocrCause) || i.code === "INVALID_EXCEL" || i.code === "DATE_ORDER" || i.code === "AADHAAR_CHECKSUM")) return STATUS.INVALID;
  if (blocking.some((i) => i.code === "MISSING_PDF")) return STATUS.MISSING_PDF;
  if (blocking.some((i) => i.code === "MISSING_EXCEL")) return STATUS.MISSING_EXCEL;
  if (blocking.some((i) => ["OCR_LOW_CONFIDENCE", "AMBIGUOUS_VALUE", "INVALID_PDF"].includes(i.code))) return STATUS.OCR_REVIEW;
  return STATUS.VERIFIED;
}

export function verifyDocument({ filename, extraction, master, settings: userSettings, reviews = {}, context = {} }) {
  const settings = { ...DEFAULT_VERIFY_SETTINGS, ...(userSettings || {}) };
  const activeKeys = new Set(["enrolmentNumber", "studentName", ...settings.activeFields]);
  const active = FIELDS.filter((f) => activeKeys.has(f.key));
  const issues = [];
  const meta = extraction?.meta ?? {};
  const base = {
    id: context.id ?? `${filename}::${context.hash ?? ""}`, filename, path: context.path ?? null, hash: context.hash ?? null,
    processedAt: context.processedAt ?? new Date().toISOString(),
    ocr: { used: !!meta.usedOcr, pages: meta.ocrPages ?? 0, warnings: meta.warnings ?? [], attempts: meta.attempts ?? 0 }, reviews,
  };
  const emptyFields = () => Object.fromEntries(active.map((f) => [f.key, { key: f.key, label: f.label, excel: "", pdf: "", pdfOriginal: "", result: R.NOT_COMPARED, message: "", source: null, confidence: null, lowConfidence: false, suggestion: null, manual: null, notes: [] }]));

  if (context.error || !extraction) {
    const err = context.error ?? { kind: "processing", message: "No extraction result." };
    issues.push({ code: err.code ?? (err.kind === "processing" ? "PROCESSING_ERROR" : "UNREADABLE"), field: null, severity: "error", message: err.message, expected: "", actual: "" });
    return finish({ ...base, fields: emptyFields(), status: computeStatus([], { error: err }), issues, masterRow: null, enrolment: "", studentName: "" });
  }
  const extracted = extraction.fields;
  const eff = (key) => {
    const rv = reviews[key];
    const mv = rv?.confirmedValue != null && String(rv.confirmedValue).trim() !== "" ? String(rv.confirmedValue).trim() : null;
    return { value: mv ?? String(extracted[key]?.value ?? "").trim(), source: mv != null ? "manual" : extracted[key]?.source ?? null, conf: extracted[key]?.confidence ?? null, reviewedOk: !!(rv?.confirmed || mv != null) };
  };
  if (context.duplicateOf) issues.push({ code: "DUPLICATE_PDF", field: null, severity: "error", message: `Identical to an earlier file in this batch: ${context.duplicateOf}.`, expected: "", actual: "" });
  else if (context.sameEnrolmentAs?.length) issues.push({ code: "DUPLICATE_PDF", field: "enrolmentNumber", severity: "error", message: `Another PDF in this batch carries the same enrolment number: ${context.sameEnrolmentAs.join(", ")}.`, expected: "", actual: "" });
  for (const w of meta.warnings ?? []) issues.push({ code: "OCR_PAGE_WARNING", field: null, severity: "warning", message: w, expected: "", actual: "" });

  const idEff = eff("enrolmentNumber");
  const idKey = normId(idEff.value);
  let record = null, idIssue = null, idSuggestion = null;
  const mk = (code, message) => ({ code, field: "enrolmentNumber", label: "Enrolment Number", severity: "error", message, expected: "", actual: idEff.value });
  if (!idKey) idIssue = mk("ID_UNREADABLE", "The enrolment number is missing or unreadable in the PDF. No student was guessed.");
  else {
    const hits = master.index.byId.get(idKey) ?? [];
    const alts = idEff.source === "ocr" && !idEff.reviewedOk ? confusableVariants(idKey).filter((v) => master.index.byId.has(v)) : [];
    if (hits.length === 1 && alts.length === 0) record = hits[0];
    else if (hits.length > 1) idIssue = mk("DUP_ENROLMENT", `Enrolment number ${idEff.value} appears ${hits.length} times in Excel (rows ${hits.map((h) => h.row).join(", ")}).`);
    else if (hits.length === 1) { record = hits[0]; idSuggestion = alts[0]; idIssue = mk("ID_AMBIGUOUS", `OCR read “${idEff.value}”, but look-alike characters could also mean ${alts.slice(0, 3).join(", ")}. Confirm the number manually.`); }
    else if (alts.length) { idSuggestion = alts[0]; idIssue = mk("ID_AMBIGUOUS", `No exact match for OCR value “${idEff.value}”. A look-alike reading, ${alts.slice(0, 3).join(" / ")}, exists in Excel. Confirm manually; it was NOT applied.`); }
    else {
      const lowOcr = idEff.source === "ocr" && !idEff.reviewedOk && settings.reviewLowConfidence && (idEff.conf == null || idEff.conf < settings.ocrConfidenceThreshold);
      idIssue = lowOcr ? mk("ID_AMBIGUOUS", `OCR read “${idEff.value}” with low confidence and no Excel record has this number. It may have been misread.`) : mk("NOT_FOUND", `No Excel record has enrolment number ${idEff.value}.`);
    }
  }
  if (idIssue) issues.push(idIssue);

  const comparable = record && !["DUP_ENROLMENT", "NOT_FOUND", "ID_UNREADABLE"].includes(idIssue?.code);
  const fields = {};
  const missingCols = new Set(master.missingColumns ?? []);
  for (const f of active) {
    const { out, issues: fi } = compareField({ key: f.key, record: comparable ? record : null, extracted: extracted[f.key], review: reviews[f.key], settings, missingColumn: missingCols.has(f.key) });
    if (!comparable) { out.pdf = eff(f.key).value; out.pdfOriginal = String(extracted[f.key]?.value ?? "").trim(); out.excel = ""; }
    fields[f.key] = out;
    issues.push(...fi);
  }
  if (idSuggestion) fields.enrolmentNumber.suggestion = idSuggestion;
  if (idIssue?.code === "ID_AMBIGUOUS") { fields.enrolmentNumber.lowConfidence = true; if (fields.enrolmentNumber.result === R.MATCH) fields.enrolmentNumber.result = R.OCR_REVIEW; }
  if (idIssue?.code === "ID_UNREADABLE") fields.enrolmentNumber.result = R.MISSING_PDF;

  if (comparable && fields.commencement && fields.expectedCompletion) {
    const dateOpts = { order: settings.dateOrder };
    const f = fields;
    const checkOrder = (side, a, b) => {
      const pa = parseDate(a, dateOpts), pb = parseDate(b, dateOpts);
      if (pa.iso && pb.iso && pb.iso <= pa.iso) {
        issues.push({ code: "DATE_ORDER", field: "expectedCompletion", label: "Expected Completion", severity: "error", message: `${side}: Expected Completion (${isoToDisplay(pb.iso)}) is not after Commencement (${isoToDisplay(pa.iso)}).`, expected: f.expectedCompletion.excel, actual: f.expectedCompletion.pdf });
        return true;
      }
      return false;
    };
    const bad = [];
    if (f.commencement.pdf && f.expectedCompletion.pdf && checkOrder("PDF", f.commencement.pdf, f.expectedCompletion.pdf)) bad.push("PDF");
    const ec = record.isoDates?.commencement ?? f.commencement.excel, ee = record.isoDates?.expectedCompletion ?? f.expectedCompletion.excel;
    if (ec && ee && checkOrder("Excel", ec, ee)) bad.push("Excel");
    if (bad.length && f.expectedCompletion.result === R.MATCH) { f.expectedCompletion.result = bad.includes("PDF") ? R.INVALID_PDF : R.INVALID_EXCEL; f.expectedCompletion.message = "Completion date is not after the commencement date."; }
  }

  const status = computeStatus(issues, { usedOcr: !!meta.usedOcr });
  return finish({
    ...base, fields, status, issues, masterRow: record?.row ?? null,
    enrolment: comparable ? String(record.values.enrolmentNumber).trim() : idEff.value,
    studentName: comparable ? String(record.values.studentName ?? "").trim() || eff("studentName").value : eff("studentName").value,
    excelCanonical: comparable ? { enrolmentNumber: String(record.values.enrolmentNumber).trim(), studentName: String(record.values.studentName ?? "").trim() } : null,
  });

  function finish(r) {
    const vals = Object.values(r.fields);
    const counts = {
      matched: vals.filter((f) => f.result === R.MATCH).length,
      mismatched: vals.filter((f) => f.result === R.MISMATCH).length,
      missingPdf: vals.filter((f) => f.result === R.MISSING_PDF || f.result === R.MISSING_BOTH).length,
      missingExcel: vals.filter((f) => f.result === R.MISSING_EXCEL || f.result === R.MISSING_BOTH).length,
      invalid: vals.filter((f) => f.result === R.INVALID_PDF || f.result === R.INVALID_EXCEL).length,
      ocrReview: vals.filter((f) => f.result === R.OCR_REVIEW || f.lowConfidence).length,
    };
    const idF = r.fields.enrolmentNumber, nameF = r.fields.studentName;
    const eligible = !!r.excelCanonical && ![STATUS.DUP_PDF, STATUS.DUP_ENROLMENT, STATUS.UNREADABLE, STATUS.PROCESSING_ERROR, STATUS.NOT_FOUND].includes(r.status)
      && idF.result === R.MATCH && nameF.result === R.MATCH && !idF.lowConfidence && !nameF.lowConfidence;
    return {
      ...r, counts, manuallyReviewed: vals.some((f) => f.manual), activeKeys: active.map((f) => f.key), totalFields: active.length,
      verdict: verdictOf(r.status), renameEligible: eligible, nextAction: nextActionFor(r.status), verified: r.status === STATUS.VERIFIED,
      sortedIssues: [...r.issues].sort((a, b) => sev[b.severity] - sev[a.severity]),
    };
  }
}
export { maskAadhaar };
