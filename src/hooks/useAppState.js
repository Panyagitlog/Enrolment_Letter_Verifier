import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, hasBridge } from "../services/api.js";
import { BatchRunner, evaluateAll } from "../services/batch.js";
import { summarise } from "../features/reports/reportData.js";

const DEFAULT_SETTINGS = { outputDir: "", organiseOutput: true, exportPdf: true, exportExcel: true, ocrQuality: "balanced", reviewLowConfidence: true, ocrConfidenceThreshold: 80, maskAadhaarInExports: true, confirmOverwrite: true, dateOrder: "DMY", aadhaarChecksum: "warn", includeSubfolders: false, fieldMode: "core", firstRunDone: true, sidebarCollapsed: false };

export function useAppState() {
  const [info, setInfo] = useState({ name: "Enrolment Letter Verifier", version: "2.1.0", developer: "Pranav Phalke" });
  const [settings, setSettingsState] = useState(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);
  const [page, setPage] = useState("verify");
  const [excel, setExcel] = useState(null);
  const [docs, setDocs] = useState([]);
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState({ index: 0, total: 0, name: "", message: "" });
  const [toasts, setToasts] = useState([]);
  const [confirm, setConfirm] = useState(null);
  const [reviewId, setReviewId] = useState(null);
  const [saved, setSaved] = useState(true);
  const runner = useRef(null);

  const toast = useCallback((text, tone = "") => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t, { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === "bad" ? 9000 : 4500);
  }, []);
  const dismissToast = (id) => setToasts((t) => t.filter((x) => x.id !== id));
  const fail = useCallback((error) => {
    const message = error && typeof error === "object" && "message" in error && typeof error.message === "string" && error.message.trim()
      ? error.message
      : typeof error === "string" && error.trim()
        ? error
        : "The operation could not be completed. Review the selected files or settings and try again.";
    toast(message, "bad");
  }, [toast]);

  useEffect(() => {
    (async () => {
      try { if (hasBridge()) { setInfo(await api.appInfo()); setSettingsState(await api.getSettings()); } } catch (e) { fail(e); }
      setReady(true);
    })();
  }, [fail]);

  const updateSettings = useCallback(async (patch) => {
    setSettingsState((s) => ({ ...s, ...patch }));
    try { setSettingsState(await api.setSettings(patch)); } catch (e) { fail(e); try { setSettingsState(await api.getSettings()); } catch { /* ignore */ } }
  }, [fail]);

  const results = useMemo(() => evaluateAll(docs, excel, settings), [docs, excel, settings]);
  const stats = useMemo(() => {
    const s = summarise(results);
    return { total: s.total, match: results.filter((r) => r.verdict === "MATCH").length, mismatch: results.filter((r) => r.verdict === "MISMATCH").length, na: results.filter((r) => r.verdict === "NOT AVAILABLE").length, failures: s.failures, raw: s };
  }, [results]);

  useEffect(() => { if (hasBridge()) api.setDirty(running || (results.length > 0 && !saved)); }, [results.length, saved, running]);

  const addPdfs = useCallback((list) => {
    if (!list?.length) return;
    setDocs((old) => {
      const have = new Set(old.map((d) => d.fileId));
      const fresh = list.filter((f) => !have.has(f.id)).map((f) => ({ id: f.id, fileId: f.id, name: f.name, size: f.size, state: "queued", reviews: {}, manualName: "", path: null }));
      return [...old, ...fresh];
    });
  }, []);
  const importExcelResult = useCallback((r) => {
    if (!r) return;
    setExcel({ ...r.master, file: r.file });
    toast(`Loaded ${r.master.recordCount} student records from “${r.master.sheetName}”.`, "ok");
  }, [toast]);

  const chooseExcel = useCallback(async () => {
    try {
      const picked = await api.pickExcel();
      if (!picked) {
        toast("No Excel file was selected.", "bad");
        return;
      }
      importExcelResult(picked);
    } catch (e) { fail(e); }
  }, [fail, importExcelResult, toast]);
  const choosePdfs = useCallback(async () => { try { addPdfs(await api.pickPdfs()); } catch (e) { fail(e); } }, [addPdfs, fail]);
  const choosePdfFolder = useCallback(async () => { try { const l = await api.pickPdfFolder(); if (!l.length) toast("No PDF files were found in that folder."); addPdfs(l); } catch (e) { fail(e); } }, [addPdfs, fail, toast]);
  const handleDrop = useCallback(async (files) => {
    if (running) return;
    try {
      const r = await api.dropFiles(files);
      if (r.error) toast(r.error, "bad");
      if (r.excel) importExcelResult(r.excel);
      if (r.pdfs.length) addPdfs(r.pdfs);
      if (!r.excel && !r.pdfs.length && !r.error) toast("Only PDF files and Excel / CSV files can be dropped here.", "bad");
    } catch (e) { fail(e); }
  }, [running, addPdfs, importExcelResult, fail, toast]);

  const runDocs = useCallback(async (list) => {
    if (!list.length) return;
    const r = new BatchRunner({ settings, onDoc: (d) => setDocs((old) => old.map((x) => (x.id === d.id ? { ...x, ...d, reviews: x.reviews, manualName: x.manualName } : x))), onProgress: setProgress });
    runner.current = r;
    setRunning(true); setPaused(false); setSaved(false);
    setProgress({ index: 0, total: list.length, name: "", message: "Starting" });
    try { const out = await r.run(list); toast(out.cancelled ? "Verification cancelled. Finished documents are kept." : "Verification finished.", out.cancelled ? "" : "ok"); } catch (e) { fail(e); }
    runner.current = null; setRunning(false); setPaused(false);
  }, [settings, toast, fail]);

  const start = useCallback(() => runDocs(docs.filter((d) => d.state === "queued" || d.state === "cancelled").map((d) => ({ ...d, state: "queued" }))), [docs, runDocs]);
  const retryFailed = useCallback(() => runDocs(docs.filter((d) => ["failed", "cancelled", "queued"].includes(d.state)).map((d) => ({ ...d, state: "queued" }))), [docs, runDocs]);
  const togglePause = () => { const r = runner.current; if (!r) return; if (r.paused) { r.resume(); setPaused(false); } else { r.pause(); setPaused(true); } };
  const cancelRun = () => setConfirm({ title: "Cancel verification?", message: "Documents already processed are kept. The current document will be stopped and can be run again.", confirmText: "Cancel verification", danger: true, onConfirm: () => { runner.current?.cancel(); setConfirm(null); } });

  const removeDoc = (id) => setDocs((d) => d.filter((x) => x.id !== id));
  const askClearPdfs = () => setConfirm({ title: "Remove all PDFs?", message: "The selected PDFs and any results will be cleared. Your files on disk are not touched.", confirmText: "Remove all", danger: true, onConfirm: () => { setDocs([]); setConfirm(null); } });
  const askClearAll = () => setConfirm({ title: "Reset the workspace?", message: results.length && !saved ? "You have results that were not exported or saved. They will be lost." : "The Excel file, PDFs and results will be cleared.", confirmText: "Reset", danger: true, onConfirm: () => { setDocs([]); setExcel(null); setSaved(true); setConfirm(null); } });
  const askClearResults = () => setConfirm({ title: "Clear results?", message: results.length && !saved ? "The results were not exported or saved yet and will be lost. The PDFs stay in the list so you can run again." : "Results will be cleared. The PDFs stay in the list.", confirmText: "Clear results", danger: true, onConfirm: () => { setDocs((d) => d.map((x) => ({ ...x, state: "queued", extraction: null, error: null, hash: null, reviews: {}, manualName: "" }))); setReviewId(null); setSaved(true); setConfirm(null); } });

  const patchDoc = (id, fn) => setDocs((d) => d.map((x) => (x.id === id ? fn(x) : x)));
  const setReview = (id, key, review) => { setSaved(false); patchDoc(id, (x) => ({ ...x, reviews: { ...x.reviews, [key]: { ...(x.reviews[key] || {}), ...review, at: new Date().toISOString() } } })); };
  const clearReview = (id, key) => patchDoc(id, (x) => { const r = { ...x.reviews }; delete r[key]; return { ...x, reviews: r }; });
  const setManualName = (id, name) => patchDoc(id, (x) => ({ ...x, manualName: name }));

  const exportReport = useCallback(async (format, only) => {
    if (running) { toast("Wait for verification to finish before exporting reports.", "bad"); return; }
    try {
      const r = await api.exportReport({ format, results: only ?? results, excelName: excel?.file?.name ?? "" });
      if (!r.canceled) { toast(`Report saved: ${r.path}`, "ok"); setSaved(true); }
    } catch (e) { fail(e); }
  }, [results, excel, toast, fail, running]);
  const saveOutputs = useCallback(async (opts, conflictMode = "ask") => {
    if (running) throw new Error("Wait for verification to finish before saving documents and reports.");
    const entries = results.map((r) => ({ id: r.fileId, result: r, manualName: r.manualName }));
    const out = await api.saveOutputs({ entries, outputDir: opts.outputDir, organise: opts.organise, conflictMode, saveDocuments: opts.saveDocuments, individualReports: opts.individualReports, batchFormats: opts.batchFormats, excelName: excel?.file?.name ?? "" });
    if (!out.needsConfirmation) setSaved(true);
    return out;
  }, [results, excel, running]);

  return { info, settings, ready, updateSettings, page, setPage, excel, docs, results, stats, running, paused, progress, toasts, dismissToast, toast, confirm, setConfirm, reviewId, setReviewId, saved, setSaved, chooseExcel, choosePdfs, choosePdfFolder, handleDrop, start, retryFailed, togglePause, cancelRun, removeDoc, askClearPdfs, askClearAll, askClearResults, setReview, clearReview, setManualName, exportReport, saveOutputs, fail };
}
