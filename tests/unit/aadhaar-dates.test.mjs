import { describe, it, expect } from "vitest";
import { validateAadhaar, verhoeffValid, maskAadhaar, formatAadhaar } from "../../src/features/verification/aadhaar.js";
import { parseDate, suggestDateFix, findDateText } from "../../src/features/verification/dates.js";
import { normAadhaar, normId, confusableVariants, suggestDigits } from "../../src/features/verification/normalize.js";

describe("Aadhaar", () => {
  it("accepts a valid 12-digit Verhoeff number and reports checksum state", () => {
    expect(validateAadhaar("234567890124").ok).toBe(true);
    expect(verhoeffValid("234567890124")).toBe(true);
    expect(verhoeffValid("234567890125")).toBe(false);
  });
  it("rejects wrong length, letters and leading 0/1", () => {
    expect(validateAadhaar("12345").ok).toBe(false);
    expect(validateAadhaar("12345678901A").ok).toBe(false);
    expect(validateAadhaar("034567890124").ok).toBe(false);
  });
  it("masks to the last four digits only", () => {
    expect(maskAadhaar("234567890124")).toBe("XXXX XXXX 0124");
    expect(formatAadhaar("234567890124")).toBe("2345 6789 0124");
  });
  it("normalises spaces and dashes but keeps leading zeros as text", () => {
    expect(normAadhaar("2345-6789 0124")).toBe("234567890124");
  });
});

describe("Dates", () => {
  it("parses DD/MM/YYYY, ISO and textual dates", () => {
    expect(parseDate("25/12/2024").iso).toBe("2024-12-25");
    expect(parseDate("2025-03-05").iso).toBe("2025-03-05");
    expect(parseDate("5 March 2025").iso).toBe("2025-03-05");
    expect(parseDate("March 5, 2025").iso).toBe("2025-03-05");
  });
  it("rejects impossible dates and two-digit years", () => {
    expect(parseDate("31/02/2025").error).toMatch(/not a real calendar date/);
    expect(parseDate("13/13/2025").error).toBeTruthy();
    expect(parseDate("05.03.25").error).toMatch(/Two-digit/);
  });
  it("flags ambiguous day/month dates and reports the alternative", () => {
    const d = parseDate("05/03/2025");
    expect(d.iso).toBe("2025-03-05");
    expect(d.ambiguous).toBe(true);
    expect(d.alt).toBe("2025-05-03");
  });
  it("finds dates in free text and suggests (never applies) OCR fixes", () => {
    expect(findDateText("Commencement: 05 / 03 / 2025 xyz")).toBe("05/03/2025");
    expect(suggestDateFix("O5/03/2025")).toBe("05/03/2025");
    expect(suggestDateFix("31/02/2025")).toBeNull();
  });
});

describe("Identifiers and OCR confusions", () => {
  it("keeps enrolment numbers as normalised text", () => {
    expect(normId("dmcfs ju 90001")).toBe("DMCFSJU90001");
  });
  it("lists look-alike alternatives without choosing one", () => {
    expect(confusableVariants("DMCFSJU9O001")).toContain("DMCFSJU90001");
    expect(suggestDigits("2O3-4S")).toBe("20345");
  });
});
