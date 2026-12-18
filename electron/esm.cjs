// src/features are ES modules shared with the renderer; the main process is CommonJS, so it loads them with import().
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const cache = new Map();
const bundled = new Set(["reports/excelReport.js", "reports/extractionReport.js"]);
function loadFeature(relativePath) {
  const root = bundled.has(relativePath) ? path.join(__dirname, "..", "dist", "features") : path.join(__dirname, "..", "src", "features");
  const file = bundled.has(relativePath) ? relativePath.replace(/\.js$/, ".cjs") : relativePath;
  if (!cache.has(relativePath)) cache.set(relativePath, import(pathToFileURL(path.join(root, file)).href));
  return cache.get(relativePath);
}
module.exports = { loadFeature };
