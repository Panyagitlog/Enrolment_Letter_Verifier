import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { buildMasterIndex, verifyDocument } from "../../src/features/verification/engine.js";
import { FIELDS } from "../../src/features/verification/fields.js";
import { buildExcelReport } from "../../src/features/reports/excelReport.js";

describe("verification Excel report privacy", () => {
  it("masks Aadhaar values repeated in issue text while allowing explicit full exports", async () => {
    const expected = "234567891234", actual = "345678912345";
    const values = { enrolmentNumber: "ABC123", studentName: "Test Student", aadhaarNumber: expected };
    const fields = Object.fromEntries(FIELDS.map(({ key }) => [key, { value: key === "aadhaarNumber" ? actual : values[key] ?? "", source: "native", notes: [], candidates: [] }]));
    const result = verifyDocument({ filename: "letter.pdf", extraction: { fields, meta: {} }, master: { index: buildMasterIndex([{ row: 2, values }]), missingColumns: [] }, settings: { activeFields: ["aadhaarNumber"] } });
    result.sortedIssues.push({ field: "aadhaarNumber", severity: "error", message: "Aadhaar has another OCR reading: 4567 8912 3456.", expected: "", actual: "" });
    const readText = async (includeFullAadhaar) => {
      const book = new ExcelJS.Workbook();
      await book.xlsx.load(await buildExcelReport({ results: [result], includeFullAadhaar }));
      const valuesInBook = [];
      for (const sheet of book.worksheets) sheet.eachRow((row) => row.eachCell((cell) => { if (typeof cell.value === "string") valuesInBook.push(cell.value); }));
      return valuesInBook.join("\n");
    };
    const masked = await readText(false);
    expect(masked).not.toContain(expected);
    expect(masked).not.toContain(actual);
    expect(masked).not.toContain("4567 8912 3456");
    expect(masked).toContain("XXXX XXXX 1234");
    expect(masked).toContain("XXXX XXXX 2345");
    const full = await readText(true);
    expect(full).toContain(expected);
    expect(full).toContain(actual);
  });
});
