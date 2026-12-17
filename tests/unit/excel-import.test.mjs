import { describe, it, expect } from "vitest";
import { parseExcelBuffer, ExcelImportError } from "../../src/features/excel-import/excelParser.js";
import { buildMasterWorkbook, buildCsv } from "../helpers/make-excel.mjs";
import { FICTIONAL } from "../helpers/fictional.mjs";

describe("Excel master import", () => {
  it("detects headers below a title row and counts records", () => {
    const m = parseExcelBuffer(buildMasterWorkbook(FICTIONAL, { title: "Batch list" }), "m.xlsx");
    expect(m.headerRow).toBe(3);
    expect(m.recordCount).toBe(3);
    expect(m.missingColumns).toEqual([]);
  });
  it("keeps leading zeros in enrolment and Aadhaar numbers as text", () => {
    const rows = [{ ...FICTIONAL[0], enrolmentNumber: "0012345", aadhaarNumber: "012345678901" }];
    const m = parseExcelBuffer(buildMasterWorkbook(rows), "m.xlsx");
    expect(m.records[0].values.enrolmentNumber).toBe("0012345");
  });
  it("accepts heading variations such as Enrollment / Aadhar / Programme", () => {
    const m = parseExcelBuffer(buildMasterWorkbook(FICTIONAL, { headers: ["Enrollment No", "Student Name", "Aadhar Card No", "Programme Name", "Start Date", "Completion Date"] }), "m.xlsx");
    expect(m.missingColumns).toEqual([]);
    expect(m.optionalMissing).toEqual([]);
  });
  it("reports a missing required column instead of guessing", () => {
    const m = parseExcelBuffer(buildMasterWorkbook(FICTIONAL, { headers: ["Enrolment Number", "Student Name", "Program Name", "Commencement", "Expected Completion"] }), "m.xlsx");
    expect(m.missingColumns).toEqual(["aadhaarNumber"]);
    expect(m.valid).toBe(false);
  });
  it("flags duplicate enrolment numbers", () => {
    const m = parseExcelBuffer(buildMasterWorkbook([FICTIONAL[0], { ...FICTIONAL[1], enrolmentNumber: FICTIONAL[0].enrolmentNumber }]), "m.xlsx");
    expect(m.duplicateCount).toBe(1);
    expect(m.duplicates[0].rows).toEqual([2, 3]);
  });
  it("skips blank rows and warns about rows without an enrolment number", () => {
    const m = parseExcelBuffer(buildMasterWorkbook([FICTIONAL[0], { ...FICTIONAL[1], enrolmentNumber: "" }]), "m.xlsx");
    expect(m.recordCount).toBe(2);
    expect(m.warnings.length).toBe(1);
  });
  it("reads CSV files", () => {
    const m = parseExcelBuffer(buildCsv(FICTIONAL), "m.csv");
    expect(m.recordCount).toBe(3);
    expect(m.records[1].values.studentName).toBe("MEERA FAKE DEMO");
  });
  it("throws a clear error when no header row exists", () => {
    expect(() => parseExcelBuffer(buildMasterWorkbook([], { headers: ["Foo", "Bar"] }), "m.xlsx")).toThrow(ExcelImportError);
  });
});
