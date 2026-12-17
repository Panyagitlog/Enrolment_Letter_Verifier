import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const V = require("../../electron/validators.cjs");
describe("IPC validators (main process)", () => {
  it("rejects relative output paths and unknown settings", () => {
    expect(() => V.absPath("relative/out", "outputDir")).toThrow();
    expect(() => V.validateSettingsPatch({ hackMe: true })).toThrow(/Unknown setting/);
  });
  it("accepts a valid settings patch and rejects bad enum values", () => {
    expect(V.validateSettingsPatch({ ocrQuality: "fast", fieldMode: "full" })).toEqual({ ocrQuality: "fast", fieldMode: "full" });
    expect(() => V.validateSettingsPatch({ ocrQuality: "turbo" })).toThrow();
    expect(() => V.intRange(5, "x", 40, 99)).toThrow();
  });
});
