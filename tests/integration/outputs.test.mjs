// Integration: output saving (names, folders, reports) using the main-process service with a temporary folder.
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import ExcelJS from "exceljs";
import { extractFromPdf, sha256Hex } from "../../src/features/pdf-processing/pipeline.js";
import { evaluateAll } from "../../src/services/batch.js";
import { fieldDisplay, resultLabel } from "../../src/features/reports/reportData.js";
import { makeDeps } from "../helpers/env.mjs";
const require = createRequire(import.meta.url);
const { createRegistry } = require("../../electron/services/fileRegistry.cjs");
const { saveOutputs } = require("../../electron/services/output.cjs");

describe("saving outputs", () => {
  it("copies a verified letter under its canonical name, writes reports, and leaves the source untouched", async () => {
    const src = path.join(os.tmpdir(), `elv-src-${Date.now()}`);
    const out = path.join(os.tmpdir(), `elv-out-${Date.now()}`);
    fs.mkdirSync(src, { recursive: true });
    fs.mkdirSync(out, { recursive: true });
    const srcPdf = path.join(src, "DMCFSJU27399.pdf");
    fs.copyFileSync(path.join(process.cwd(), "tests/fixtures/real/DMCFSJU27399.pdf"), srcPdf);
    const before = await sha256Hex(new Uint8Array(fs.readFileSync(srcPdf)));

    const registry = createRegistry();
    const reg = await registry.register(srcPdf, "pdf");
    const bytes = await registry.readBytes(reg.id, "pdf");
    const ex = await extractFromPdf(bytes, makeDeps(), {});
    const docs = [{ id: reg.id, name: reg.name, state: "done", hash: await sha256Hex(bytes), extraction: ex, reviews: {}, fileId: reg.id }];
    const excel = { records: [{ row: 2, values: { enrolmentNumber: "DMCFSJU27399", studentName: ex.fields.studentName.value, aadhaarNumber: "" }, isoDates: {}, notes: [] }], columns: {} };
    const results = evaluateAll(docs, excel, { fieldMode: "core", ocrQuality: "fast", ocrConfidenceThreshold: 80, reviewLowConfidence: true, dateOrder: "DMY", aadhaarChecksum: "warn" });
    const outcome = await saveOutputs({
      registry, entries: results.map((r) => ({ id: reg.id, result: r, manualName: "" })), outputDir: out, organise: false,
      conflictMode: "overwrite", saveDocuments: true, individualReports: false, batchFormats: { pdf: true, xlsx: true },
      excelName: "master.csv", includeFullAadhaar: false,
    });
    const files = fs.readdirSync(out);
    const reports = fs.existsSync(path.join(out, "Reports")) ? fs.readdirSync(path.join(out, "Reports")) : [];
    expect(outcome.needsConfirmation).toBeFalsy();
    expect(files).toContain("DMCFSJU27399_JADHAV MAYURESH SHANTARAM.pdf");
    expect(reports.some((f) => /Summary_.*\.pdf$/.test(f))).toBe(true);
    expect(reports.some((f) => /Details_.*\.xlsx$/.test(f))).toBe(true);
    // Read the generated file back: existence alone does not prove the report
    // contains the verification outcome or preserves its privacy settings.
    const workbook = new ExcelJS.Workbook();
    const reportName = reports.find((f) => /Details_.*\.xlsx$/.test(f));
    await workbook.xlsx.readFile(path.join(out, "Reports", reportName));
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(["Summary", "Detailed Results", "Field Issues", "Exceptions"]);
    const sheet = workbook.getWorksheet("Detailed Results");
    expect(sheet.rowCount).toBe(2);
    const headers = new Map();
    sheet.getRow(1).eachCell((cell, col) => headers.set(cell.value, col));
    const cell = (heading) => sheet.getRow(2).getCell(headers.get(heading)).value;
    expect(cell("Source file name")).toBe(reg.name);
    expect(cell("Enrolment number")).toBe(results[0].enrolment);
    expect(cell("Student name")).toBe(results[0].studentName);
    expect(cell("Result")).toBe(results[0].verdict);
    expect(cell("Detailed status")).toBe(results[0].status);
    for (const field of ["enrolmentNumber", "studentName", "aadhaarNumber"]) {
      const actual = results[0].fields[field];
      expect(cell(`${actual.label} — Excel (expected)`) ?? "").toBe(fieldDisplay(actual, "excel", { maskAadhaarValues: true }));
      expect(cell(`${actual.label} — PDF (extracted)`) ?? "").toBe(fieldDisplay(actual, "pdf", { maskAadhaarValues: true }));
      expect(cell(`${actual.label} — result`)).toBe(resultLabel(actual.result));
    }
    expect(await sha256Hex(new Uint8Array(fs.readFileSync(srcPdf)))).toBe(before);
    fs.rmSync(src, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
  }, 120000);
});
