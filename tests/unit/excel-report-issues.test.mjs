import { expect, it } from "vitest";
import ExcelJS from "exceljs";
import { verifyDocument, buildMasterIndex } from "../../src/features/verification/engine.js";
import { FIELDS } from "../../src/features/verification/fields.js";
import { buildExcelReport } from "../../src/features/reports/excelReport.js";
import { FICTIONAL } from "../helpers/fictional.mjs";

const value = (v, source = "native", confidence = 100) => ({ value: v, source, confidence, found: !!v, notes: [], candidates: [] });
const cases = [
  { name: "name mismatch", override: { studentName: value("DIFFERENT STUDENT") }, status: "MISMATCH FOUND", field: "Student Name", expected: FICTIONAL[0].studentName, actual: "DIFFERENT STUDENT", issue: /differ|match/i },
  { name: "missing PDF field", override: { studentName: value("") }, status: "MISSING DATA IN PDF", field: "Student Name", expected: FICTIONAL[0].studentName, actual: "(not found)", issue: /missing|not.*found/i },
  { name: "missing Excel field", masterOverride: { studentName: "" }, status: "MISSING DATA IN EXCEL", field: "Student Name", expected: "(blank)", actual: FICTIONAL[0].studentName, issue: /missing|blank|empty/i },
  { name: "low confidence OCR", override: { studentName: value(FICTIONAL[0].studentName, "ocr", 45) }, status: "OCR REVIEW REQUIRED", field: "Student Name", expected: FICTIONAL[0].studentName, actual: FICTIONAL[0].studentName, issue: /OCR|confidence/i },
  { name: "unreadable PDF", error: { kind: "unreadable", message: "PDF is corrupted" }, status: "UNREADABLE PDF", issue: /corrupted/i },
];

it.each(cases)("Excel report explains $name with actionable details", async (test) => {
  const record = { row: 2, values: { ...FICTIONAL[0], ...test.masterOverride }, isoDates: {}, notes: [] };
  const fields = Object.fromEntries(FIELDS.map(({ key }) => [key, value(FICTIONAL[0][key])]));
  const result = verifyDocument({ filename: "test-letter.pdf", extraction: test.error ? null : { fields: { ...fields, ...test.override }, meta: { warnings: [] } }, master: { index: buildMasterIndex([record]), missingColumns: [] }, settings: { activeFields: ["aadhaarNumber"], reviewLowConfidence: true, ocrConfidenceThreshold: 80, aadhaarChecksum: "warn" }, context: { error: test.error } });
  expect(result.status).toBe(test.status);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await buildExcelReport({ results: [result] }));
  const rows = (name) => {
    const sheet = book.getWorksheet(name);
    const headers = sheet.getRow(1).values;
    return Array.from({ length: sheet.rowCount - 1 }, (_, i) => Object.fromEntries(headers.slice(1).map((h, j) => [h, sheet.getRow(i + 2).getCell(j + 1).text])));
  };
  const detailed = rows("Detailed Results")[0];
  expect(detailed["Detailed status"]).toBe(test.status);
  expect(detailed.Remark).toMatch(test.issue);
  expect(detailed["Suggested next action"].length).toBeGreaterThan(10);
  const issue = rows("Field Issues").find((r) => test.field ? r["Field with issue"] === test.field : test.issue.test(r["Issue / what is missing"]));
  expect(issue).toBeDefined();
  expect(issue["Issue / what is missing"]).toMatch(test.issue);
  if (test.field) {
    expect(issue["Excel expected value"]).toBe(test.expected);
    expect(issue["PDF extracted value"]).toBe(test.actual);
  }
  expect(issue["Recommended next action"].length).toBeGreaterThan(10);
  expect(rows("Exceptions")[0]["Issue explanation"]).toMatch(test.issue);
});
