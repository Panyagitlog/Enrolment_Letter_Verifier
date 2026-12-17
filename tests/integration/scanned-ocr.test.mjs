// Integration: OCR on a rasterised, rotated and noisy copy of a real letter (image-only PDF).
import { describe, it, expect, afterAll } from "vitest";
import { extractFromPdf } from "../../src/features/pdf-processing/pipeline.js";
import { makeDeps, makeOcrEngine, readFixture } from "../helpers/env.mjs";
import { rasterisePdf } from "../helpers/scan.mjs";

const engine = makeOcrEngine();
afterAll(async () => { await engine.terminate?.(); });

describe("scanned letters (OCR path)", () => {
  it("reads the enrolment number and Aadhaar last four from a 2-degree-skewed, noisy scan", async () => {
    const scan = await rasterisePdf(readFixture("real", "DMCFSJU27401.pdf"), { dpi: 200, rotateDeg: 2, noise: 30, quality: 0.7 });
    const ex = await extractFromPdf(scan, makeDeps({ ocr: engine }), { quality: "balanced", confidenceThreshold: 60, requiredKeys: ["enrolmentNumber", "studentName", "aadhaarNumber"] });
    expect(ex.meta.usedOcr).toBe(true);
    expect(ex.fields.enrolmentNumber.value).toBe("DMCFSJU27401");
    expect(ex.fields.aadhaarNumber.value.replace(/\s/g, "").slice(-4)).toBe("0725");
  }, 900000);

  it("reads the enrolment number and student name from a clean 300-dpi scan", async () => {
    const scan = await rasterisePdf(readFixture("real", "DMCFSJU27400.pdf"), { dpi: 300, rotateDeg: 0, noise: 0, quality: 0.9 });
    const ex = await extractFromPdf(scan, makeDeps({ ocr: engine }), { quality: "balanced", confidenceThreshold: 60, requiredKeys: ["enrolmentNumber", "studentName", "aadhaarNumber"] });
    expect(ex.meta.usedOcr).toBe(true);
    expect(ex.fields.enrolmentNumber.value).toBe("DMCFSJU27400");
    expect(ex.fields.studentName.value).toBe("DARSHAN JADHAV");
  }, 900000);
});
