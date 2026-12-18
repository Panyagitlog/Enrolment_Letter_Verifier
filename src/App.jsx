
import React, { useEffect, useRef, useState } from "react";

import {
  ArrowRight,
  FileSearch,
  FileSpreadsheet,
  Loader2,
  LockKeyhole,
  Mail,
  ScanLine,
  ShieldCheck,
} from "lucide-react";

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
import { useSoftwareUpdates } from "./hooks/useSoftwareUpdates.js";

import AccountMenu from "./components/AccountMenu.jsx";
import SoftwareUpdates from "./components/SoftwareUpdates.jsx";
import ReleaseAdmin from "./admin/ReleaseAdmin.jsx";

import { api } from "./services/api.js";
import { supabase } from "./services/supabase.js";

import "./styles/application-selector.css";
import "./styles/bulk-mail-embed.css";


/* =========================================
   PAGE TITLES
========================================= */

const TITLES = {
  verify: "Verify Documents",
  results: "Results & Reports",
  settings: "Settings",
  about: "About",
};


/* =========================================
   ACCOUNT DISPLAY NAMES
========================================= */

const ACCOUNT_DISPLAY_NAMES = {
  "wilpteam@dmcfs.co.in": "WILP Team",
};

function getDisplayName(auth) {
  const email = String(auth?.user?.email || "")
    .trim()
    .toLowerCase();

  const metadata = auth?.user?.user_metadata || {};

  const candidates = [
    ACCOUNT_DISPLAY_NAMES[email],
    metadata.display_name,
    auth?.profile?.name,
    metadata.full_name,
    metadata.name,
    auth?.profile?.full_name,
  ];

  const displayName = candidates.find(
    (value) =>
      typeof value === "string" &&
      value.trim() &&
      value.trim().toLowerCase() !== email
  );

  return displayName?.trim() || email || "Employee";
}


/* =========================================
   USER GUIDE
========================================= */

function Guide({ onClose }) {
  const steps = [
    [
      "Import Excel",
      "Choose the master list (Enrolment Number, Student Name, Aadhaar Number).",
    ],
    [
      "Select PDFs",
      "Add files or a whole folder of enrolment letters — scanned or searchable.",
    ],
    [
      "Run verification",
      "Click Start. Progress is shown, and you can pause or cancel.",
    ],
    [
      "Review exceptions",
      "Open any MISMATCH or NOT AVAILABLE row to see why, and confirm OCR readings.",
    ],
    [
      "Export",
      "Save Excel/PDF reports and copies named ENROLMENT_NUMBER_STUDENT NAME.pdf.",
    ],
  ];

  return (
    <Modal
      title="Welcome to Enrolment Letter Verifier"
      onClose={onClose}
      wide
      footer={
        <Btn variant="primary" onClick={onClose}>
          Get started
        </Btn>
      }
    >
      <p style={{ color: "var(--muted)" }}>
        Five steps from letters to a verified report.
        Everything stays on this computer.
      </p>

      <div className="guide-steps">
        {steps.map(([title, description], index) => (
          <div key={title}>
            <span className="n">{index + 1}</span>

            <div>
              <b>{title}</b>
              <div style={{ color: "var(--muted)" }}>
                {description}
              </div>
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}


/* =========================================
   ENROLLMENT CHECKER WORKSPACE
========================================= */

function Workspace({ auth, onBack }) {
  const s = useAppState();

  if (!s.ready) {
    return (
      <div className="loading-state" role="status">
        <Loader2 size={30} aria-hidden />
        <span>Loading workspace…</span>
      </div>
    );
  }

  const selected = s.reviewId
    ? s.results.find((result) => result.id === s.reviewId)
    : null;

  const status = s.running
    ? s.paused
      ? "paused"
      : "busy"
    : "";

  const handleBack = () => {
    if (
      !s.running &&
      (
        !s.results.length ||
        s.saved ||
        window.confirm(
          "Return to application selector? Unsaved results will be lost."
        )
      )
    ) {
      onBack();
    }
  };

  const handleSignOut = () => {
    if (
      !s.running &&
      (
        !s.results.length ||
        s.saved ||
        window.confirm("Sign out and discard unsaved results?")
      )
    ) {
      auth.signOut();
    }
  };

  return (
    <div className="app">

      <Sidebar
        page={s.page}
        setPage={s.setPage}
        collapsed={s.settings.sidebarCollapsed}
        setCollapsed={(value) =>
          s.updateSettings({ sidebarCollapsed: value })
        }
        resultCount={s.results.length}
        version={s.info.version}
      />

      <div className="main">

        <header className="topbar">

          <span className="crumb">
            Workspace <b>/ {TITLES[s.page]}</b>
          </span>

          <span className="spacer" />

          <button
            type="button"
            className="btn ghost sm"
            disabled={s.running}
            onClick={handleBack}
          >
            Applications
          </button>

          <span
            className={`status-chip ${status}`}
            aria-live="polite"
          >
            {s.running ? (
              <>
                <Loader2 size={14} className="spin" />

                {s.paused
                  ? "Paused"
                  : `Processing ${Math.min(
                      s.progress.index + 1,
                      s.progress.total
                    )}/${s.progress.total}`}
              </>
            ) : (
              <>● Ready · local processing</>
            )}
          </span>

          <AccountMenu
            auth={{
              ...auth,
              signOut: handleSignOut,
            }}
            version={s.info.version}
            busy={s.running}
          />

        </header>

        {auth.error && (
          <div className="auth-inline-error" role="alert">
            {auth.error}
          </div>
        )}

        {s.page === "verify" && <VerifyPage s={s} />}
        {s.page === "results" && <ResultsPage s={s} />}
        {s.page === "settings" && <SettingsPage s={s} />}
        {s.page === "about" && <AboutPage s={s} />}

        <footer className="footer">
          <span>Developed by Pranav Phalke<br/><small>Software Engineer - AI &amp; Automation</small></span>
          <span>
            Checks consistency with the Excel master —
            not an authenticity check
          </span>
        </footer>

      </div>

      {selected && (
        <ReviewDrawer s={s} result={selected} />
      )}

      {s.confirm && (
        <Confirm
          {...s.confirm}
          onCancel={() => s.setConfirm(null)}
        />
      )}

      {!s.settings.firstRunDone && (
        <Guide
          onClose={() =>
            s.updateSettings({ firstRunDone: true })
          }
        />
      )}

      <Toasts
        items={s.toasts}
        dismiss={s.dismissToast}
      />

    </div>
  );
}


/* =========================================
   APPLICATION SELECTOR
========================================= */

function ApplicationSelector({ auth }) {

  const [application, setApplication] = useState(null);
  const [showAdmin, setShowAdmin] = useState(false);
  const [light, setLight] = useState(false);

  const update = useSoftwareUpdates({ auto: auth.role === "HO" && !application && !showAdmin });

  // Full display name without removing the surname.
  const name = getDisplayName(auth);

  const isSuperAdmin = auth.role === "SUPER_ADMIN";

  // Display-only profile for UI components.
  // Original authentication permissions remain unchanged.
  const displayAuth = {
    ...auth,
    profile: {
      ...(auth.profile || {}),
      name: name,
    },
  };


  /* Open application */

  const openApp = async (applicationName) => {
    try {
      if (applicationName === "bulk-mail") {
        await api.workspace(true);
        setApplication(applicationName);
        return;
      }
      await api.workspace(true);
      setApplication(applicationName);
    } catch (error) {
      window.alert(
        error?.message || "Unable to open the application."
      );
    }
  };


  /* Return to applications */

  const back = async () => {
    try {
      await api.setDirty(false);
      await api.workspace(false);
      setApplication(null);
    } catch (error) {
      window.alert(
        error?.message || "Unable to close the workspace."
      );
    }
  };


  useEffect(() => {
    api.workspace(false).catch(() => {});

    return () => {
      api.workspace(false).catch(() => {});
    };
  }, []);


  useEffect(() => {
    if (!isSuperAdmin) {
      setShowAdmin(false);
    }
  }, [isSuperAdmin]);


  /* Update notification */

  const banner =
    update.updates.status === "available" ? (
      <div className="lotlens-update-notice">
        Update {update.updates.version} available. Save your work and return to Applications; the update installs when idle.
      </div>
    ) : null;


  /* Enrollment Checker */

  if (application === "checker") {
    return (
      <>
        {banner}

        <Workspace
          auth={displayAuth}
          onBack={back}
        />
      </>
    );
  }


  /* Data Extraction */

  if (application === "extraction") {
    return (
      <>
        {banner}

        <ExtractionPage
          auth={displayAuth}
          onBack={back}
        />
      </>
    );
  }

  if (application === "bulk-mail") {
    return (
      <>
        {banner}
        <BulkMailEmbed onBack={back} />
      </>
    );
  }


  /* Application Dashboard */

  return (
    <main
      className={`app-selector ${
        light ? "lotlens-light" : ""
      }`}
    >

      <div className="app-selector__shell">

        <header className="app-selector__header">

          <div className="app-selector__brand">

            <span className="app-selector__brand-icon">
              <img src="./brand/icon-mint.png" alt="" className="lotlens-brand-icon" />
            </span>

            <span>
              6 Field <strong>Lot Lens</strong>
              <small>ENROLLMENT WORKSPACE</small>
            </span>

          </div>

          <AccountMenu
            auth={displayAuth}
            version={update.version}
            light={light}
            onTheme={() => setLight((value) => !value)}
            onUpdates={() =>
              document
                .getElementById("lotlens-updates")
                ?.scrollIntoView({ behavior: "smooth" })
            }
            busy={update.busy || showAdmin}
          />

        </header>


        <div className="app-selector__content">

          <div className="app-selector__intro">

            <div className="app-selector__eyebrow">
              <span /> YOUR WORKSPACE
            </div>

            <h1>Welcome, {name} 👋</h1>

            <p>
              {isSuperAdmin
                ? "Super Administrator"
                : "Head Office"}
              {" · Active account · Version "}
              {update.version || "—"}
            </p>

          </div>


          {auth.error && (
            <div
              className="app-selector__error"
              role="alert"
            >
              {auth.error}
            </div>
          )}


          {showAdmin && isSuperAdmin ? (

            <ReleaseAdmin
              onBack={() => setShowAdmin(false)}
            />

          ) : (

            <>

              <div className="app-selector__cards">


                {/* Enrollment Lot Checker */}

                <section className="app-selector__card">

                  <div className="app-selector__card-top">

                    <span className="app-selector__card-icon">
                      <FileSearch size={25} aria-hidden />
                    </span>

                    <span className="app-selector__tag">
                      VERIFY
                    </span>

                  </div>

                  <h2>Enrollment Lot Checker</h2>

                  <p>
                    Compare enrollment letters against your
                    Excel master and identify mismatches for review.
                  </p>

                  <div className="app-selector__detail">
                    <FileSpreadsheet size={15} aria-hidden />
                    Excel master + PDF letters
                  </div>

                  <button
                    type="button"
                    className="app-selector__open"
                    disabled={update.busy}
                    onClick={() => openApp("checker")}
                  >
                    Open Lot Checker
                    <ArrowRight size={17} aria-hidden />
                  </button>

                </section>


                {/* Enrollment Data Extraction */}

                <section className="app-selector__card">

                  <div className="app-selector__card-top">

                    <span className="app-selector__card-icon">
                      <ScanLine size={25} aria-hidden />
                    </span>

                    <span className="app-selector__tag">
                      EXTRACT
                    </span>

                  </div>

                  <h2>Enrollment Data Extraction</h2>

                  <p>
                    Extract six fields from enrollment letter
                    PDFs and export the results to Excel.
                  </p>

                  <div className="app-selector__detail">
                    <FileSpreadsheet size={15} aria-hidden />
                    PDF letters to Excel
                  </div>

                  <button
                    type="button"
                    className="app-selector__open"
                    disabled={update.busy}
                    onClick={() => openApp("extraction")}
                  >
                    Open Data Extraction
                    <ArrowRight size={17} aria-hidden />
                  </button>

                </section>

                {/* Bulk Mail Distribution */}

                <section className="app-selector__card">

                  <div className="app-selector__card-top">

                    <span className="app-selector__card-icon">
                      <Mail size={25} aria-hidden />
                    </span>

                    <span className="app-selector__tag">
                      DISTRIBUTE
                    </span>

                  </div>

                  <h2>Bulk Mail Distribution</h2>

                  <p>
                    Send verified enrollment letters, university certificates
                    and stipend payslips through the RTHC mail workspaces.
                  </p>

                  <div className="app-selector__detail">
                    <FileSpreadsheet size={15} aria-hidden />
                    Excel/CSV + PDF attachments
                  </div>

                  <button
                    type="button"
                    className="app-selector__open"
                    disabled={update.busy}
                    onClick={() => openApp("bulk-mail")}
                  >
                    Open Bulk Mail Distribution
                    <ArrowRight size={17} aria-hidden />
                  </button>

                </section>

              </div>


              {/* Privacy */}

              <div className="app-selector__privacy">
                <LockKeyhole size={15} aria-hidden />

                <span>
                  Document processing stays on this computer.
                </span>
              </div>


              {/* Super Administrator */}

              {isSuperAdmin && (

                <section className="lotlens-admin-launch">

                  <div>

                    <strong>Administration</strong>

                    <p>
                      Publish new software releases,
                      manage access and view device activity.
                    </p>

                  </div>

                  <button
                    type="button"
                    className="app-selector__update-button"
                    disabled={update.busy}
                    onClick={() => setShowAdmin(true)}
                  >
                    Open Release Manager
                    <ArrowRight size={16} />
                  </button>

                </section>

              )}


              {/* Software Updates */}

              <div
                id="lotlens-updates"
                className="app-selector__update"
              >

                <SoftwareUpdates
                  updates={update.updates}
                  onCheck={update.check}
                  onUpdate={update.onUpdate}
                />

              </div>

            </>

          )}

        </div>


        <footer className="app-selector__footer">

          <span>6Field Lot Lens</span>

          <span>Developed by Pranav Phalke<br/><small>Software Engineer - AI &amp; Automation</small></span>

        </footer>

      </div>

    </main>
  );
}

function BulkMailEmbed({ onBack }) {
  const frameRef = useRef(null);
  const sessionRef = useRef(null);
  const [session, setSession] = useState(null);
  const source = new URL("/bulk-mail/index.html", window.location.href).href;
  const targetOrigin = window.location.origin;

  const postSession = () => {
    const current = sessionRef.current;
    if (!current || !frameRef.current?.contentWindow) return;
    frameRef.current.contentWindow.postMessage({
      source: "lotlens-shell",
      type: "bulk-mail-session",
      session: { access_token: current.access_token, refresh_token: current.refresh_token },
    }, targetOrigin);
  };

  useEffect(() => {
    let active = true;
    if (!supabase) return undefined;
    supabase.auth.getSession().then(({ data }) => {
      if (active) setSession(data.session);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    sessionRef.current = session;
    postSession();
  }, [session]);

  return (
    <div className="bulk-mail-embed-shell">
      <div className="bulk-mail-embed-toolbar">
        <button type="button" className="btn ghost sm" onClick={onBack}>Applications</button>
        <div><b>Bulk Mail Distribution</b><small>RTHC mail workspace</small></div>
      </div>
      <iframe ref={frameRef} title="Bulk Mail Distribution" src={source} onLoad={postSession} />
    </div>
  );
}


/* =========================================
   ROOT APPLICATION
========================================= */

export default function App() {
  return (
    <AuthGate>
      {(auth) => <ApplicationSelector auth={auth} />}
    </AuthGate>
  );
}
