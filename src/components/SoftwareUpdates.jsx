import React from "react";
import { AlertCircle, CheckCircle2, Download, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import "./SoftwareUpdates.css";

const ACTIVE = new Set(["checking", "downloading", "installing"]);
const VISIBLE = new Set(["available", "downloading", "downloaded", "installing", "error"]);

function formatBytes(value) {
  if (!Number.isFinite(value) || value < 0) return "—";
  if (value < 1024) return `${Math.round(value)} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let amount = value / 1024;
  let unit = 0;
  while (amount >= 1024 && unit < units.length - 1) { amount /= 1024; unit += 1; }
  return `${amount.toFixed(amount < 10 ? 1 : 0)} ${units[unit]}`;
}

/** Displays only updater-reported state; the caller controls checking, download and install. */
export default function SoftwareUpdates({ updates, onCheck, onUpdate, busy = false, compact = false }) {
  const state = updates || {};
  const status = state.status || "unavailable";
  if (compact && !VISIBLE.has(status)) return null;
  const active = ACTIVE.has(status);
  const canUpdate = (status === "available" || status === "downloaded") && !busy && typeof onUpdate === "function";
  const percent = Number.isFinite(state.percent) ? Math.min(100, Math.max(0, state.percent)) : null;
  const title = {
    idle: "Check for updates",
    current: "Software is up to date",
    checking: "Checking for updates",
    available: "Software update available",
    downloading: "Downloading update",
    downloaded: "Update ready to install",
    installing: "Installing update",
    error: "Update could not be completed",
    unavailable: "Software updates unavailable",
  }[status] || "Software updates unavailable";
  return <>
  <section className={`software-updates${compact ? " software-updates--compact" : ""}`} aria-label="Software updates" aria-live="polite">
    <div className="software-updates__heading">
      <span className="software-updates__icon" aria-hidden="true">{status === "error" || status === "unavailable" ? <AlertCircle size={20} /> : active ? <Loader2 size={20} className="software-updates__spin" /> : status === "current" ? <CheckCircle2 size={20} /> : <ShieldCheck size={20} />}</span>
      <div className="software-updates__copy"><h2>{compact ? title : "Software Updates"}</h2>{!compact && <strong>{title}</strong>}
        {state.currentVersion && <p>Installed version: {state.currentVersion}{state.version && ` · Latest version: ${state.version}`}</p>}
        {state.sizeBytes && <p>Download size: {formatBytes(state.sizeBytes)}</p>}
        {state.message && <p className={status === "error" ? "software-updates__error" : ""}>{state.message}</p>}
        {busy && (status === "available" || status === "downloaded") && <p>Finish the current processing or export task before installing.</p>}
      </div>
    </div>
    {status === "downloading" && <div className="software-updates__progress">
      <div className="software-updates__progress-label"><span>Download {percent === null ? "in progress" : `${percent.toFixed(1)}%`}</span><span>{formatBytes(state.transferred)} / {formatBytes(state.total)} · {formatBytes(state.bytesPerSecond)}/s</span></div>
      <progress max="100" {...(percent === null ? {} : { value: percent })} aria-label="Update download progress" />
    </div>}
    <div className="software-updates__actions">
      {!compact && <button type="button" className="btn secondary" onClick={onCheck} disabled={active || typeof onCheck !== "function"}><RefreshCw size={16} aria-hidden /> Check for updates</button>}
      {(status === "available" || status === "downloaded") && <button type="button" className="btn primary" onClick={onUpdate} disabled={!canUpdate}><Download size={16} aria-hidden /> {status === "downloaded" ? "Restart & Install" : "Update Now"}</button>}
      {status === "error" && !compact && <span>Check again to retry.</span>}
    </div>
  </section>
  {!compact && active && <div className="software-update-modal-backdrop" role="presentation">
    <section className="software-update-modal" role="dialog" aria-modal="true" aria-labelledby="software-update-progress-title" aria-describedby="software-update-progress-description">
      <div className="software-update-modal__icon"><Loader2 size={26} className="software-updates__spin" /></div>
      <div className="software-update-modal__copy">
        <span className="software-update-modal__eyebrow">SOFTWARE UPDATE</span>
        <h2 id="software-update-progress-title">{status === "installing" ? "Installing update" : "Downloading update"}</h2>
        <p id="software-update-progress-description">{status === "installing" ? "Preparing the verified installer. The application will restart automatically." : `Downloading version ${state.version || "the latest version"}. Keep this window open.`}</p>
      </div>
      <div className="software-update-modal__progress">
        {status === "downloading" ? <>
          <div className="software-update-modal__progress-label"><b>{percent === null ? "Downloading" : `${percent.toFixed(1)}%`}</b><span>{formatBytes(state.transferred)} / {formatBytes(state.total)}</span></div>
          <progress max="100" {...(percent === null ? {} : { value: percent })} aria-label="Software download progress" />
          <small>{formatBytes(state.bytesPerSecond)}/s</small>
        </> : <>
          <div className="software-update-modal__progress-label"><b>Installing</b><span>Please wait</span></div>
          <div className="software-update-modal__indeterminate" role="progressbar" aria-label="Software installation in progress" />
        </>}
      </div>
    </section>
  </div>}
  </>;
}
