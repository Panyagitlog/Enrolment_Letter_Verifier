import React, { useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, Download, FileText, Files, FolderOpen, Loader2, LogOut, ScanLine, ShieldCheck, Sparkles, Trash2, X } from "lucide-react";
import AccountMenu from "../components/AccountMenu.jsx";
import { api } from "../services/api.js";
import { BatchRunner } from "../services/batch.js";
import { FIELDS } from "../features/verification/fields.js";
import "./ExtractionPage.css";

export default function ExtractionPage({ auth, onBack }) {
  const [docs, setDocs] = useState([]);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({});
  const [message, setMessage] = useState("");
  const [saved, setSaved] = useState(true);
  const [outputDir, setOutputDir] = useState("");
  useEffect(()=>{api.setDirty(running||!saved);},[running,saved]);
  const add = async (pick) => {
    try {
      const files = await pick();
      setDocs((old) => {
        const ids = new Set(old.map((d) => d.fileId));
        return [...old, ...files.filter((f) => !ids.has(f.id)).map((f) => ({ id: f.id, fileId: f.id, name: f.name, state: "queued" }))];
      });
    } catch (e) { setMessage(e.message); }
  };
  const run = async () => {
    const pending = docs.filter((d) => d.state === "queued" || d.state === "failed");
    if (!pending.length) return;
    setRunning(true); setMessage(""); setSaved(false);
    try {
      const settings = { ...(await api.getSettings()), fieldMode: "full" };
      const runner = new BatchRunner({ settings, onDoc: (doc) => setDocs((old) => old.map((d) => d.id === doc.id ? doc : d)), onProgress: setProgress });
      await runner.run(pending);
      setMessage("Extraction finished. Review the values before exporting.");
    } catch (e) { setMessage(e.message); }
    finally { setRunning(false); }
  };
  const exportExcel = async () => {
    try {
      const result = await api.exportExtraction(docs.filter((d) => ["done", "failed"].includes(d.state)), outputDir);
      if (!result.canceled) { setSaved(true); setMessage(`Report saved: ${result.path}`); }
    } catch (e) { setMessage(e.message); }
  };
  const chooseOutputDir = async () => {
    try {
      const dir = await api.pickOutputDir();
      if (dir) setOutputDir(dir);
    } catch (e) { setMessage(e.message); }
  };
  const back = () => { if (saved || window.confirm("Return to application selector? Unexported results will be lost.")) onBack(); };
  const processed = docs.filter((d) => d.state === "done").length;
  const failed = docs.filter((d) => d.state === "failed").length;
  const hasResults = docs.some((d) => ["done", "failed"].includes(d.state));
  return <main className="extract-shell">
    <header className="extract-topbar">
      <div className="extract-brand"><span className="extract-brand-icon"><ShieldCheck size={19} /></span><strong>6Field Lot<span>Lens</span></strong><span className="extract-divider" /><span className="extract-top-label">DATA EXTRACTION</span></div>
      <div className="extract-top-actions"><button className="extract-text-button" disabled={running} onClick={back}><ArrowLeft size={16} /> Applications</button><AccountMenu auth={{...auth,signOut:()=>{if(saved||window.confirm("Sign out? Unexported results will be lost."))auth.signOut();}}} busy={running}/></div>
    </header>
    <div className="extract-content">
      <div className="extract-heading"><div><div className="extract-eyebrow"><span /> PDF TO EXCEL</div><h1>Enrollment Data Extraction</h1><p>Turn enrollment letters into an organized six-field Excel report.</p></div><div className="extract-local"><ShieldCheck size={15} /> Processed locally</div></div>
      <div className="extract-layout">
        <section className="extract-panel extract-input" aria-labelledby="extract-input-title">
          <div className="extract-section-heading"><div className="extract-icon"><Files size={20} /></div><div><div className="extract-overline">STEP 01</div><h2 id="extract-input-title">Add enrollment letters</h2><p>Select individual PDF files or a folder to get started.</p></div></div>
          <div className="extract-upload"><div className="extract-upload-icon"><FileText size={26} /></div><h3>Choose your PDF documents</h3><p>Searchable and scanned enrollment letters are supported.</p><div className="extract-actions"><button className="extract-button extract-primary" disabled={running} onClick={() => add(api.pickPdfs)}><Files size={16} /> Add PDF files</button><button className="extract-button" disabled={running} onClick={() => add(api.pickPdfFolder)}><FolderOpen size={16} /> Add folder</button></div><small>No Excel input required</small></div>
          <div className="extract-list-heading"><div><strong>Selected files</strong><span className="extract-count">{docs.length}</span></div><button className="extract-clear" disabled={running || !docs.length} onClick={() => { if (saved || window.confirm("Clear unexported results?")) { setDocs([]); setSaved(true); } }}><Trash2 size={14} /> Clear all</button></div>
          {docs.length ? <div className="extract-file-list">{docs.map((d) => <div className="extract-file" key={d.id}><div className="extract-file-icon"><FileText size={17} /></div><div className="extract-file-meta"><strong title={d.name}>{d.name}</strong><small className={d.state === "failed" ? "extract-error-text" : ""}>{d.error?.message || ({ queued: "Ready to process", processing: "Processing", done: "Extracted", failed: "Processing failed" }[d.state] || d.state)}</small></div><span className={`extract-file-status ${d.state}`}>{d.state}</span><button className="extract-remove" aria-label={`Remove ${d.name}`} disabled={running} onClick={() => setDocs((old) => old.filter((x) => x.id !== d.id))}><X size={16} /></button></div>)}</div> : <div className="extract-empty-files">Your selected PDFs will appear here.</div>}
        </section>
        <aside className="extract-side">
          <section className="extract-panel extract-summary"><div className="extract-section-heading"><div className="extract-icon"><Sparkles size={20} /></div><div><div className="extract-overline">YOUR WORKFLOW</div><h2>Batch overview</h2><p>A quick look at your current batch.</p></div></div><div className="extract-metrics"><div><span>Selected</span><strong>{docs.length}</strong></div><div><span>Extracted</span><strong>{processed}</strong></div><div><span>Failed</span><strong>{failed}</strong></div></div><div className="extract-fields"><span>6 FIELDS INCLUDED</span><p>Enrolment number, student name, Aadhaar number, program name, commencement and expected completion.</p></div></section>
          <section className="extract-panel extract-run" aria-live="polite"><div className="extract-run-heading"><div className="extract-icon"><ScanLine size={20} /></div><div><div className="extract-overline">STEP 02</div><h2>{running ? "Extracting data" : "Ready to extract"}</h2><p>{running ? `${progress.name || ""} ${progress.message || ""}` : "Read the letters and prepare your report."}</p></div></div>{running && <div className="extract-progress"><div><span>Processing</span><span>{progress.index || 0} / {progress.total || docs.length}</span></div><div className="extract-progress-track"><i style={{ width: `${progress.total ? Math.min(100, progress.index / progress.total * 100) : 0}%` }} /></div></div>}<button className="extract-button extract-primary extract-wide" disabled={running || !docs.some((d) => ["queued", "failed"].includes(d.state))} onClick={run}>{running ? <Loader2 size={17} className="extract-spinning" /> : <ScanLine size={17} />} {running ? "Processing..." : "Start extraction"}</button><div className="extract-output"><div className="extract-overline">EXCEL OUTPUT LOCATION</div><p className="extract-output-path" title={outputDir || undefined}>{outputDir || "Choose a folder, or select a location when exporting."}</p><button className="extract-button extract-wide" disabled={running} onClick={chooseOutputDir}><FolderOpen size={17} /> {outputDir ? "Change folder" : "Choose output folder"}</button><small>The save dialog lets you confirm the filename and location.</small></div><button className="extract-button extract-wide" disabled={running || !hasResults} onClick={exportExcel}><Download size={17} /> Export Excel</button><div className="extract-note"><CheckCircle2 size={15} /> Review extracted values before exporting.</div></section>
        </aside>
      </div>
      {message && <div className="extract-message" role="status">{message}</div>}
      {auth.error && <div className="extract-message extract-message-error" role="alert">{auth.error}</div>}
      {docs.some((d) => d.extraction) && <section className="extract-panel extract-results"><div className="extract-results-head"><div><div className="extract-overline">STEP 03</div><h2>Extracted data</h2><p>Check the extracted values against the original letters.</p></div><span className="extract-count">{processed} extracted</span></div><div className="extract-table-wrap"><table><thead><tr><th>Source file</th>{FIELDS.map((f) => <th key={f.key}>{f.label}</th>)}</tr></thead><tbody>{docs.filter((d) => d.extraction).map((d) => <tr key={d.id}><td>{d.name}</td>{FIELDS.map((f) => <td key={f.key}>{d.extraction.fields[f.key]?.value || "—"}</td>)}</tr>)}</tbody></table></div></section>}
      <footer className="extract-footer"><span>6Field LotLens · Enrollment Data Extraction</span><span>Developed by Pranav Phalke<br/><small>Software Engineer - AI &amp; Automation</small></span></footer>
    </div>
  </main>;
}
