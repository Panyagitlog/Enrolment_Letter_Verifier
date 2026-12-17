import React, { useEffect, useId, useRef, useState } from "react";
import { X, Eye, EyeOff, ZoomIn, ZoomOut, ChevronLeft, ChevronRight, FileSpreadsheet, Check, RotateCcw, FileText } from "lucide-react";
import { Btn, VerdictPill } from "./ui.jsx";
import { FIELDS, FIELD_RESULT_LABEL } from "../features/verification/fields.js";
import { fieldVerdict } from "../features/verification/engine.js";
import { maskAadhaar, formatAadhaar } from "../features/verification/aadhaar.js";
import { isoToDisplay } from "../features/verification/dates.js";
import { baseNameFor } from "../features/output/fileNaming.js";
import { api } from "../services/api.js";
import { pdfjs, pdfOptions } from "../services/runtime.js";

function PdfPreview({ fileId }) {
  const canvasRef = useRef(null);
  const [doc, setDoc] = useState(null);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1.1);
  const [err, setErr] = useState("");
  useEffect(() => {
    let cancelled = false, loaded = null;
    (async () => {
      try { const bytes = await api.readPdf(fileId); loaded = await pdfjs.getDocument({ data: bytes, isEvalSupported: false, verbosity: 0, ...pdfOptions() }).promise; if (!cancelled) setDoc(loaded); }
      catch (e) { if (!cancelled) setErr(e.message || "Preview unavailable."); }
    })();
    return () => { cancelled = true; loaded?.destroy?.(); };
  }, [fileId]);
  useEffect(() => {
    if (!doc) return;
    let task, dead = false;
    (async () => {
      const pg = await doc.getPage(page);
      const dpr = window.devicePixelRatio || 1;
      const vp = pg.getViewport({ scale: zoom * dpr });
      const c = canvasRef.current;
      if (!c || dead) return;
      c.width = vp.width; c.height = vp.height; c.style.width = `${vp.width / dpr}px`;
      task = pg.render({ canvasContext: c.getContext("2d"), viewport: vp });
      try { await task.promise; } catch { /* superseded render */ }
    })();
    return () => { dead = true; task?.cancel(); };
  }, [doc, page, zoom]);
  if (err) return <div className="alert warn">{err}</div>;
  return (
    <div>
      <div className="preview-tools">
        <button className="icon-btn" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={18} /></button>
        <span>Page {page} / {doc?.numPages ?? "…"}</span>
        <button className="icon-btn" aria-label="Next page" disabled={!doc || page >= doc.numPages} onClick={() => setPage(page + 1)}><ChevronRight size={18} /></button>
        <button className="icon-btn" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.5, z - 0.2))}><ZoomOut size={18} /></button>
        <span>{Math.round(zoom * 100)}%</span>
        <button className="icon-btn" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(3, z + 0.2))}><ZoomIn size={18} /></button>
      </div>
      <div className="preview"><canvas ref={canvasRef} /></div>
    </div>
  );
}

export default function ReviewDrawer({ s, result }) {
  const drawerRef = useRef(null);
  const setReviewIdRef = useRef(s.setReviewId);
  const titleId = useId();
  const [reveal, setReveal] = useState(false);
  const [drafts, setDrafts] = useState({});
  const [showRaw, setShowRaw] = useState(false);
  const doc = s.docs.find((d) => d.id === result.id);
  const fields = FIELDS.filter((f) => result.fields[f.key]);
  const show = (f, side) => {
    const x = result.fields[f.key];
    const raw = side === "excel" ? x.excel : x.pdf;
    if (!raw) return "";
    if (f.key === "aadhaarNumber") return reveal ? formatAadhaar(raw) : maskAadhaar(raw);
    if (f.kind === "date") { const iso = side === "excel" ? x.excelIso : x.pdfIso; return iso ? isoToDisplay(iso) : raw; }
    return raw;
  };
  useEffect(() => { setReviewIdRef.current = s.setReviewId; }, [s.setReviewId]);
  useEffect(() => {
    const previousFocus = document.activeElement;
    const drawer = drawerRef.current;
    drawer?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setReviewIdRef.current(null);
        return;
      }
      if (event.key !== "Tab" || !drawer) return;
      const focusable = drawer.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])');
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first) {
        event.preventDefault();
        drawer.focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (previousFocus && previousFocus.isConnected && typeof previousFocus.focus === "function") previousFocus.focus();
    };
  }, []);
  const naming = baseNameFor(result, result.manualName);
  const raw = doc?.extraction?.rawText;
  return (
    <div className="drawer-overlay" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && s.setReviewId(null)}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} ref={drawerRef}>
        <div className="drawer-head">
          <div style={{ flex: 1, minWidth: 0 }}>
            <small style={{ color: "var(--faint)", fontWeight: 700, letterSpacing: ".8px" }}>DOCUMENT REVIEW</small>
            <h2 id={titleId} className="drawer-title">{result.filename}</h2>
            <div className="row review-status"><VerdictPill verdict={result.verdict} /><b>{result.status}</b><span style={{ color: "var(--muted)" }}>{result.counts.matched}/{result.totalFields} fields match{result.masterRow ? ` · Excel row ${result.masterRow}` : ""}</span></div>
          </div>
          <Btn size="sm" icon={FileSpreadsheet} onClick={() => s.exportReport("document", [result])}>Document report</Btn>
          <button className="icon-btn" aria-label="Close review" onClick={() => s.setReviewId(null)}><X size={20} /></button>
        </div>
        <div className="drawer-body">
          <div className="card">
            <div className="toolbar"><b>Field-by-field comparison</b><span style={{ flex: 1 }} /><Btn size="sm" icon={reveal ? EyeOff : Eye} onClick={() => setReveal(!reveal)}>{reveal ? "Hide Aadhaar" : "Reveal Aadhaar"}</Btn></div>
            <div className="table-wrap cmp-scroll" role="region" aria-label="Field comparison" tabIndex={0}>
              <table className="cmp">
                <thead><tr><th>FIELD</th><th>EXCEL VALUE</th><th>EXTRACTED PDF VALUE</th><th>RESULT</th><th>MANUAL REVIEW</th></tr></thead>
                <tbody>
                {fields.map((f) => {
                  const x = result.fields[f.key];
                  const v = fieldVerdict(x.result);
                  const draft = drafts[f.key];
                  const canEdit = !!doc?.extraction;
                  return (
                    <tr key={f.key} className={v === "MATCH" && !x.lowConfidence ? "" : v === "MISMATCH" ? "bad" : "warn"}>
                      <td><b>{f.label}</b></td>
                      <td className="mono">{show(f, "excel") || <i style={{ color: "var(--faint)" }}>(blank)</i>}</td>
                      <td className="mono">
                        {show(f, "pdf") || <i style={{ color: "var(--faint)" }}>(not found)</i>}
                        {x.source && <div className="source-note">{x.source === "ocr" ? `OCR · confidence ${x.confidence == null ? "?" : Math.round(x.confidence) + "%"}` : x.source === "manual" ? "confirmed manually" : "embedded text"}</div>}
                        {x.source === "manual" && x.pdfOriginal && x.pdfOriginal !== x.pdf && <div className="source-note">original reading kept: {f.key === "aadhaarNumber" && !reveal ? maskAadhaar(x.pdfOriginal) : x.pdfOriginal}</div>}
                        {x.suggestion && <div style={{ fontFamily: "inherit", fontSize: 11, color: "var(--warn)" }}>Suggested (not applied): {f.key === "aadhaarNumber" && !reveal ? maskAadhaar(x.suggestion) : x.suggestion}</div>}
                      </td>
                      <td><VerdictPill verdict={v} /><div className="comparison-message">{x.message || FIELD_RESULT_LABEL[x.result]}</div></td>
                      <td style={{ minWidth: 190 }}>
                        {canEdit ? (
                          <div className="manual-inputs">
                            <input className="edit" type="text" aria-label={`Correct ${f.label}`} placeholder="Type the value shown in the PDF" value={draft ?? ""} onChange={(e) => setDrafts({ ...drafts, [f.key]: e.target.value })} />
                            <div className="row row-tight">
                              <Btn size="sm" icon={Check} disabled={!draft?.trim()} onClick={() => { s.setReview(result.id, f.key, { confirmedValue: draft.trim(), confirmed: true }); setDrafts({ ...drafts, [f.key]: "" }); }}>Apply</Btn>
                              {x.source === "ocr" && x.lowConfidence && <Btn size="sm" onClick={() => s.setReview(result.id, f.key, { confirmed: true })}>Reading is correct</Btn>}
                              {x.manual && <Btn size="sm" icon={RotateCcw} onClick={() => s.clearReview(result.id, f.key)}>Undo</Btn>}
                            </div>
                          </div>
                        ) : <span style={{ color: "var(--faint)" }}>—</span>}
                      </td>
                    </tr>
                  );
                })}
                </tbody>
              </table>
            </div>
          </div>
          <div className="card card-pad">
            <h2>Why this result?</h2>
            {result.sortedIssues.filter((i) => i.severity !== "info").length === 0 ? <p className="sub">No problems found. {result.nextAction}</p> : (
              <>{result.sortedIssues.filter((i) => i.severity !== "info").map((i, n) => <div className="issue" key={n}><b style={{ minWidth: 150 }}>{i.label || i.code}</b><span>{i.message}</span></div>)}<div className="alert info"><b>Next action:</b>&nbsp;{result.nextAction}</div></>
            )}
            {result.ocr.used && <p className="sub ocr-note">OCR was used on {result.ocr.pages} page(s). Confidence alone does not prove a reading is right — confirm flagged values against the preview.</p>}
          </div>
          <div className="card card-pad">
            <h2>Output file name</h2>
            <p className="sub">{naming.kind === "verified" ? "Verified name built from the Excel record:" : naming.kind === "manual" ? "Custom name:" : "Not verified, so the safe fallback name is used until you rename it:"} <b className="mono">{naming.base}.pdf</b></p>
            <div className="row filename-row"><input type="text" style={{ flex: 1 }} aria-label="Custom output file name" placeholder="Optional: type a file name (without .pdf)" defaultValue={result.manualName} onBlur={(e) => s.setManualName(result.id, e.target.value)} /></div>
          </div>
          {doc && <div className="card card-pad"><h2 className="preview-heading">PDF preview</h2><PdfPreview fileId={doc.fileId} /></div>}
          {raw && <div className="card card-pad"><button className="btn sm" onClick={() => setShowRaw(!showRaw)}><FileText size={14} />{showRaw ? "Hide" : "Show"} extracted text (Aadhaar masked)</button>{showRaw && <pre className="raw">{raw}</pre>}</div>}
        </div>
      </aside>
    </div>
  );
}
