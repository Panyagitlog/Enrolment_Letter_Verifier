// Restricted bridge: the renderer can only call these named functions. No Node, no raw fs.
const { contextBridge, ipcRenderer, webUtils } = require("electron");
const call = (channel, ...args) => ipcRenderer.invoke(channel, ...args);
contextBridge.exposeInMainWorld("elv", {
  appInfo: () => call("app:info"),
  getSettings: () => call("settings:get"),
  setSettings: (patch) => call("settings:set", patch),
  setDirty: (v) => call("app:setDirty", !!v),
  pickExcel: (requiredKeys) => call("dialog:pickExcel", requiredKeys),
  pickPdfs: () => call("dialog:pickPdfs"),
  pickPdfFolder: () => call("dialog:pickPdfFolder"),
  pickOutputDir: () => call("dialog:pickOutputDir"),
  getOutputDir: () => call("output:getDir"),
  readPdf: (id) => call("pdf:read", id),
  /** Drag & drop: dropped File objects -> paths (main re-validates them). */
  dropFiles: (files, requiredKeys) => {
    const paths = Array.from(files || []).map((f) => webUtils.getPathForFile(f)).filter(Boolean);
    const excel = paths.find((p) => /\.(xlsx|xls|xlsm|csv)$/i.test(p));
    const rest = paths.filter((p) => p !== excel);
    return Promise.all([rest.length ? call("files:dropPdfs", rest) : Promise.resolve({ ok: true, data: [] }), excel ? call("files:dropExcel", excel, requiredKeys) : Promise.resolve(null)]).then(([pdfs, xl]) => ({ pdfs, excel: xl }));
  },
  saveOutputs: (req) => call("output:save", req),
  exportReport: (req) => call("export:report", req),
  exportExtraction: (rows, outputDir) => call("export:extraction", rows, outputDir),
  showItem: (p) => call("shell:show", p),
  openOutput: () => call("shell:openOutput"),
});
