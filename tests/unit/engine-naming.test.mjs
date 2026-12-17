import { describe, it, expect } from "vitest";
import { verifyDocument, buildMasterIndex, verdictOf } from "../../src/features/verification/engine.js";
import { sanitizeFileNamePart, baseNameFor, allocateNames } from "../../src/features/output/fileNaming.js";
import { planDocumentNames } from "../../src/features/output/planner.js";
import { FICTIONAL } from "../helpers/fictional.mjs";

const rec = (r, row = 2) => ({ row, values: { ...r }, isoDates: { commencement: r.commencement, expectedCompletion: r.expectedCompletion }, notes: [] });
const master = (list) => ({ index: buildMasterIndex(list.map((r, i) => rec(r, i + 2))), missingColumns: [] });
const fld = (value, source = "native", confidence = 100, extra = {}) => ({ value, source, confidence, found: !!value, notes: [], candidates: value ? [{ value, confidence, source }] : [], ...extra });
const extraction = (r, overrides = {}) => {
  const f = {
    enrolmentNumber: fld(r.enrolmentNumber), studentName: fld(r.studentName), aadhaarNumber: fld(r.aadhaarNumber), programName: fld(r.programName), commencement: fld(r.commencement), expectedCompletion: fld(r.expectedCompletion),
    ...overrides,
  };
  return { fields: f, meta: { usedOcr: false, ocrPages: 0, warnings: [], attempts: 0 }, rawText: "" };
};
const settings = { fieldMode: "core", dateOrder: "DMY", aadhaarChecksum: "warn", reviewLowConfidence: true, ocrConfidenceThreshold: 80, activeFields: ["aadhaarNumber"] };
const run = (ex, m, extra = {}) => verifyDocument({ filename: "x.pdf", extraction: ex, master: m, settings: { ...settings, ...(extra.settings || {}) }, context: extra.context || {} });

describe("verification engine", () => {
  it("VERIFIED — 0 ERRORS when all core fields match exactly", () => {
    const r = run(extraction(FICTIONAL[0]), master(FICTIONAL));
    expect(r.status).toBe("VERIFIED — 0 ERRORS");
    expect(r.verdict).toBe("MATCH");
    expect(r.renameEligible).toBe(true);
  });
  it("MISMATCH FOUND with a clear message when a name differs", () => {
    const r = run(extraction(FICTIONAL[0], { studentName: fld("ARJUN TEST SAMPLES") }), master(FICTIONAL));
    expect(r.status).toBe("MISMATCH FOUND");
    expect(r.verdict).toBe("MISMATCH");
    expect(r.fields.studentName.result).toBe("mismatch");
  });
  it("never matches a blank value (missing in PDF)", () => {
    const r = run(extraction(FICTIONAL[0], { aadhaarNumber: fld("") }), master(FICTIONAL));
    expect(r.status).toBe("MISSING DATA IN PDF");
    expect(r.verdict).toBe("NOT AVAILABLE");
  });
  it("reports missing data in Excel", () => {
    const m = master([{ ...FICTIONAL[0], aadhaarNumber: "" }]);
    const r = run(extraction(FICTIONAL[0]), m);
    expect(r.status).toBe("MISSING DATA IN EXCEL");
  });
  it("reports a student not found in Excel without guessing", () => {
    const r = run(extraction({ ...FICTIONAL[0], enrolmentNumber: "DMCFSJU99999" }), master(FICTIONAL));
    expect(r.status).toBe("STUDENT NOT FOUND IN EXCEL");
    expect(r.excelCanonical).toBeNull();
  });
  it("reports a duplicate enrolment number in Excel", () => {
    const m = master([FICTIONAL[0], { ...FICTIONAL[1], enrolmentNumber: FICTIONAL[0].enrolmentNumber }]);
    const r = run(extraction(FICTIONAL[0]), m);
    expect(r.status).toBe("DUPLICATE ENROLMENT NUMBER");
  });
  it("reports a duplicate PDF document from the same file hash", () => {
    const r = run(extraction(FICTIONAL[0]), master(FICTIONAL), { context: { duplicateOf: "first.pdf" } });
    expect(r.status).toBe("DUPLICATE PDF DOCUMENT");
  });
  it("sends low-confidence OCR to review rather than verifying", () => {
    const r = run(extraction(FICTIONAL[0], { aadhaarNumber: fld("234567890124", "ocr", 55) }), master(FICTIONAL));
    expect(r.status).toBe("OCR REVIEW REQUIRED");
    expect(r.verdict).toBe("NOT AVAILABLE");
  });
  it("a manual confirmation resolves an OCR review and is recorded separately", () => {
    const ex = extraction(FICTIONAL[0], { aadhaarNumber: fld("234567890124", "ocr", 55) });
    const r = verifyDocument({ filename: "x.pdf", extraction: ex, master: master(FICTIONAL), settings, reviews: { aadhaarNumber: { confirmed: true } } });
    expect(r.status).toBe("VERIFIED — 0 ERRORS");
    expect(r.manuallyReviewed).toBe(true);
    expect(r.fields.aadhaarNumber.manual).toBeTruthy();
  });
  it("INVALID DATA FORMAT for a bad Aadhaar and does not suggest it as matched", () => {
    const r = run(extraction(FICTIONAL[0], { aadhaarNumber: fld("12345") }), master(FICTIONAL));
    expect(r.status).toBe("INVALID DATA FORMAT");
  });
  it("UNREADABLE PDF / PROCESSING ERROR results carry the error and never verify", () => {
    const u = verifyDocument({ filename: "bad.pdf", extraction: null, master: master(FICTIONAL), settings, context: { error: { kind: "unreadable", message: "corrupted" } } });
    expect(u.status).toBe("UNREADABLE PDF");
    const p = verifyDocument({ filename: "bad.pdf", extraction: null, master: master(FICTIONAL), settings, context: { error: { kind: "processing", message: "boom" } } });
    expect(p.status).toBe("PROCESSING ERROR");
    expect(p.verified).toBe(false);
  });
  it("date order: completion before commencement is an invalid format", () => {
    const r = run(extraction(FICTIONAL[0], { programName: fld(FICTIONAL[0].programName) }), master([{ ...FICTIONAL[0], expectedCompletion: "2025-01-01" }]), { settings: { activeFields: ["aadhaarNumber", "commencement", "expectedCompletion"] } });
    expect(r.issues.some((i) => i.code === "DATE_ORDER")).toBe(true);
  });
  it("maps statuses to the three-state verdicts", () => {
    expect(verdictOf("VERIFIED — 0 ERRORS")).toBe("MATCH");
    expect(verdictOf("MISMATCH FOUND")).toBe("MISMATCH");
    expect(verdictOf("STUDENT NOT FOUND IN EXCEL")).toBe("NOT AVAILABLE");
  });
});

describe("output file naming", () => {
  it("builds ENROLMENT_NUMBER_STUDENT NAME from verified Excel values", () => {
    const r = run(extraction(FICTIONAL[0]), master(FICTIONAL));
    expect(baseNameFor(r).base).toBe("DMCFSJU90001_ARJUN TEST SAMPLE");
  });
  it("falls back to REVIEW_REQUIRED for unresolved documents", () => {
    const r = run(extraction(FICTIONAL[0], { studentName: fld("WRONG NAME") }), master(FICTIONAL));
    expect(baseNameFor(r).base).toBe("REVIEW_REQUIRED_x");
  });
  it("removes filesystem-invalid characters and keeps readable spaces", () => {
    expect(sanitizeFileNamePart('A<B>:C/D\\E|F?G*H. ')).toBe("A B C D E F G H");
    expect(sanitizeFileNamePart("CON")).toBe("_CON");
  });
  it("adds predictable suffixes for duplicate names, case-insensitively", () => {
    const join = (d, n) => `${d}/${n}`;
    const names = allocateNames([{ key: 1, dir: "a", base: "X", ext: ".pdf" }, { key: 2, dir: "a", base: "x", ext: ".pdf" }, { key: 3, dir: "a", base: "X", ext: ".pdf" }], join);
    expect(names.map((n) => n.fileName)).toEqual(["X.pdf", "x_02.pdf", "X_03.pdf"]);
  });
  it("organises output into status folders when enabled", () => {
    const ok = run(extraction(FICTIONAL[0]), master(FICTIONAL));
    const bad = run(extraction(FICTIONAL[0], { studentName: fld("WRONG") }), master(FICTIONAL));
    const plan = planDocumentNames([{ key: "a", result: ok }, { key: "b", result: bad }], { organise: true, join: (a, b) => `${a}/${b}` });
    expect(plan[0].folder).toBe("Verified");
    expect(plan[1].folder).toBe("Mismatches");
    const flat = planDocumentNames([{ key: "a", result: ok }], { organise: false, join: (a, b) => `${a}/${b}` });
    expect(flat[0].folder).toBe("");
  });
});
