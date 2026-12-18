// Detailed Excel workbook (ExcelJS): Summary, Detailed Results, Exceptions.
import * as ExcelJSModule from "exceljs";
import { STATUS, FIELDS as ALL_FIELDS } from "../verification/fields.js";
import { maskAadhaar } from "../verification/aadhaar.js";
import { APP_NAME, DEVELOPER, summarise, fieldDisplay, resultLabel } from "./reportData.js";

const ExcelJS = ExcelJSModule.default ?? ExcelJSModule;

const NAVY = "FF0D1B34", TEAL = "FF0E8A84";
const FILL = { good: "FFDDF3E8", bad: "FFFBE1E1", warn: "FFFFF1D6" };
const statusFill = (s) => (s === STATUS.VERIFIED ? FILL.good : [STATUS.OCR_REVIEW, STATUS.MISSING_PDF, STATUS.MISSING_EXCEL].includes(s) ? FILL.warn : FILL.bad);
const fieldFill = (r) => (r === "match" ? FILL.good : ["ocr_review", "missing_in_excel", "missing_in_pdf", "missing_in_both", "not_compared"].includes(r) ? FILL.warn : FILL.bad);
const solid = (argb) => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
// Issues and OCR notes can repeat values outside the Aadhaar columns. Redact the
// actual values throughout the workbook as well as formatting those columns.
function redactAadhaarText(workbook, results) {
  const values = new Set();
  for (const r of results) {
    const field = r.fields?.aadhaarNumber;
    const aadhaarIssues = (r.sortedIssues ?? []).filter((i) => i.field === "aadhaarNumber");
    const issueNumbers = aadhaarIssues.flatMap((i) => String(i.message ?? "").match(/\b\d{4}[ -]?\d{4}[ -]?\d{4}\b/g) ?? []);
    for (const raw of [field?.excel, field?.pdf, field?.pdfOriginal, field?.suggestion, ...issueNumbers, ...aadhaarIssues.flatMap((i) => [i.expected, i.actual])]) {
      const value = String(raw ?? "").trim();
      if (value.length >= 4 && /\d/.test(value)) values.add(value);
    }
  }
  const patterns = [...values].sort((a, b) => b.length - a.length).map((value) => {
    const digits = value.replace(/\D/g, "");
    const pattern = digits.length === 12 && /^[\d\s-]+$/.test(value)
      ? `${digits.slice(0, 4)}[\\s-]*${digits.slice(4, 8)}[\\s-]*${digits.slice(8)}`
      : value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return { regex: new RegExp(`(^|[^A-Za-z0-9])(${pattern})(?![A-Za-z0-9])`, "g"), masked: maskAadhaar(value) };
  });
  for (const sheet of workbook.worksheets) sheet.eachRow((row) => row.eachCell((cell) => {
    if (typeof cell.value !== "string") return;
    let text = cell.value;
    for (const { regex, masked } of patterns) text = text.replace(regex, (_match, prefix) => prefix + masked);
    cell.value = text;
  }));
}
function styleHeader(row) {
  row.height = 30;
  row.eachCell((c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" }, name: "Calibri", size: 10 }; c.fill = solid(NAVY); c.alignment = { vertical: "middle", horizontal: "left", wrapText: true }; c.border = { bottom: { style: "medium", color: { argb: TEAL } } }; });
}
/** @returns {Promise<Uint8Array>} */
export async function buildExcelReport({ results, excelName = "", generatedAt = new Date(), includeFullAadhaar = false }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = `${APP_NAME} — ${DEVELOPER}`; wb.created = generatedAt; wb.title = "Enrolment verification report";
  const maskAadhaarValues = !includeFullAadhaar;
  const keys = new Set(results[0]?.activeKeys ?? ALL_FIELDS.map((f) => f.key));
  const FIELDS = ALL_FIELDS.filter((f) => keys.has(f.key));
  const stats = summarise(results);

  const sum = wb.addWorksheet("Summary", { views: [{ showGridLines: false }] });
  sum.columns = [{ width: 38 }, { width: 18 }, { width: 60 }];
  sum.mergeCells("A1:C1");
  Object.assign(sum.getCell("A1"), { value: "Enrolment Letter Verification Report", font: { bold: true, size: 16, color: { argb: "FFFFFFFF" } }, fill: solid(NAVY), alignment: { vertical: "middle" } });
  sum.getRow(1).height = 32;
  const meta = [["Application", APP_NAME], ["Developer", DEVELOPER], ["Generated", generatedAt], ["Source Excel file", excelName || "not recorded"], ["Aadhaar numbers", includeFullAadhaar ? "FULL VALUES INCLUDED — restricted audit export" : "Masked (last 4 digits only)"]];
  meta.forEach(([k, v], i) => {
    const r = sum.getRow(3 + i);
    r.getCell(1).value = k; r.getCell(1).font = { bold: true }; r.getCell(2).value = v;
    if (v instanceof Date) r.getCell(2).numFmt = "dd-mmm-yyyy hh:mm";
    sum.mergeCells(r.number, 2, r.number, 3); r.getCell(2).alignment = { horizontal: "left" };
  });
  let row = 3 + meta.length + 1;
  const head = sum.getRow(row); head.values = ["Measure", "Count", "Meaning"]; styleHeader(head);
  [["PDFs processed", stats.total, "Total documents in this batch"], [STATUS.VERIFIED, stats.verified, "All checked fields present in both sources and identical"], ["Mismatches found (incl. invalid format)", stats.mismatch, "At least one value differs or is invalid"], ["Missing data (PDF or Excel)", stats.missing, "A value is absent on one side"], [STATUS.OCR_REVIEW, stats.ocrReview, "A person must confirm OCR readings"], [STATUS.NOT_FOUND, stats.notFound, "Enrolment number not in the Excel master"], [STATUS.DUP_ENROLMENT, stats.duplicateEnrolment, "Enrolment number appears more than once in Excel"], [STATUS.DUP_PDF, stats.duplicatePdf, "Same document or enrolment number supplied twice"], ["Unreadable / processing errors", stats.failures, "File could not be opened or processed"]].forEach((l) => { row++; sum.getRow(row).values = l; });
  sum.getColumn(3).alignment = { wrapText: true };
  sum.addRow([]);
  sum.addRow(["This report checks consistency between documents and a master dataset. It does not certify that a document is authentic."]).font = { italic: true, color: { argb: "FF606C80" } };

  const det = wb.addWorksheet("Detailed Results", { views: [{ state: "frozen", ySplit: 1, xSplit: 1 }] });
  const cols = [
    { header: "Source file name", key: "src", width: 34 }, { header: "Final output file name", key: "out", width: 46 }, { header: "Enrolment number", key: "enr", width: 18 },
    { header: "Student name", key: "name", width: 30 }, { header: "Result", key: "verdict", width: 15 }, { header: "Detailed status", key: "status", width: 28 },
    { header: "Remark", key: "remark", width: 60 }, { header: "Excel row", key: "row", width: 9 },
  ];
  for (const f of FIELDS) cols.push({ header: `${f.label} — Excel (expected)`, key: `e_${f.key}`, width: f.kind === "text" ? 34 : 22 });
  for (const f of FIELDS) cols.push({ header: `${f.label} — PDF (extracted)`, key: `p_${f.key}`, width: f.kind === "text" ? 34 : 22 });
  for (const f of FIELDS) cols.push({ header: `${f.label} — result`, key: `r_${f.key}`, width: 18 });
  cols.push({ header: "OCR used", key: "ocr", width: 9 }, { header: "OCR warnings", key: "ocrw", width: 42 }, { header: "Error descriptions", key: "err", width: 70 }, { header: "Suggested next action", key: "next", width: 56 }, { header: "Manually reviewed", key: "man", width: 12 }, { header: "Processing timestamp", key: "ts", width: 20 });
  det.columns = cols;
  styleHeader(det.getRow(1));
  for (const r of results) {
    const errs = r.sortedIssues.filter((i) => i.severity !== "info").map((i) => i.message);
    const o = {
      src: r.filename, out: r.outputFileName ?? "", enr: r.enrolment, name: r.studentName, verdict: r.verdict, status: r.status, remark: errs.join(" ") || "All checked fields match the Excel record.", row: r.masterRow ?? "",
      ocr: r.ocr.used ? "Yes" : "No", ocrw: [...r.ocr.warnings, ...Object.values(r.fields).filter((f) => f.lowConfidence).map((f) => `${f.label}: ${f.message}`)].join(" | "),
      err: errs.join(" | "), next: r.nextAction, man: r.manuallyReviewed ? "Yes" : "No", ts: new Date(r.processedAt),
    };
    for (const f of FIELDS) { const fr = r.fields[f.key]; o[`e_${f.key}`] = fieldDisplay(fr, "excel", { maskAadhaarValues }); o[`p_${f.key}`] = fieldDisplay(fr, "pdf", { maskAadhaarValues }); o[`r_${f.key}`] = resultLabel(fr.result); }
    const xr = det.addRow(o);
    xr.alignment = { vertical: "top", wrapText: true };
    for (const k of ["status", "verdict"]) { xr.getCell(k).fill = solid(statusFill(r.status)); xr.getCell(k).font = { bold: true }; }
    for (const f of FIELDS) {
      const fieldResult = r.fields[f.key].result;
      const fieldResultFill = solid(fieldFill(fieldResult));
      xr.getCell(`r_${f.key}`).fill = fieldResultFill;
      if (fieldResult !== "match" && fieldResult !== "not_compared") {
        xr.getCell(`e_${f.key}`).fill = fieldResultFill;
        xr.getCell(`p_${f.key}`).fill = fieldResultFill;
      }
      xr.getCell(`e_${f.key}`).numFmt = "@";
      xr.getCell(`p_${f.key}`).numFmt = "@";
    }
    xr.getCell("enr").numFmt = "@"; xr.getCell("ts").numFmt = "dd-mmm-yyyy hh:mm";
  }
  det.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };

  const issues = wb.addWorksheet("Field Issues", { views: [{ state: "frozen", ySplit: 1, xSplit: 1 }] });
  issues.columns = [
    { header: "Source file name", key: "src", width: 34 },
    { header: "Enrolment number", key: "enr", width: 18 },
    { header: "Student name", key: "name", width: 30 },
    { header: "Field with issue", key: "field", width: 28 },
    { header: "Excel expected value", key: "expected", width: 42 },
    { header: "PDF extracted value", key: "actual", width: 42 },
    { header: "Issue / what is missing", key: "issue", width: 76 },
    { header: "Field result", key: "result", width: 24 },
    { header: "Suggested correction", key: "suggestion", width: 36 },
    { header: "Recommended next action", key: "next", width: 56 },
    { header: "OCR confidence", key: "confidence", width: 16 },
    { header: "Manually reviewed", key: "reviewed", width: 18 },
  ];
  styleHeader(issues.getRow(1));
  const addIssueRow = ({ fillColor, ...data }) => {
    const xr = issues.addRow(data);
    xr.alignment = { vertical: "top", wrapText: true };
    const fill = solid(fillColor);
    for (const key of ["field", "expected", "actual", "issue", "result"]) xr.getCell(key).fill = fill;
    xr.getCell("result").font = { bold: true };
    xr.getCell("enr").numFmt = "@";
  };
  for (const r of results) {
    for (const f of FIELDS) {
      const fr = r.fields[f.key];
      const fieldIssues = r.sortedIssues.filter((i) => i.severity !== "info" && i.field === f.key);
      if (!fr || (fr.result === "match" && !fieldIssues.length) || fr.result === "not_compared") continue;
      const issue = [...new Set([fr.message, ...fieldIssues.map((i) => i.message)].filter(Boolean))].join(" ");
      const fillColor = fr.result === "match" ? (fieldIssues.some((i) => i.severity === "error") ? FILL.bad : FILL.warn) : fieldFill(fr.result);
      addIssueRow({
        fillColor,
        src: r.filename,
        enr: r.enrolment,
        name: r.studentName,
        field: f.label,
        expected: fieldDisplay(fr, "excel", { maskAadhaarValues }) || "(blank)",
        actual: fieldDisplay(fr, "pdf", { maskAadhaarValues }) || "(not found)",
        issue: issue || resultLabel(fr.result),
        result: fr.result === "match" ? "Issue" : resultLabel(fr.result),
        suggestion: fr.suggestion ? (f.key === "aadhaarNumber" && maskAadhaarValues ? "(masked)" : fr.suggestion) : "",
        next: r.nextAction,
        confidence: fr.confidence == null ? "" : `${Math.round(fr.confidence)}%`,
        reviewed: fr.manual || r.manuallyReviewed ? "Yes" : "No",
      });
    }
    for (const issue of r.sortedIssues.filter((i) => i.severity !== "info" && !i.field)) {
      addIssueRow({
        fillColor: statusFill(r.status),
        src: r.filename,
        enr: r.enrolment,
        name: r.studentName,
        field: issue.label || "Document / general",
        expected: issue.expected || "",
        actual: issue.actual || "",
        issue: issue.message,
        result: r.status,
        suggestion: "",
        next: r.nextAction,
        confidence: "",
        reviewed: r.manuallyReviewed ? "Yes" : "No",
      });
    }
  }
  issues.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: issues.columnCount } };

  const exc = wb.addWorksheet("Exceptions", { views: [{ state: "frozen", ySplit: 1, xSplit: 1 }] });
  exc.columns = [
    { header: "Source file name", key: "src", width: 34 }, { header: "Enrolment number", key: "enr", width: 18 }, { header: "Student name", key: "name", width: 30 }, { header: "Result", key: "verdict", width: 15 },
    { header: "Detailed status", key: "status", width: 28 }, { header: "Affected fields", key: "fields", width: 32 }, { header: "Excel (expected) values", key: "exp", width: 46 }, { header: "PDF (extracted) values", key: "act", width: 46 },
    { header: "Issue explanation", key: "msg", width: 80 }, { header: "Suggested OCR correction (not applied)", key: "sug", width: 30 }, { header: "Recommended next action", key: "next", width: 56 }, { header: "Reviewer notes", key: "notes", width: 32 }, { header: "Resolved? (Y/N)", key: "res", width: 12 },
  ];
  styleHeader(exc.getRow(1));
  for (const r of results.filter((x) => x.status !== STATUS.VERIFIED)) {
    const bad = FIELDS.map((f) => r.fields[f.key]).filter((f) => f.result !== "match" && f.result !== "not_compared");
    const xr = exc.addRow({
      src: r.filename, enr: r.enrolment, name: r.studentName, verdict: r.verdict, status: r.status, fields: bad.map((f) => f.label).join(", "),
      exp: bad.map((f) => `${f.label}: ${fieldDisplay(f, "excel", { maskAadhaarValues }) || "(blank)"}`).join("\n"), act: bad.map((f) => `${f.label}: ${fieldDisplay(f, "pdf", { maskAadhaarValues }) || "(not found)"}`).join("\n"),
      msg: r.sortedIssues.filter((i) => i.severity !== "info").map((i) => i.message).join("\n"),
      sug: Object.values(r.fields).filter((f) => f.suggestion).map((f) => `${f.label}: ${f.key === "aadhaarNumber" && maskAadhaarValues ? "(masked)" : f.suggestion}`).join("\n"),
      next: r.nextAction, notes: "", res: "",
    });
    xr.alignment = { vertical: "top", wrapText: true };
    for (const k of ["status", "verdict"]) { xr.getCell(k).fill = solid(statusFill(r.status)); xr.getCell(k).font = { bold: true }; }
    xr.getCell("enr").numFmt = "@";
  }
  exc.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 13 } };
  if (exc.rowCount === 1) { exc.addRow(["No exceptions — every document was verified with 0 errors."]); exc.getRow(2).font = { italic: true, color: { argb: "FF14805A" } }; }
  for (const ws of [det, issues, exc]) { ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 }; ws.headerFooter.oddFooter = `&L${APP_NAME} — Developed by ${DEVELOPER}&RPage &P of &N`; }
  if (maskAadhaarValues) redactAadhaarText(wb, results);
  return new Uint8Array(await wb.xlsx.writeBuffer());
}
