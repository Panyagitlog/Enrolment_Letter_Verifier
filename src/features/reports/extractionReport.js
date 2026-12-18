import * as ExcelJSModule from "exceljs";
import { FIELDS } from "../verification/fields.js";

const ExcelJS = ExcelJSModule.default ?? ExcelJSModule;

/** Build a PDF-only extraction workbook. Values are written as text to preserve identifiers. */
export async function buildExtractionReport(rows) {
  const workbook = new ExcelJS.Workbook();
  workbook.title = "Enrollment Data Extraction";
  const sheet = workbook.addWorksheet("Extracted Data", { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = [
    { header: "Source PDF", key: "name", width: 36 },
    ...FIELDS.map((field) => ({ header: field.label, key: field.key, width: field.kind === "text" ? 34 : 24 })),
    { header: "Status", key: "status", width: 18 },
    { header: "Error", key: "error", width: 50 },
  ];
  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0D1B34" } };
  header.alignment = { vertical: "middle", wrapText: true };
  header.height = 28;
  for (const doc of rows) {
    const values = { name: String(doc.name ?? ""), status: String(doc.state ?? ""), error: String(doc.error?.message ?? doc.error ?? "") };
    for (const field of FIELDS) values[field.key] = String(doc.extraction?.fields?.[field.key]?.value ?? "");
    const row = sheet.addRow(values);
    row.alignment = { vertical: "top", wrapText: true };
    for (const field of FIELDS) row.getCell(field.key).numFmt = "@";
  }
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: sheet.columnCount } };
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}
