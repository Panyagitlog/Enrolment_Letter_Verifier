import React, { useState } from "react";
import { FileSpreadsheet, Files, FolderOpen, Upload, Play, Pause, Square, RotateCcw, Trash2, CheckCircle2, AlertTriangle, X, ShieldCheck, FileText } from "lucide-react";
import { Btn, StatCard } from "../components/ui.jsx";
import { requiredKeysFor } from "../services/batch.js";
import { FIELD_BY_KEY } from "../features/verification/fields.js";

export default function VerifyPage({ s }) {
  const { excel, docs, running, paused, progress, stats, settings } = s;
  const [over, setOver] = useState(false);
  const required = requiredKeysFor(settings.fieldMode);
  const missing = excel ? required.filter((k) => !(k in excel.columns)) : [];
  const queued = docs.filter((d) => d.state === "queued" || d.state === "cancelled");
  const failed = docs.filter((d) => d.state === "failed");
  const canStart = !running && excel && missing.length === 0 && excel.records.length > 0 && queued.length > 0;
  const blockers = [];
  if (!excel) blockers.push("Import the Excel / CSV master file.");
  else if (missing.length) blockers.push(`The Excel file is missing: ${missing.map((k) => FIELD_BY_KEY[k].label).join(", ")}. Rename the column headings and import again.`);
  else if (!excel.records.length) blockers.push("The Excel file has no student rows.");
  if (!docs.length) blockers.push("Add enrolment letter PDFs (files or a folder).");
  const pct = progress.total ? Math.round((progress.index / progress.total) * 100) : 0;
  const total = stats.total;
  return (
    <div className="page" onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); s.handleDrop(e.dataTransfer.files); }}>
      <div className="page-head">
        <div><h1>Verify Documents</h1><p>Compare enrolment letters with your Excel master. Only exact, complete matches are marked MATCH.</p></div>
        <Btn icon={Trash2} onClick={s.askClearAll} disabled={running || (!docs.length && !excel)}>Reset workspace</Btn>
      </div>
      <div className="grid2">
        <section className="card card-pad" aria-labelledby="h-excel">
          <div className="step"><div className="step-ico"><FileSpreadsheet size={20} /></div><div><small>STEP 1</small><h2 id="h-excel">Excel / CSV master file</h2><p className="sub">The reference list of students. Identifiers stay as text, so leading zeros are kept.</p></div></div>
          {excel ? (
            <>
              <div className="file-summary">
                {missing.length ? <AlertTriangle color="var(--bad)" /> : <CheckCircle2 color="var(--ok)" />}
                <div className="meta"><b title={excel.file.name}>{excel.file.name}</b><small>Sheet “{excel.sheetName}” · header row {excel.headerRow}</small></div>
                <Btn size="sm" onClick={s.chooseExcel} disabled={running}>Replace</Btn>
              </div>
              <div className="kv">
                <div><small>Student records</small><b>{excel.records.length}</b></div>
                <div><small>Duplicate enrolment nos.</small><b style={{ color: excel.duplicates.length ? "var(--bad)" : undefined }}>{excel.duplicates.length}</b></div>
                <div><small>Missing columns</small><b style={{ color: missing.length ? "var(--bad)" : undefined }}>{missing.length}</b></div>
                <div><small>Rows without ID</small><b>{excel.warnings.length}</b></div>
              </div>
              {missing.length > 0 && <div className="alert bad"><AlertTriangle size={16} /><div>Missing or misnamed column(s): <b>{missing.map((k) => FIELD_BY_KEY[k].label).join(", ")}</b>.{excel.unrecognisedHeaders.length ? <> Headings found but not recognised: {excel.unrecognisedHeaders.slice(0, 8).join(", ")}.</> : null}</div></div>}
              {excel.duplicates.length > 0 && <div className="alert warn"><AlertTriangle size={16} /><div>Duplicate enrolment numbers (documents with these numbers cannot be verified): {excel.duplicates.slice(0, 5).map((d) => `${d.key} (rows ${d.rows.join(", ")})`).join("; ")}{excel.duplicates.length > 5 ? "…" : ""}</div></div>}
            </>
          ) : (
            <div className={`dropzone ${over ? "over" : ""}`}><Upload size={22} color="var(--teal-600)" /><div className="hint">.xlsx, .xls or .csv — or drop the file anywhere on this page</div><Btn variant="dark" icon={FileSpreadsheet} onClick={s.chooseExcel}>Choose Excel / CSV</Btn></div>
          )}
        </section>
        <section className="card card-pad" aria-labelledby="h-pdf">
          <div className="step"><div className="step-ico"><Files size={20} /></div><div><small>STEP 2</small><h2 id="h-pdf">Enrolment letter PDFs</h2><p className="sub">Searchable and scanned PDFs are both supported. Originals are never changed.</p></div></div>
          <div className={`dropzone ${over ? "over" : ""} ${docs.length ? "has-files" : ""}`}>
            {!docs.length && <><Upload size={22} color="var(--teal-600)" /><div className="hint">Drop PDFs or a folder here</div></>}
            <div className="row row-center">
              <Btn variant="dark" icon={Files} onClick={s.choosePdfs} disabled={running}>Add PDF files</Btn>
              <Btn icon={FolderOpen} onClick={s.choosePdfFolder} disabled={running}>Add folder</Btn>
            </div>
          </div>
          {docs.length > 0 && (
            <>
              <div className="row row-between docs-tools"><b>{docs.length} PDF{docs.length === 1 ? "" : "s"} selected</b><Btn size="sm" variant="danger" icon={Trash2} onClick={s.askClearPdfs} disabled={running}>Clear all</Btn></div>
              <div className="file-list" role="list">
                {docs.slice(0, 200).map((d) => (
                  <div className="item" role="listitem" key={d.id}>
                    <FileText size={15} color="var(--faint)" /><span title={d.name}>{d.name}</span><small className="file-size">{(d.size / 1024).toFixed(0)} KB</small>
                    {d.state === "done" && <CheckCircle2 size={14} color="var(--ok)" aria-label="Processed" />}{d.state === "failed" && <AlertTriangle size={14} color="var(--bad)" aria-label="Failed" />}
                    <button className="icon-btn" aria-label={`Remove ${d.name}`} disabled={running} onClick={() => s.removeDoc(d.id)}><X size={14} /></button>
                  </div>
                ))}
                {docs.length > 200 && <div className="item"><span>…and {docs.length - 200} more</span></div>}
              </div>
            </>
          )}
        </section>
      </div>
      {!running && blockers.length > 0 && <div className="alert info"><ShieldCheck size={16} /><div><b>Before you start:</b> {blockers.join(" ")}</div></div>}
      <section className="card run-card" aria-live="polite">
        <div className="step-ico"><ShieldCheck size={20} /></div>
        <div className="grow">
          <b>{running ? (paused ? "Paused" : `Processing ${Math.min(progress.index + 1, progress.total)} of ${progress.total}`) : "Run verification"}</b>
          <div className="run-description">{running ? `${progress.name} — ${progress.message}` : `Match by enrolment number, then compare ${required.length - 1} more field${required.length - 1 === 1 ? "" : "s"}. Text is read first; OCR runs only when needed.`}</div>
          {running && <div className="progress" role="progressbar" aria-label="Verification progress" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }} /></div>}
        </div>
        {running ? (<><Btn icon={paused ? Play : Pause} onClick={s.togglePause}>{paused ? "Resume" : "Pause"}</Btn><Btn variant="danger" icon={Square} onClick={s.cancelRun}>Cancel</Btn></>) : (
          <>{failed.length > 0 && <Btn icon={RotateCcw} onClick={s.retryFailed} disabled={!excel || missing.length > 0}>Retry failed ({failed.length})</Btn>}
            <Btn variant="primary" size="lg" icon={Play} onClick={s.start} disabled={!canStart}>Start verification{queued.length ? ` (${queued.length})` : ""}</Btn></>
        )}
      </section>
      <div className="stats">
        <StatCard label="PDFs processed" value={stats.total} hint="documents checked" />
        <StatCard tone="ok" label="MATCH" value={stats.match} hint="all fields identical" />
        <StatCard tone="bad" label="MISMATCH" value={stats.mismatch} hint="value differs / invalid" />
        <StatCard tone="warn" label="NOT AVAILABLE" value={stats.na} hint="missing, unreadable, review" />
        <StatCard label="Failures" value={stats.failures} hint="file could not be read" />
      </div>
      {total > 0 && (
        <div className="card card-pad outcome-card">
          <b>Outcome overview</b>
          <div className="bar" role="img" aria-label={`${stats.match} match, ${stats.mismatch} mismatch, ${stats.na} not available`}>
            <i className="match" style={{ width: `${(stats.match / total) * 100}%` }} /><i className="mismatch" style={{ width: `${(stats.mismatch / total) * 100}%` }} /><i className="unavailable" style={{ width: `${(stats.na / total) * 100}%` }} />
          </div>
          <div className="row outcome-actions"><Btn variant="primary" onClick={() => s.setPage("results")}>View results & export reports</Btn></div>
        </div>
      )}
    </div>
  );
}
