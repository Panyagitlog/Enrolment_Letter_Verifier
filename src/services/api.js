// Renderer-side wrapper around the preload bridge (window.elv). Unwraps { ok, data, error }.
const bridge = () => {
  if (!window.elv) throw new Error("This feature needs the desktop application (Electron bridge not found).");
  return window.elv;
};
async function unwrap(p) {
  const r = await p;
  if (r && r.ok === false) { const e = new Error(r.error || "Operation failed."); e.code = r.code; throw e; }
  return r && "data" in r ? r.data : r;
}
export const hasBridge = () => !!window.elv;
export const api = {
  appInfo: () => unwrap(bridge().appInfo()),
  getSettings: () => unwrap(bridge().getSettings()),
  setSettings: (p) => unwrap(bridge().setSettings(p)),
  setDirty: (v) => bridge().setDirty(v),
  pickExcel: (requiredKeys) => unwrap(bridge().pickExcel(requiredKeys)),
  pickPdfs: () => unwrap(bridge().pickPdfs()),
  pickPdfFolder: () => unwrap(bridge().pickPdfFolder()),
  pickOutputDir: () => unwrap(bridge().pickOutputDir()),
  getOutputDir: () => unwrap(bridge().getOutputDir()),
  readPdf: (id) => unwrap(bridge().readPdf(id)),
  async dropFiles(files, requiredKeys) {
    const r = await bridge().dropFiles(files, requiredKeys);
    return { pdfs: r.pdfs?.ok === false ? [] : r.pdfs?.data ?? [], excel: r.excel ? await unwrap(Promise.resolve(r.excel)) : null, error: r.pdfs?.ok === false ? r.pdfs.error : null };
  },
  saveOutputs: (req) => unwrap(bridge().saveOutputs(req)),
  exportReport: (req) => unwrap(bridge().exportReport(req)),
  exportExtraction: (rows, outputDir) => unwrap(bridge().exportExtraction(rows, outputDir)),
  showItem: (p) => unwrap(bridge().showItem(p)),
  openOutput: () => unwrap(bridge().openOutput()),
};
