import React, { useMemo, useState, useEffect } from "react";
import { Search, FileSpreadsheet, FileText, AlertOctagon, Save, Trash2, ChevronUp, ChevronDown, ChevronLeft, ChevronRight, Table2, FolderOpen, ScanSearch, Eye } from "lucide-react";
import { Btn, VerdictPill, Empty, Modal, Switch } from "../components/ui.jsx";
import { maskAadhaar } from "../features/verification/aadhaar.js";
import { api } from "../services/api.js";

const FILTERS = ["All", "Needs review", "MATCH", "MISMATCH", "NOT AVAILABLE"];
const PAGE_SIZES = [25, 50, 100, 1000];
export const reasonOf = (r) => r.sortedIssues.find((i) => i.severity !== "info")?.message ?? (r.verified ? "All checked fields match the Excel record." : r.nextAction);

export default function ResultsPage({ s }) {
  const { results } = s;
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("All");
  const [sort, setSort] = useState({ key: "filename", dir: 1 });
  const [pageNo, setPageNo] = useState(0);
  const [size, setSize] = useState(1000);
  const [saveOpen, setSaveOpen] = useState(false);
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    const list = results.filter((r) => (filter === "All" || (filter === "Needs review" ? !r.verified : r.verdict === filter)) && (!t || `${r.filename} ${r.enrolment} ${r.studentName} ${r.status} ${reasonOf(r)}`.toLowerCase().includes(t)));
    const val = (r) => ({ filename: r.filename.toLowerCase(), enrolment: r.enrolment, studentName: r.studentName.toLowerCase(), verdict: r.verdict, fields: r.counts.matched })[sort.key];
    return [...list].sort((a, b) => (val(a) > val(b) ? 1 : val(a) < val(b) ? -1 : 0) * sort.dir);
  }, [results, q, filter, sort]);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const cur = Math.min(pageNo, pages - 1);
  const view = rows.slice(cur * size, cur * size + size);
  const th = (key, label) => (
    <th className="sortable" aria-sort={sort.key === key ? (sort.dir > 0 ? "ascending" : "descending") : "none"}>
      <button type="button" className="sort-button" aria-label={`Sort by ${label.toLowerCase()}${sort.key === key ? (sort.dir > 0 ? ", ascending" : ", descending") : ""}`} onClick={() => setSort((x) => ({ key, dir: x.key === key ? -x.dir : 1 }))}>
        {label}{sort.key === key && (sort.dir > 0 ? <ChevronUp size={12} aria-hidden /> : <ChevronDown size={12} aria-hidden />)}
      </button>
    </th>
  );
  const counts = (f) => (f === "All" ? results.length : results.filter((r) => (f === "Needs review" ? !r.verified : r.verdict === f)).length);
  const problems = results.filter((r) => !r.verified);
  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Results & Reports</h1><p>Scroll through the letter list, or use Needs review and View issue to inspect flagged letters, confirm OCR readings and preview PDFs.</p></div>
        <div className="row">
          <Btn icon={FileSpreadsheet} disabled={s.running || !results.length} onClick={() => s.exportReport("xlsx")}>Excel report</Btn>
          <Btn icon={FileText} disabled={s.running || !results.length} onClick={() => s.exportReport("pdf")}>PDF report</Btn>
          <Btn icon={AlertOctagon} disabled={s.running || !problems.length} onClick={() => s.exportReport("exceptions")}>Exceptions ({problems.length})</Btn>
          <Btn variant="primary" icon={Save} disabled={s.running || !results.length} onClick={() => setSaveOpen(true)}>Save documents & reports</Btn>
        </div>
      </div>
      <div className="card">
        {results.length === 0 ? (
          <Empty icon={Table2} title="No results yet">Import the Excel file, add PDFs and run verification.<div className="empty-action"><Btn variant="primary" icon={ScanSearch} onClick={() => s.setPage("verify")}>Go to Verify Documents</Btn></div></Empty>
        ) : (
          <>
            <div className="toolbar">
              <label className="search"><Search size={15} aria-hidden /><input aria-label="Search results" placeholder="Search file, enrolment number, name or reason" value={q} onChange={(e) => { setQ(e.target.value); setPageNo(0); }} /></label>
              <div className="chips" role="group" aria-label="Filter by result">
                {FILTERS.map((f) => <button key={f} className={`chip ${filter === f ? "on" : ""}`} aria-pressed={filter === f} onClick={() => { setFilter(f); setPageNo(0); }}>{f} · {counts(f)}</button>)}
              </div>
              <span style={{ flex: 1 }} />
              <Btn size="sm" variant="danger" icon={Trash2} onClick={s.askClearResults} disabled={s.running}>Clear results</Btn>
            </div>
            <div className="table-wrap results-table-wrap" role="region" aria-label="Letter results" tabIndex={0}>
              <table aria-label="Verification results">
                <thead><tr>{th("filename", "PDF FILE")}{th("enrolment", "ENROLMENT NO.")}{th("studentName", "STUDENT NAME")}<th>AADHAAR</th>{th("fields", "FIELDS OK")}{th("verdict", "RESULT")}<th>REASON</th><th /></tr></thead>
                <tbody>
                  {view.map((r) => (
                    <tr key={r.id} tabIndex={0} onClick={() => s.setReviewId(r.id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); s.setReviewId(r.id); } }}>
                      <td className="file" title={r.filename}>{r.filename}</td>
                      <td className="mono">{r.enrolment || "—"}</td>
                      <td>{r.studentName || "—"}</td>
                      <td className="mono">{r.fields.aadhaarNumber?.pdf ? maskAadhaar(r.fields.aadhaarNumber.pdf) : "—"}</td>
                      <td>{r.counts.matched}/{r.totalFields}</td>
                      <td><VerdictPill verdict={r.verdict} />{r.manuallyReviewed && <div className="reviewed-note">manually reviewed</div>}</td>
                      <td><div className="reason" title={reasonOf(r)}>{r.status !== "VERIFIED — 0 ERRORS" && <b style={{ color: "var(--text)" }}>{r.status}. </b>}{reasonOf(r)}</div></td>
                      <td><Btn size="sm" icon={!r.verified ? Eye : undefined} onClick={(e) => { e.stopPropagation(); s.setReviewId(r.id); }}>{r.verified ? "Review" : "View issue"}</Btn></td>
                    </tr>
                  ))}
                  {!view.length && <tr><td colSpan={8}><Empty icon={Search} title="No matching results">Change the search or filter.</Empty></td></tr>}
                </tbody>
              </table>
            </div>
            <div className="pager">
              <span>Showing {rows.length ? cur * size + 1 : 0}–{Math.min(rows.length, cur * size + size)} of {rows.length}</span>
              <span className="row">
                <label>Letters per page <select value={size} onChange={(e) => { setSize(+e.target.value); setPageNo(0); }}>{PAGE_SIZES.map((n) => <option key={n}>{n}</option>)}</select></label>
                <button className="icon-btn" aria-label="Previous page" disabled={cur === 0} onClick={() => setPageNo(cur - 1)}><ChevronLeft size={18} /></button>
                <span>Page {cur + 1} / {pages}</span>
                <button className="icon-btn" aria-label="Next page" disabled={cur >= pages - 1} onClick={() => setPageNo(cur + 1)}><ChevronRight size={18} /></button>
              </span>
            </div>
          </>
        )}
      </div>
      {saveOpen && <SaveDialog s={s} onClose={() => setSaveOpen(false)} />}
    </div>
  );
}

function SaveDialog({ s, onClose }) {
  const { settings } = s;
  const [dir, setDir] = useState("");
  const [docsOn, setDocsOn] = useState(true);
  const [organise, setOrganise] = useState(settings.organiseOutput);
  const [indiv, setIndiv] = useState(false);
  const [pdf, setPdf] = useState(settings.exportPdf);
  const [xlsx, setXlsx] = useState(settings.exportExcel);
  const [busy, setBusy] = useState(false);
  const [conflicts, setConflicts] = useState(null);
  const [done, setDone] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => { api.getOutputDir().then((d) => d && setDir(d)).catch(() => {}); }, []);
  const pick = async () => { try { const d = await api.pickOutputDir(); if (d) setDir(d); } catch (e) { setErr(e.message); } };
  const opts = { outputDir: dir, organise, saveDocuments: docsOn, individualReports: indiv, batchFormats: { pdf, xlsx } };
  const go = async (mode) => {
    setBusy(true); setErr("");
    try { const out = await s.saveOutputs(opts, mode); if (out.needsConfirmation) setConflicts(out.conflicts); else { setConflicts(null); setDone(out); } }
    catch (e) { setErr(e.message); }
    setBusy(false);
  };
  if (done) return (
    <Modal title="Saved" onClose={onClose} footer={<><Btn icon={FolderOpen} onClick={() => api.openOutput()}>Open folder</Btn><Btn variant="primary" onClick={onClose}>Done</Btn></>}>
      <div className="alert ok">{done.copied} PDF cop{done.copied === 1 ? "y" : "ies"} and {done.reports} report file(s) saved{done.skipped ? `, ${done.skipped} skipped` : ""}.</div>
      {done.errors.length > 0 && <div className="alert bad"><div><b>{done.errors.length} item(s) failed:</b> {done.errors.slice(0, 4).map((e) => `${e.file}: ${e.message}`).join("; ")}</div></div>}
      <p className="output-path">{done.outputDir}</p>
    </Modal>
  );
  if (conflicts) return (
    <Modal title="Some files already exist" onClose={() => setConflicts(null)} footer={<><Btn onClick={() => setConflicts(null)}>Back</Btn><Btn onClick={() => go("skip")} busy={busy}>Skip existing</Btn><Btn onClick={() => go("keepBoth")} busy={busy}>Keep both (add _02)</Btn><Btn variant="danger" onClick={() => go("overwrite")} busy={busy}>Overwrite</Btn></>}>
      <p style={{ color: "var(--muted)" }}>{conflicts.length} file(s) already exist in the output folder. Nothing has been overwritten yet.</p>
      <div className="file-list">{conflicts.slice(0, 50).map((c, i) => <div className="item" key={i}><span title={c.fileName}>{c.folder}/{c.fileName}</span></div>)}</div>
    </Modal>
  );
  const need = docsOn || indiv || pdf || xlsx;
  return (
    <Modal title="Save documents & reports" onClose={onClose} wide footer={<><Btn onClick={onClose}>Cancel</Btn><Btn variant="primary" icon={Save} busy={busy} disabled={!dir || !need} onClick={() => go(settings.confirmOverwrite ? "ask" : "keepBoth")}>Save</Btn></>}>
      <div className="setting"><div><b>Output folder</b><small style={{ wordBreak: "break-all" }}>{dir || "Not chosen yet"}</small></div><Btn icon={FolderOpen} onClick={pick}>Choose…</Btn></div>
      <div className="setting"><div><b>Copy PDFs with verified names</b><small>ENROLMENT_NUMBER_STUDENT NAME.pdf — unresolved files are saved as REVIEW_REQUIRED_… Originals are never changed.</small></div><Switch label="Copy PDFs" checked={docsOn} onChange={setDocsOn} /></div>
      <div className="setting"><div><b>Organise into folders</b><small>Verified / Mismatches / Missing_Data / OCR_Review / Processing_Errors</small></div><Switch label="Organise" checked={organise} onChange={setOrganise} /></div>
      <div className="setting"><div><b>Summary PDF report</b><small>Aadhaar numbers are never included.</small></div><Switch label="PDF report" checked={pdf} onChange={setPdf} /></div>
      <div className="setting"><div><b>Detailed Excel report</b><small>Aadhaar {settings.maskAadhaarInExports ? "masked" : "FULL (restricted — set in Settings)"}.</small></div><Switch label="Excel report" checked={xlsx} onChange={setXlsx} /></div>
      <div className="setting"><div><b>Individual report per document</b><small>Saved in the Reports folder using the same base file name.</small></div><Switch label="Individual reports" checked={indiv} onChange={setIndiv} /></div>
      {err && <div className="alert bad">{err}</div>}
    </Modal>
  );
}
