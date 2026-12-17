// Strict validation for everything arriving over IPC. The renderer is treated as untrusted.
const path = require("node:path");
class IpcValidationError extends Error { constructor(message) { super(message); this.name = "IpcValidationError"; } }
const fail = (m) => { throw new IpcValidationError(m); };
const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
function str(v, name, { max = 4096, allowEmpty = true } = {}) {
  if (typeof v !== "string") fail(`${name} must be a string.`);
  if (v.length > max) fail(`${name} is too long.`);
  if (!allowEmpty && !v.trim()) fail(`${name} must not be empty.`);
  if (v.includes("\u0000")) fail(`${name} contains an invalid character.`);
  return v;
}
const bool = (v, name) => (typeof v === "boolean" ? v : fail(`${name} must be true or false.`));
const oneOf = (v, name, list) => (list.includes(v) ? v : fail(`${name} has an unsupported value.`));
const intRange = (v, name, min, max) => (Number.isInteger(v) && v >= min && v <= max ? v : fail(`${name} must be a whole number between ${min} and ${max}.`));
function arr(v, name, max = 5000) {
  if (!Array.isArray(v)) fail(`${name} must be a list.`);
  if (v.length > max) fail(`${name} has too many items.`);
  return v;
}
function absPath(v, name) {
  str(v, name, { max: 1024, allowEmpty: false });
  if (!path.isAbsolute(v)) fail(`${name} must be an absolute path.`);
  return path.normalize(v);
}
const SETTINGS_SCHEMA = {
  outputDir: (v) => (v === "" ? "" : absPath(v, "outputDir")),
  organiseOutput: (v) => bool(v, "organiseOutput"), exportPdf: (v) => bool(v, "exportPdf"), exportExcel: (v) => bool(v, "exportExcel"),
  ocrQuality: (v) => oneOf(v, "ocrQuality", ["fast", "balanced", "accurate"]), reviewLowConfidence: (v) => bool(v, "reviewLowConfidence"),
  ocrConfidenceThreshold: (v) => intRange(v, "ocrConfidenceThreshold", 40, 99), maskAadhaarInExports: (v) => bool(v, "maskAadhaarInExports"),
  confirmOverwrite: (v) => bool(v, "confirmOverwrite"), dateOrder: (v) => oneOf(v, "dateOrder", ["DMY", "MDY"]),
  aadhaarChecksum: (v) => oneOf(v, "aadhaarChecksum", ["warn", "error"]), includeSubfolders: (v) => bool(v, "includeSubfolders"),
  fieldMode: (v) => oneOf(v, "fieldMode", ["core", "full"]), firstRunDone: (v) => bool(v, "firstRunDone"), sidebarCollapsed: (v) => bool(v, "sidebarCollapsed"),
};
const DEFAULT_SETTINGS = { outputDir: "", organiseOutput: true, exportPdf: true, exportExcel: true, ocrQuality: "balanced", reviewLowConfidence: true, ocrConfidenceThreshold: 80, maskAadhaarInExports: true, confirmOverwrite: true, dateOrder: "DMY", aadhaarChecksum: "warn", includeSubfolders: false, fieldMode: "core", firstRunDone: false, sidebarCollapsed: false };
function validateSettingsPatch(patch) {
  if (!isPlainObject(patch)) fail("Settings must be an object.");
  const out = {};
  for (const [k, v] of Object.entries(patch)) {
    if (!Object.prototype.hasOwnProperty.call(SETTINGS_SCHEMA, k)) fail(`Unknown setting "${k}".`);
    out[k] = SETTINGS_SCHEMA[k](v);
  }
  return out;
}
module.exports = { IpcValidationError, isPlainObject, str, bool, oneOf, intRange, arr, absPath, validateSettingsPatch, DEFAULT_SETTINGS };
