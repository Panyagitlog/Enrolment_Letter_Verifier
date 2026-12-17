import React, { useState } from "react";
import { ArrowRight, FileSearch, FileSpreadsheet, Loader2, LockKeyhole, LogOut, RefreshCw, ScanLine, ShieldCheck } from "lucide-react";
import AuthGate from "./auth/AuthGate.jsx";
import Sidebar from "./components/Sidebar.jsx";
import ReviewDrawer from "./components/ReviewDrawer.jsx";
import { Toasts, Confirm, Modal, Btn } from "./components/ui.jsx";
import VerifyPage from "./pages/VerifyPage.jsx";
import ResultsPage from "./pages/ResultsPage.jsx";
import SettingsPage from "./pages/SettingsPage.jsx";
import AboutPage from "./pages/AboutPage.jsx";
import ExtractionPage from "./pages/ExtractionPage.jsx";
import { useAppState } from "./hooks/useAppState.js";
import "./styles/application-selector.css";

const TITLES = { verify: "Verify Documents", results: "Results & Reports", settings: "Settings", about: "About" };

function Guide({ onClose }) {
  const steps = [["Import Excel", "Choose the master list (Enrolment Number, Student Name, Aadhaar Number)."], ["Select PDFs", "Add files or a whole folder of enrolment letters — scanned or searchable."], ["Run verification", "Click Start. Progress is shown, and you can pause or cancel."], ["Review exceptions", "Open any MISMATCH or NOT AVAILABLE row to see why, and confirm OCR readings."], ["Export", "Save Excel/PDF reports and copies named ENROLMENT_NUMBER_STUDENT NAME.pdf."]];
  return (
    <Modal title="Welcome to Enrolment Letter Verifier" onClose={onClose} wide footer={<Btn variant="primary" onClick={onClose}>Get started</Btn>}>
      <p style={{ color: "var(--muted)" }}>Five steps from letters to a verified report. Everything stays on this computer.</p>
      <div className="guide-steps">{steps.map(([t, d], i) => <div key={t}><span className="n">{i + 1}</span><div><b>{t}</b><div style={{ color: "var(--muted)" }}>{d}</div></div></div>)}</div>
    </Modal>
  );
}

function Workspace({ auth, onBack }) {
  const s = useAppState();
  if (!s.ready) return <div className="loading-state" role="status"><Loader2 size={30} aria-hidden /><span>Loading workspace…</span></div>;
  const selected = s.reviewId ? s.results.find((r) => r.id === s.reviewId) : null;
  const status = s.running ? (s.paused ? "paused" : "busy") : "";
  return (
    <div className="app">
      <Sidebar page={s.page} setPage={s.setPage} collapsed={s.settings.sidebarCollapsed} setCollapsed={(v) => s.updateSettings({ sidebarCollapsed: v })} resultCount={s.results.length} version={s.info.version} />
      <div className="main">
        <header className="topbar">
          <span className="crumb">Workspace <b>/ {TITLES[s.page]}</b></span><span className="spacer" />
          <button type="button" className="btn ghost sm" disabled={s.running} onClick={() => { if (!s.results.length || s.saved || window.confirm("Return to application selector? Unsaved results will be lost.")) onBack(); }}>Applications</button>
          <span className={`status-chip ${status}`} aria-live="polite">{s.running ? <><Loader2 size={14} className="spin" />{s.paused ? "Paused" : `Processing ${Math.min(s.progress.index + 1, s.progress.total)}/${s.progress.total}`}</> : <>● Ready · local processing</>}</span>
          <span className="auth-user" title={auth.user.email}>{auth.user.email}</span>
          <button type="button" className="btn ghost sm sign-out" onClick={auth.signOut} disabled={auth.signingOut} aria-busy={auth.signingOut}>
            {auth.signingOut ? <Loader2 size={14} className="spin" aria-hidden /> : <LogOut size={14} aria-hidden />} Sign out
          </button>
        </header>
        {auth.error && <div className="auth-inline-error" role="alert">{auth.error}</div>}
        {s.page === "verify" && <VerifyPage s={s} />}
        {s.page === "results" && <ResultsPage s={s} />}
        {s.page === "settings" && <SettingsPage s={s} />}
        {s.page === "about" && <AboutPage s={s} />}
        <footer className="footer"><span>Developed by Pranav Phalke</span><span>Checks consistency with the Excel master — not an authenticity check</span></footer>
      </div>
      {selected && <ReviewDrawer s={s} result={selected} />}
      {s.confirm && <Confirm {...s.confirm} onCancel={() => s.setConfirm(null)} />}
      {!s.settings.firstRunDone && <Guide onClose={() => s.updateSettings({ firstRunDone: true })} />}
      <Toasts items={s.toasts} dismiss={s.dismissToast} />
    </div>
  );
}

function ApplicationSelector({ auth }) {
  const [application, setApplication] = useState(null);
  const [showUpdateStatus, setShowUpdateStatus] = useState(false);
  if (application === "checker") return <Workspace auth={auth} onBack={() => setApplication(null)} />;
  if (application === "extraction") return <ExtractionPage auth={auth} onBack={() => setApplication(null)} />;
  return <main className="app-selector">
    <div className="app-selector__shell">
      <header className="app-selector__header">
        <div className="app-selector__brand"><span className="app-selector__brand-icon"><ShieldCheck size={21} aria-hidden /></span><span>6Field <strong>Lot Lens</strong><small>ENROLLMENT WORKSPACE</small></span></div>
        <div className="app-selector__account"><span className="app-selector__email" title={auth.user.email}>{auth.user.email}</span><button type="button" className="app-selector__signout" onClick={auth.signOut} disabled={auth.signingOut}>{auth.signingOut ? <Loader2 size={16} className="spin" aria-hidden /> : <LogOut size={16} aria-hidden />} Sign out</button></div>
      </header>

      <div className="app-selector__content">
        <div className="app-selector__intro">
          <div className="app-selector__eyebrow"><span /> YOUR WORKSPACE</div>
          <h1>What would you like<br className="app-selector__desktop-break" /> to work on?</h1>
          <p>Choose an application to get started with your enrollment letters.</p>
        </div>
        {auth.error && <div className="app-selector__error" role="alert">{auth.error}</div>}
        <div className="app-selector__cards">
          <section className="app-selector__card">
            <div className="app-selector__card-top"><span className="app-selector__card-icon"><FileSearch size={25} aria-hidden /></span><span className="app-selector__tag">VERIFY</span></div>
            <h2>Enrollment Lot Checker</h2>
            <p>Compare enrollment letters against your Excel master and identify mismatches for review.</p>
            <div className="app-selector__detail"><FileSpreadsheet size={15} aria-hidden /> Excel master + PDF letters</div>
            <button type="button" className="app-selector__open" onClick={() => setApplication("checker")}>Open Lot Checker <ArrowRight size={17} aria-hidden /></button>
          </section>
          <section className="app-selector__card">
            <div className="app-selector__card-top"><span className="app-selector__card-icon"><ScanLine size={25} aria-hidden /></span><span className="app-selector__tag">EXTRACT</span></div>
            <h2>Enrollment Data Extraction</h2>
            <p>Extract six fields from enrollment letter PDFs and export the results to Excel.</p>
            <div className="app-selector__detail"><FileSpreadsheet size={15} aria-hidden /> PDF letters to Excel</div>
            <button type="button" className="app-selector__open" onClick={() => setApplication("extraction")}>Open Data Extraction <ArrowRight size={17} aria-hidden /></button>
          </section>
        </div>
        <div className="app-selector__privacy"><LockKeyhole size={15} aria-hidden /><span>Document processing stays on this computer.</span></div>
        <div className="app-selector__update">
          <button type="button" className="app-selector__update-button" onClick={() => setShowUpdateStatus(true)} aria-describedby={showUpdateStatus ? "app-selector-update-status" : undefined}><RefreshCw size={16} aria-hidden /> Check for desktop updates</button>
          {showUpdateStatus && <p id="app-selector-update-status" className="app-selector__update-status" role="status">Update checks are not configured yet. No update check was performed. Please contact your administrator.</p>}
        </div>
      </div>
      <footer className="app-selector__footer"><span>6Field Lot Lens</span><span>Developed by Pranav Phalke</span></footer>
    </div>
  </main>;
}

export default function App() {
  return <AuthGate>{(auth) => <ApplicationSelector auth={auth} />}</AuthGate>;
}
