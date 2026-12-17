// Tiny JSON persistence for settings (userData folder). Atomic writes.
const fs = require("node:fs");
const path = require("node:path");
const { DEFAULT_SETTINGS, validateSettingsPatch } = require("../validators.cjs");
function atomicWrite(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text, "utf8");
  fs.renameSync(tmp, file);
}
function readJson(file, fallback) { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return fallback; } }
function createStore(dir) {
  const settingsFile = path.join(dir, "settings.json");
  let settings = { ...DEFAULT_SETTINGS };
  const saved = readJson(settingsFile, {});
  try { settings = { ...settings, ...validateSettingsPatch(Object.fromEntries(Object.entries(saved).filter(([k]) => k in DEFAULT_SETTINGS))) }; } catch { /* corrupted file: defaults */ }
  return {
    getSettings: () => ({ ...settings }),
    setSettings(patch) { settings = { ...settings, ...validateSettingsPatch(patch) }; atomicWrite(settingsFile, JSON.stringify(settings, null, 2)); return { ...settings }; },
  };
}
module.exports = { createStore };
