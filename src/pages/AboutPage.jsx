import React from "react";
import { ShieldCheck, Lock, FileCheck2, ScanText } from "lucide-react";
export default function AboutPage({ s }) {
  const i = s.info;
  return (
    <div className="page">
      <div className="page-head"><div><h1>About</h1><p>Application information</p></div></div>
      <div className="grid2 align-start">
        <section className="card card-pad">
          <div className="step about-brand"><div className="step-ico"><ShieldCheck size={22} /></div><div><h2>{i.name}</h2><p className="sub">Version {i.version}</p></div></div>
          <div className="setting"><b>Developed by</b><span>Pranav Phalke<br/><small>Software Engineer - AI &amp; Automation</small></span></div>
          <div className="setting"><b>Runtime</b><span className="mono">Electron {i.electron ?? "—"} · Chromium {i.chrome ?? "—"} · {i.platform ?? "—"}</span></div>
          <div className="setting"><b>OCR engine</b><span>Tesseract.js (English, bundled — works offline)</span></div>
          <div className="setting"><b>PDF engine</b><span>PDF.js</span></div>
        </section>
        <section className="card card-pad">
          <h2>How verification works</h2>
          <div className="issue"><FileCheck2 size={18} color="var(--accent-200)" /><span>Letters are matched to the Excel record by <b>enrolment number</b>. Each field is compared after harmless normalisation (case, spacing). Blank values are never a match.</span></div>
          <div className="issue"><ScanText size={18} color="var(--accent-200)" /><span>Embedded PDF text is read first. OCR runs only if a field is missing; uncertain OCR readings are flagged for a person to confirm and are never auto-corrected.</span></div>
          <div className="issue"><Lock size={18} color="var(--accent-200)" /><span>Everything runs on this computer. Aadhaar numbers are masked on screen and in reports by default.</span></div>
          <div className="alert warn">This tool checks consistency between documents and your Excel master. It does not prove a letter is authentic or officially validated.</div>
        </section>
      </div>
    </div>
  );
}
