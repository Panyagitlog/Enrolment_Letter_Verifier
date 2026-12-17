// Integration: the three real searchable sample letters in tests/fixtures/real.
// Aadhaar numbers are never printed or asserted in full; only length and last four digits are checked.
import { describe, it, expect } from "vitest";
import { extractFromPdf } from "../../src/features/pdf-processing/pipeline.js";
import { sha256Hex } from "../../src/features/pdf-processing/pipeline.js";
import { evaluateAll } from "../../src/services/batch.js";
import { makeDeps, readFixture } from "../helpers/env.mjs";

const EXPECTED = {
  DMCFSJU27399: { studentName: "JADHAV MAYURESH SHANTARAM", aadhaarLast4: "8814", commencement: "06-02-2026", expectedCompletion: "05-02-2028" },
  DMCFSJU27400: { studentName: "DARSHAN JADHAV", aadhaarLast4: "1556", commencement: "13-02-2026", expectedCompletion: "12-02-2028" },
  DMCFSJU27401: { studentName: "MUTADAK SANTOSH BHASKAR", aadhaarLast4: "0725", commencement: "02-03-2026", expectedCompletion: "29-02-2028" },
};
const PROGRAM = "Work Integrated Skill Diploma in Electronics Manufacturing";
const settings = (mode = "core") => ({ fieldMode: mode, ocrQuality: "balanced", ocrConfidenceThreshold: 80, reviewLowConfidence: true, dateOrder: "DMY", aadhaarChecksum: "warn", outputDir: "", organise: true });

async function extract(name) {
  const bytes = readFixture("real", `${name}.pdf`);
  const ex = await extractFromPdf(bytes, makeDeps(), { requiredKeys: ["enrolmentNumber", "studentName", "aadhaarNumber"] });
  return { bytes, hash: await sha256Hex(bytes), ex };
}

describe("real searchable letters (native text, no OCR)", () => {
  for (const name of Object.keys(EXPECTED)) {
    it(`${name}: reads all six fields without OCR`, async () => {
      const { ex } = await extract(name);
      const e = EXPECTED[name];
      expect(ex.meta.usedOcr).toBe(false);
      expect(ex.fields.enrolmentNumber.value).toBe(name);
      expect(ex.fields.studentName.value).toBe(e.studentName);
      expect(ex.fields.aadhaarNumber.value.replace(/\s/g, "")).toHaveLength(12);
      expect(ex.fields.aadhaarNumber.value.replace(/\s/g, "").slice(-4)).toBe(e.aadhaarLast4);
      expect(ex.fields.programName.value).toBe(PROGRAM);
      expect(ex.fields.commencement.value).toBe(e.commencement);
      expect(ex.fields.expectedCompletion.value).toBe(e.expectedCompletion);
    }, 60000);
  }

  it("a master built from the letters' own values verifies all three as MATCH", async () => {
    const docs = [];
    const master = [];
    for (const name of Object.keys(EXPECTED)) {
      const { ex, hash } = await extract(name);
      docs.push({ id: name, name: `${name}.pdf`, state: "done", hash, extraction: ex, reviews: {}, fileId: name });
      master.push({ row: master.length + 2, values: { enrolmentNumber: name, studentName: ex.fields.studentName.value, aadhaarNumber: ex.fields.aadhaarNumber.value.replace(/\s/g, ""), programName: PROGRAM, commencement: ex.fields.commencement.value, expectedCompletion: ex.fields.expectedCompletion.value }, isoDates: {}, notes: [] });
    }
    const excel = { records: master, columns: { enrolmentNumber: 0, studentName: 1, aadhaarNumber: 2 }, sheetName: "Students" };
    const results = evaluateAll(docs, excel, settings("core"));
    expect(results.map((r) => r.verdict)).toEqual(["MATCH", "MATCH", "MATCH"]);
    expect(results.every((r) => r.renameEligible)).toBe(true);
  }, 120000);

  it("a changed name in the master produces MISMATCH with the field named", async () => {
    const { ex, hash } = await extract("DMCFSJU27400");
    const excel = { records: [{ row: 2, values: { enrolmentNumber: "DMCFSJU27400", studentName: "DARSHAN JADHAVA", aadhaarNumber: "", }, isoDates: {}, notes: [] }], columns: { enrolmentNumber: 0, studentName: 1, aadhaarNumber: 2 } };
    const [r] = evaluateAll([{ id: "a", name: "a.pdf", state: "done", hash, extraction: ex, reviews: {}, fileId: "a" }], excel, settings("core"));
    expect(r.status).toBe("MISMATCH FOUND");
    expect(r.fields.studentName.result).toBe("mismatch");
  }, 60000);

  it("identical bytes under two names are flagged as a duplicate PDF", async () => {
    const { ex, hash } = await extract("DMCFSJU27399");
    const excel = { records: [{ row: 2, values: { enrolmentNumber: "DMCFSJU27399", studentName: "X", aadhaarNumber: "" }, isoDates: {}, notes: [] }], columns: {} };
    const out = evaluateAll([
      { id: "1", name: "first.pdf", state: "done", hash, extraction: ex, reviews: {}, fileId: "1" },
      { id: "2", name: "copy.pdf", state: "done", hash, extraction: ex, reviews: {}, fileId: "2" },
    ], excel, settings("core"));
    expect(out.find((r) => r.filename === "copy.pdf").status).toBe("DUPLICATE PDF DOCUMENT");
  }, 60000);

  it("a corrupted file is reported as unreadable and never verified", async () => {
    const junk = new TextEncoder().encode("this is not a pdf");
    let err = null;
    try { await extractFromPdf(junk, makeDeps(), {}); } catch (e) { err = e; }
    expect(err).not.toBeNull();
    expect(err.kind).toBe("unreadable");
  }, 60000);
});
