import { describe, it, expect } from "vitest";
import { parseLetter, textToLines } from "../../src/features/verification/letterParser.js";

const val = (r, k) => r.fields[k].value;
describe("letter parser", () => {
  it("reads label: value pairs", () => {
    const r = parseLetter(textToLines("Enrolment Number: DMCFSJU90001\nStudent Name: ARJUN TEST SAMPLE\nAadhaar Number: 2345 6789 0124"));
    expect(val(r, "enrolmentNumber")).toBe("DMCFSJU90001");
    expect(val(r, "studentName")).toBe("ARJUN TEST SAMPLE");
    expect(val(r, "aadhaarNumber")).toBe("2345 6789 0124");
  });
  it("joins a multi-line student name", () => {
    const r = parseLetter(textToLines("Student Name: MUTADAK SANTOSH\nBHASKAR\nAadhaar Number: 234567890124"));
    expect(val(r, "studentName")).toBe("MUTADAK SANTOSH BHASKAR");
  });
  it("keeps punctuation in programme names and stops at the next label", () => {
    const r = parseLetter(textToLines("Program Name: Diploma, Data & Analytics   Program Code: X1\nCommencement: 05/03/2026"));
    expect(val(r, "programName")).toBe("Diploma, Data & Analytics");
  });
  it("reads values in the next column of a row with multiple pairs", () => {
    const r = parseLetter(textToLines("Enrolment Number      DMCFSJU90002     Student Name      MEERA FAKE DEMO"));
    expect(val(r, "enrolmentNumber")).toBe("DMCFSJU90002");
    expect(val(r, "studentName")).toBe("MEERA FAKE DEMO");
  });
  it("leaves a field empty when its label is absent (never guesses)", () => {
    const r = parseLetter(textToLines("Student Name: ONLY NAME HERE"));
    expect(r.fields.enrolmentNumber.found).toBe(false);
    expect(val(r, "enrolmentNumber")).toBe("");
  });
});
