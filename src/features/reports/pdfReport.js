// PDF batch summary and per-document reports (jsPDF + autoTable). Aadhaar is always masked here.
import { jsPDF } from "jspdf";
import autoTableModule from "jspdf-autotable";
import { STATUS, FIELDS } from "../verification/fields.js";
import { nextActionFor } from "../verification/engine.js";
import { APP_NAME, DEVELOPER, DEVELOPER_LINE, summarise, fieldDisplay, resultLabel, fmtDateTime } from "./reportData.js";

// jspdf-autotable is CommonJS; depending on the loader the function is the default export or its .default.
const autoTable = autoTableModule.default ?? autoTableModule.autoTable ?? autoTableModule;
const NAVY = [13, 27, 52], TEAL = [14, 138, 132], GREY = [96, 108, 128];
const STATUS_COLOR = { [STATUS.VERIFIED]: [20, 128, 84], [STATUS.MISMATCH]: [186, 38, 38], [STATUS.INVALID]: [186, 38, 38], [STATUS.NOT_FOUND]: [186, 38, 38], [STATUS.UNREADABLE]: [186, 38, 38], [STATUS.PROCESSING_ERROR]: [186, 38, 38], [STATUS.OCR_REVIEW]: [176, 108, 0] };
const colorFor = (s) => STATUS_COLOR[s] ?? [176, 108, 0];

function header(doc, title, subtitle) {
  const w = doc.internal.pageSize.getWidth();
  doc.setFillColor(...NAVY); doc.rect(0, 0, w, 22, "F");
  doc.setFillColor(...TEAL); doc.rect(0, 22, w, 1.2, "F");
  doc.setTextColor(255, 255, 255); doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.text(title, 14, 11);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.text(subtitle, 14, 17.5);
}
function footers(doc) {
  const n = doc.getNumberOfPages(), w = doc.internal.pageSize.getWidth(), h = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setDrawColor(220, 224, 232); doc.line(14, h - 11, w - 14, h - 11);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(...GREY);
    doc.text(`${APP_NAME}  |  ${DEVELOPER_LINE}  |  Checks consistency with the Excel master only; does not certify authenticity.`, 14, h - 6.5);
    doc.text(`Page ${i} of ${n}`, w - 14, h - 6.5, { align: "right" });
  }
}
/** @returns {Uint8Array} */
export function buildSummaryPdf({ results, excelName = "", generatedAt = new Date() }) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const stats = summarise(results);
  const sub = `Developer: ${DEVELOPER}   |   Generated ${fmtDateTime(generatedAt)}`;
  header(doc, "Enrolment Letter Verification Report", sub);
  doc.setTextColor(...NAVY); doc.setFont("helvetica", "normal"); doc.setFontSize(10);
  doc.text(`Source Excel file: ${excelName || "not recorded"}`, 14, 31);
  const tiles = [["PDFs processed", stats.total, NAVY], ["Verified — 0 errors", stats.verified, [20, 128, 84]], ["Mismatches", stats.mismatch, [186, 38, 38]], ["Missing data", stats.missing, [176, 108, 0]], ["OCR review", stats.ocrReview, [176, 108, 0]], ["Not in Excel", stats.notFound, [186, 38, 38]], ["Processing errors", stats.failures, [186, 38, 38]]];
  const tw = (doc.internal.pageSize.getWidth() - 28 - 6 * 3) / 7;
  tiles.forEach(([label, value, color], i) => {
    const x = 14 + i * (tw + 3);
    doc.setDrawColor(215, 220, 230); doc.setFillColor(248, 250, 253); doc.roundedRect(x, 36, tw, 19, 1.5, 1.5, "FD");
    doc.setFont("helvetica", "bold"); doc.setFontSize(17); doc.setTextColor(...color); doc.text(String(value), x + 4, 47);
    doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(...GREY); doc.text(label, x + 4, 52.5);
  });
  if (stats.duplicateEnrolment || stats.duplicatePdf) { doc.setFontSize(8.5); doc.setTextColor(...GREY); doc.text(`Also: ${stats.duplicateEnrolment} duplicate enrolment number(s) in Excel, ${stats.duplicatePdf} duplicate PDF document(s).`, 14, 60); }
  autoTable(doc, {
    startY: 64,
    head: [["#", "PDF file", "Enrolment number", "Student name", "Fields matched", "Mismatched", "Missing", "OCR review", "Result / status"]],
    body: results.map((r, i) => [i + 1, r.filename, r.enrolment || "—", r.studentName || "—", `${r.counts.matched}/${r.totalFields}`, r.counts.mismatched + r.counts.invalid, r.counts.missingPdf + r.counts.missingExcel, r.counts.ocrReview ? "Yes" : "No", `${r.verdict} — ${r.status}`]),
    styles: { fontSize: 7.5, cellPadding: 1.8, overflow: "linebreak", textColor: [30, 40, 60] },
    headStyles: { fillColor: NAVY, textColor: 255, fontSize: 8 }, alternateRowStyles: { fillColor: [247, 249, 252] },
    columnStyles: { 0: { cellWidth: 8 }, 1: { cellWidth: 52 }, 2: { cellWidth: 30 }, 3: { cellWidth: 46 }, 4: { cellWidth: 18, halign: "center" }, 5: { cellWidth: 18, halign: "center" }, 6: { cellWidth: 14, halign: "center" }, 7: { cellWidth: 16, halign: "center" } },
    didParseCell: (d) => { if (d.section === "body" && d.column.index === 8) { d.cell.styles.textColor = colorFor(String(d.cell.raw).split(" — ").slice(1).join(" — ")); d.cell.styles.fontStyle = "bold"; } },
    margin: { left: 14, right: 14, bottom: 16, top: 28 },
    didDrawPage: (d) => { if (d.pageNumber > 1) header(doc, "Enrolment Letter Verification Report", sub); },
  });
  const unresolved = Object.entries(stats.byStatus).filter(([s, n]) => n > 0 && s !== STATUS.VERIFIED);
  let y = (doc.lastAutoTable?.finalY ?? 64) + 10;
  if (y > doc.internal.pageSize.getHeight() - 50) { doc.addPage(); header(doc, "Enrolment Letter Verification Report", sub); y = 34; }
  doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.setTextColor(...NAVY); doc.text("Next steps for unresolved records", 14, y);
  if (!unresolved.length) { doc.setFont("helvetica", "normal"); doc.setFontSize(9.5); doc.setTextColor(...GREY); doc.text("All documents were verified with 0 errors. No further action is needed.", 14, y + 7); }
  else autoTable(doc, { startY: y + 3, head: [["Status", "Documents", "What to do"]], body: unresolved.map(([s, n]) => [s, n, nextActionFor(s)]), styles: { fontSize: 8.5, cellPadding: 2, overflow: "linebreak" }, headStyles: { fillColor: TEAL, textColor: 255 }, columnStyles: { 0: { cellWidth: 60, fontStyle: "bold" }, 1: { cellWidth: 22, halign: "center" } }, margin: { left: 14, right: 14, bottom: 16, top: 28 } });
  footers(doc);
  return new Uint8Array(doc.output("arraybuffer"));
}
/** One-document report. */
export function buildDocumentPdf({ result, excelName = "", generatedAt = new Date(), outputFileName = "" }) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  header(doc, "Document Verification Report", `Developer: ${DEVELOPER}   |   Generated ${fmtDateTime(generatedAt)}`);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9.5); doc.setTextColor(...NAVY);
  const lines = [`PDF file: ${result.filename}`, outputFileName ? `Output file name: ${outputFileName}` : null, `Excel master: ${excelName || "not recorded"}${result.masterRow ? ` (row ${result.masterRow})` : ""}`].filter(Boolean);
  lines.forEach((l, i) => doc.text(l, 14, 31 + i * 5.5, { maxWidth: 182 }));
  const y0 = 31 + lines.length * 5.5 + 2;
  doc.setFont("helvetica", "bold"); doc.setFontSize(13); doc.setTextColor(...colorFor(result.status)); doc.text(`${result.verdict} — ${result.status}`, 14, y0 + 6);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(...GREY); doc.text(`${result.counts.matched}/${result.totalFields} fields match`, 14, y0 + 12);
  autoTable(doc, {
    startY: y0 + 16, head: [["Field", "Excel value", "PDF value", "Result"]],
    body: FIELDS.filter((f) => result.fields[f.key]).map((f) => { const fr = result.fields[f.key]; return [f.label, fieldDisplay(fr, "excel") || "—", fieldDisplay(fr, "pdf") || "—", resultLabel(fr.result)]; }),
    styles: { fontSize: 9, cellPadding: 2.4, overflow: "linebreak" }, headStyles: { fillColor: NAVY, textColor: 255 }, columnStyles: { 0: { cellWidth: 38, fontStyle: "bold" }, 3: { cellWidth: 36 } },
    didParseCell: (d) => { if (d.section === "body" && d.column.index === 3) { if (d.cell.raw === "Match") d.cell.styles.textColor = [20, 128, 84]; else { d.cell.styles.textColor = [186, 38, 38]; d.cell.styles.fontStyle = "bold"; } } },
    margin: { left: 14, right: 14, bottom: 16 },
  });
  const issues = result.sortedIssues.filter((i) => i.severity !== "info");
  if (issues.length) autoTable(doc, { startY: doc.lastAutoTable.finalY + 8, head: [["Issue", "Explanation"]], body: issues.map((i) => [i.label || i.code, i.message]), styles: { fontSize: 8.5, cellPadding: 2, overflow: "linebreak" }, headStyles: { fillColor: TEAL, textColor: 255 }, columnStyles: { 0: { cellWidth: 40, fontStyle: "bold" } }, margin: { left: 14, right: 14, bottom: 16 } });
  const y = doc.lastAutoTable.finalY + 8;
  doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(...NAVY); doc.text("Recommended next action", 14, y);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9.5); doc.text(result.nextAction, 14, y + 6, { maxWidth: 182 });
  if (result.manuallyReviewed) { doc.setFontSize(8.5); doc.setTextColor(...GREY); doc.text("Includes values confirmed or corrected manually by a reviewer. The original OCR reading is preserved in the application.", 14, y + 16, { maxWidth: 182 }); }
  footers(doc);
  return new Uint8Array(doc.output("arraybuffer"));
}
