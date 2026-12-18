// Electron main process: secure window, local-only app:// protocol, validated IPC.
const { app, BrowserWindow, dialog, ipcMain, protocol, session, shell, Menu, safeStorage } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const { loadFeature } = require("./esm.cjs");
const V = require("./validators.cjs");
const { createStore } = require("./services/store.cjs");
const { createRegistry } = require("./services/fileRegistry.cjs");
const { saveOutputs, withOutputNames, buildReports, stamp } = require("./services/output.cjs");

const DEV_URL = process.env.ELV_DEV ? "http://127.0.0.1:5173" : "";
const E2E = process.env.ELV_E2E === "1"; // test hook: native dialogs answered from environment variables
const DIST = path.join(__dirname, "..", "dist");
function getSupabaseOrigin() {
  if (DEV_URL && process.env.VITE_SUPABASE_URL) {
    try {
      const url = new URL(process.env.VITE_SUPABASE_URL);
      if (url.protocol === "https:" && url.hostname) return url.origin;
    } catch { return ""; }
  }
  if (!DEV_URL) {
    try {
      const config = JSON.parse(fs.readFileSync(path.join(DIST, "supabase-origin.json"), "utf8"));
      const url = new URL(config.origin);
      if (url.protocol === "https:" && url.hostname) return url.origin;
    } catch { return ""; }
  }
  try {
    const envText = fs.readFileSync(path.join(__dirname, "..", ".env"), "utf8");
    const match = envText.match(/^\s*VITE_SUPABASE_URL\s*=\s*(?:"([^"]*)"|'([^']*)'|([^#\r\n]*))\s*$/m);
    const url = new URL((match?.[1] || match?.[2] || match?.[3] || "").trim());
    if (url.protocol === "https:" && url.hostname) return url.origin;
  } catch { return ""; }
  return "";
}
const SUPABASE_ORIGIN = getSupabaseOrigin();
const { createCloud } = require("./services/cloud.cjs");
let cloud, nativeJobs=0;
function cloudConfig(){ try { return JSON.parse(fs.readFileSync(path.join(DIST,"supabase-origin.json"),"utf8")); } catch { return {}; } }
const APP_NAME = "6 Field Lot Lens";
const DEVELOPER = "Pranav Phalke";

protocol.registerSchemesAsPrivileged([{ scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } }]);
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".ico": "image/x-icon", ".gz": "application/gzip", ".map": "application/json", ".pfb": "application/octet-stream", ".ttf": "font/ttf", ".bcmap": "application/octet-stream" };
const CSP = ["default-src 'self'", "script-src 'self' 'wasm-unsafe-eval'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self'", `connect-src 'self' blob: data: ${SUPABASE_ORIGIN}`, "worker-src 'self' blob:", "object-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'self'"].join("; ");

let win = null, store, registry, dirty = false, sessionOutputDir = "";
if (!app.requestSingleInstanceLock()) app.quit();
else app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 1100, minHeight: 700, backgroundColor: "#0d1b34", title: APP_NAME, show: false,
    icon: path.join(__dirname, "..", "build", "icon.png"),
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, devTools: !app.isPackaged || !!process.env.ELV_DEV },
  });
  win.once("ready-to-show", () => win.show());
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith("app://") && !(DEV_URL && url.startsWith(DEV_URL))) e.preventDefault(); });
  win.on("close", (e) => {
    if (!dirty || E2E) return;
    const choice = dialog.showMessageBoxSync(win, { type: "warning", buttons: ["Cancel", "Close without saving"], defaultId: 0, cancelId: 0, title: APP_NAME, message: "You have verification results that were not exported.", detail: "Export the reports or save the documents first, or close anyway and lose the results." });
    if (choice === 0) e.preventDefault();
  });
  win.on("closed", () => { win = null; });
  win.loadURL(DEV_URL || "app://local/index.html");
}

function setupSecurity() {
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  session.defaultSession.webRequest.onHeadersReceived((details, cb) => {
    const headers = { ...details.responseHeaders };
    if (details.url.startsWith("app://")) headers["Content-Security-Policy"] = [CSP];
    cb({ responseHeaders: headers });
  });
  // Only the local app, dev server, and configured Supabase Auth origin may connect.
  session.defaultSession.webRequest.onBeforeRequest((details, cb) => {
    const u = details.url;
    let isSupabase = false;
    try { isSupabase = !!SUPABASE_ORIGIN && new URL(u).origin === SUPABASE_ORIGIN; } catch { /* Non-URL schemes are checked below. */ }
    const ok = u.startsWith("app://") || u.startsWith("devtools://") || u.startsWith("blob:") || u.startsWith("data:") || isSupabase || (DEV_URL && (u.startsWith(DEV_URL) || u.startsWith("ws://127.0.0.1")));
    cb({ cancel: !ok });
  });
  protocol.handle("app", async (req) => {
    try {
      let p = decodeURIComponent(new URL(req.url).pathname);
      if (p === "/" || p === "") p = "/index.html";
      const full = path.normalize(path.join(DIST, p));
      if (!full.startsWith(DIST + path.sep)) return new Response("Forbidden", { status: 403 });
      return new Response(await fsp.readFile(full), { headers: { "Content-Type": MIME[path.extname(full).toLowerCase()] || "application/octet-stream" } });
    } catch { return new Response("Not found", { status: 404 }); }
  });
}

// Handlers return { ok, data } / { ok:false, error } so validation errors never surface as raw exceptions.
function handle(channel, fn) {
  ipcMain.handle(channel, async (event, ...args) => {
    if (!win || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame) return { ok: false, error: "Untrusted sender." };
    try {
      const localJob=/^(dialog:|files:|pdf:|output:|export:|shell:)/.test(channel);
      if(localJob){await cloud.requireAuth();if(cloud.isBusy())throw new Error("A release operation is running.");nativeJobs++;}
      try{return { ok: true, data: await fn(...args) };}finally{if(localJob)nativeJobs--;}
    } catch (e) { return { ok: false, error: e.message || String(e), code: e.code || e.name }; }
  });
}
const splitList = (v) => (v ? v.split("|").filter(Boolean) : []);

async function importExcel(p, requiredKeys) {
  const info = await registry.register(p, "excel");
  if (!info) throw new Error("That file is not a supported Excel or CSV file. Use .xlsx, .xls, .xlsm or .csv.");
  const { parseExcelBuffer } = await loadFeature("excel-import/excelParser.js");
  const buf = await registry.readBytes(info.id, "excel");
  const keys = Array.isArray(requiredKeys) && requiredKeys.every((k) => typeof k === "string") ? requiredKeys : undefined;
  try {
    const master = parseExcelBuffer(buf, info.name, keys ? { requiredKeys: keys } : undefined);
    if (!master || !master.columns || !Array.isArray(master.records)) {
      throw new Error("The Excel file could not be read properly. Save it as a clean .xlsx or .csv file and try again.");
    }
    return { file: info, master };
  } catch (e) {
    const err = new Error(e && e.message ? e.message : "The Excel file could not be opened. Save it as a clean .xlsx or .csv file and try again.");
    err.code = e && e.code ? e.code : "EXCEL_INVALID";
    throw err;
  }
}

function registerIpc() {
  handle("cloud:authorize", t=>cloud.authorize(t,true));
  handle("cloud:clear", ()=>{cloud.clear();dirty=false;});
  handle("cloud:sessionGet", ()=>cloud.sessionGet());
  handle("cloud:sessionSet", v=>cloud.sessionSet(v));
  handle("cloud:sessionRemove", ()=>cloud.sessionRemove());
  handle("cloud:workspace", v=>cloud.setWorkspace(V.bool(v,"workspace")));
  handle("cloud:check", ()=>cloud.check());
  handle("cloud:update", ()=>cloud.update());
  handle("cloud:install", automatic=>cloud.install(automatic===true));
  handle("cloud:inspectExe", (p,metadata)=>cloud.inspectExe(p,metadata));
  handle("cloud:publish", n=>cloud.publish(n));
  handle("cloud:admin", b=>cloud.admin(b));
  handle("app:info", () => ({ name: APP_NAME, version: app.getVersion(), packaged:app.isPackaged, developer: DEVELOPER, electron: process.versions.electron, chrome: process.versions.chrome, platform: process.platform }));
  handle("settings:get", () => store.getSettings());
  handle("settings:set", (patch) => store.setSettings(patch));
  handle("app:setDirty", (v) => { dirty = V.bool(v, "dirty"); });

  handle("dialog:pickExcel", async (requiredKeys) => {
    if (E2E && process.env.ELV_E2E_EXCEL) return importExcel(process.env.ELV_E2E_EXCEL, requiredKeys);
    const r = await dialog.showOpenDialog(win, { title: "Choose the Excel / CSV master file", properties: ["openFile"], filters: [{ name: "Excel / CSV", extensions: ["xlsx", "xls", "xlsm", "csv"] }] });
    return r.canceled || !r.filePaths[0] ? null : importExcel(r.filePaths[0], requiredKeys);
  });
  handle("files:dropExcel", (p, requiredKeys) => importExcel(V.absPath(p, "path"), requiredKeys));
  handle("dialog:pickPdfs", async () => {
    const paths = E2E && process.env.ELV_E2E_PDFS ? splitList(process.env.ELV_E2E_PDFS) : (await dialog.showOpenDialog(win, { title: "Choose enrolment letter PDFs", properties: ["openFile", "multiSelections"], filters: [{ name: "PDF documents", extensions: ["pdf"] }] })).filePaths;
    return (await Promise.all(paths.map((p) => registry.register(p, "pdf")))).filter(Boolean);
  });
  handle("dialog:pickPdfFolder", async () => {
    const dir = E2E && process.env.ELV_E2E_FOLDER ? process.env.ELV_E2E_FOLDER : (await dialog.showOpenDialog(win, { title: "Choose a folder containing PDFs", properties: ["openDirectory"] })).filePaths[0];
    if (!dir) return [];
    const files = await registry.listPdfsInFolder(dir, store.getSettings().includeSubfolders);
    return (await Promise.all(files.map((p) => registry.register(p, "pdf")))).filter(Boolean);
  });
  handle("files:dropPdfs", async (paths) => {
    V.arr(paths, "paths", 5000).forEach((p) => V.absPath(p, "path"));
    const out = [];
    for (const p of paths) {
      const st = await fsp.stat(p).catch(() => null);
      if (st?.isDirectory()) for (const f of await registry.listPdfsInFolder(p, store.getSettings().includeSubfolders)) out.push(await registry.register(f, "pdf"));
      else out.push(await registry.register(p, "pdf"));
    }
    return out.filter(Boolean);
  });
  handle("pdf:read", async (id) => {
    const buf = await registry.readBytes(V.str(id, "id", { max: 100, allowEmpty: false }), "pdf");
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  });
  handle("dialog:pickOutputDir", async () => {
    if (E2E && process.env.ELV_E2E_OUT) { sessionOutputDir = process.env.ELV_E2E_OUT; return sessionOutputDir; }
    const r = await dialog.showOpenDialog(win, { title: "Choose the output folder", properties: ["openDirectory", "createDirectory"], defaultPath: sessionOutputDir || store.getSettings().outputDir || undefined });
    if (r.canceled || !r.filePaths[0]) return null;
    sessionOutputDir = r.filePaths[0];
    return sessionOutputDir;
  });
  handle("output:getDir", () => sessionOutputDir || store.getSettings().outputDir || "");
  handle("output:save", async (req) => {
    if (!V.isPlainObject(req)) throw new Error("Invalid request.");
    const outputDir = V.absPath(req.outputDir, "outputDir");
    sessionOutputDir = outputDir;
    const entries = V.arr(req.entries, "entries").map((e) => {
      if (!V.isPlainObject(e) || !V.isPlainObject(e.result)) throw new Error("Invalid entry.");
      return { id: V.str(e.id, "id", { max: 100, allowEmpty: false }), result: e.result, manualName: e.manualName ? V.str(e.manualName, "manualName", { max: 200 }) : "" };
    });
    return saveOutputs({
      registry, entries, outputDir, organise: V.bool(req.organise, "organise"), conflictMode: V.oneOf(req.conflictMode, "conflictMode", ["ask", "overwrite", "keepBoth", "skip"]),
      saveDocuments: V.bool(req.saveDocuments, "saveDocuments"), individualReports: !!req.individualReports, batchFormats: { pdf: !!req.batchFormats?.pdf, xlsx: !!req.batchFormats?.xlsx },
      excelName: V.str(req.excelName ?? "", "excelName", { max: 300 }), includeFullAadhaar: !store.getSettings().maskAadhaarInExports,
    });
  });
  handle("export:report", async (req) => {
    if (!V.isPlainObject(req) || !Array.isArray(req.results)) throw new Error("Invalid request.");
    const format = V.oneOf(req.format, "format", ["pdf", "xlsx", "exceptions", "document"]);
    const s = store.getSettings();
    const excelName = V.str(req.excelName ?? "", "excelName", { max: 300 });
    const named = await withOutputNames(req.results.map((r) => ({ result: r })), s.organiseOutput);
    let buf, name, filters;
    if (format === "document") {
      const { buildDocumentPdf } = await loadFeature("reports/pdfReport.js");
      const { baseNameFor } = await loadFeature("output/fileNaming.js");
      buf = Buffer.from(buildDocumentPdf({ result: named[0], excelName }));
      name = `${baseNameFor(named[0]).base}.pdf`; filters = [{ name: "PDF report", extensions: ["pdf"] }];
    } else if (format === "pdf") { buf = await buildReports("pdf", { results: named, excelName }); name = `Enrolment_Verification_Summary_${stamp()}.pdf`; filters = [{ name: "PDF report", extensions: ["pdf"] }]; }
    else { buf = await buildReports("xlsx", { results: named, excelName, includeFullAadhaar: !s.maskAadhaarInExports, onlyExceptions: format === "exceptions" }); name = `${format === "exceptions" ? "Enrolment_Verification_Exceptions" : "Enrolment_Verification_Details"}_${stamp()}.xlsx`; filters = [{ name: "Excel workbook", extensions: ["xlsx"] }]; }
    const dir = sessionOutputDir || s.outputDir || app.getPath("documents");
    let filePath;
    if (E2E && process.env.ELV_E2E_OUT) filePath = path.join(process.env.ELV_E2E_OUT, name);
    else { const r = await dialog.showSaveDialog(win, { title: "Save report", defaultPath: path.join(dir, name), filters }); if (r.canceled || !r.filePath) return { canceled: true }; filePath = r.filePath; }
    await fsp.writeFile(filePath, buf);
    registry.markWritten(filePath);
    return { canceled: false, path: filePath };
  });
  handle("export:extraction", async (rows, outputDir) => {
    V.arr(rows, "rows", 5000);
    const dir = outputDir ? V.absPath(outputDir, "outputDir") : (sessionOutputDir || store.getSettings().outputDir || app.getPath("documents"));
    const dirStat = await fsp.stat(dir).catch(() => null);
    if (!dirStat?.isDirectory()) throw new Error("The selected output folder is not available. Choose another folder.");
    const { buildExtractionReport } = await loadFeature("reports/extractionReport.js");
    const buf = await buildExtractionReport(rows);
    const name = `Enrolment_Data_Extraction_${stamp()}.xlsx`;
    const r = await dialog.showSaveDialog(win, { title: "Save extracted data", defaultPath: path.join(dir, name), filters: [{ name: "Excel workbook", extensions: ["xlsx"] }] });
    if (r.canceled || !r.filePath) return { canceled: true };
    await fsp.writeFile(r.filePath, Buffer.from(buf));
    registry.markWritten(r.filePath);
    return { canceled: false, path: r.filePath };
  });
  handle("shell:show", (p) => { const full = V.absPath(p, "path"); if (registry.wasWritten(full)) shell.showItemInFolder(full); });
  handle("shell:openOutput", async () => { const d = sessionOutputDir || store.getSettings().outputDir; if (d) await shell.openPath(d); });
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  store = createStore(app.getPath("userData"));
  registry = createRegistry();
  setupSecurity();
  cloud=createCloud({app,safeStorage,dialog,getWindow:()=>win,origin:SUPABASE_ORIGIN,config:cloudConfig(),blocked:()=>dirty||nativeJobs>0,emit:x=>{if(win&&!win.isDestroyed())win.webContents.send("cloud:progress",x);}});
  registerIpc();
  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
