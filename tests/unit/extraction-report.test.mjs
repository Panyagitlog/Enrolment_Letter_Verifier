import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { buildExtractionReport } from "../../src/features/reports/extractionReport.js";

describe("PDF-only extraction workbook", () => {
  it("exports all six fields as text and keeps failed documents visible", async () => {
    const fields = {
      enrolmentNumber: { value: "000123" }, studentName: { value: "=TEST NAME" },
      aadhaarNumber: { value: "012345678901" }, programName: { value: "Diploma" },
      commencement: { value: "01-02-2026" }, expectedCompletion: { value: "01-02-2028" },
    };
    const bytes = await buildExtractionReport([
      { name: "one.pdf", state: "done", extraction: { fields } },
      { name: "broken.pdf", state: "failed", extraction: null, error: { message: "Cannot read PDF" } },
      { name: "partial.pdf", state: "done", extraction: { fields: {} } },
    ]);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(bytes);
    const sheet = workbook.getWorksheet("Extracted Data");
    expect(sheet.getRow(1).values.slice(1)).toEqual([
      "Source PDF", "Enrolment Number", "Student Name", "Aadhaar Number", "Program Name",
      "Commencement", "Expected Completion", "Status", "Error",
    ]);
    expect(sheet.getRow(2).values.slice(1)).toEqual([
      "one.pdf", "000123", "=TEST NAME", "012345678901", "Diploma", "01-02-2026", "01-02-2028", "done", "",
    ]);
    expect(sheet.getCell("D2").numFmt).toBe("@");
    expect(sheet.getCell("A3").value).toBe("broken.pdf");
    expect(sheet.getCell("H3").value).toBe("failed");
    expect(sheet.getCell("I3").value).toBe("Cannot read PDF");
    expect(sheet.getCell("A4").value).toBe("partial.pdf");
    expect(sheet.getCell("B4").value ?? "").toBe("");
  });
});
