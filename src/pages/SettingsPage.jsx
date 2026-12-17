import React from "react";
import { FolderOpen } from "lucide-react";
import { Btn, Switch } from "../components/ui.jsx";
import { api } from "../services/api.js";

const Row = ({ title, hint, children }) => <div className="setting"><div><b>{title}</b>{hint && <small>{hint}</small>}</div><div>{children}</div></div>;

export default function SettingsPage({ s }) {
  const { settings: st, updateSettings: set, running } = s;
  const pickDir = async () => { try { const d = await api.pickOutputDir(); if (d) set({ outputDir: d }); } catch (e) { s.fail(e); } };
  return (
    <div className="page">
      <div className="page-head"><div><h1>Settings</h1><p>Changes are saved automatically and re-evaluate existing results.</p></div></div>
      <div className="grid2" style={{ alignItems: "start" }}>
        <section className="card card-pad">
          <h2>Verification</h2>
          <Row title="Fields compared" hint="Core = Enrolment No. + Student Name + Aadhaar No. Full also checks Program, Commencement and Expected Completion.">
            <select aria-label="Fields compared" value={st.fieldMode} disabled={running} onChange={(e) => set({ fieldMode: e.target.value })}><option value="core">3 fields (core)</option><option value="full">6 fields (full)</option></select>
          </Row>
          <Row title="Review low-confidence OCR" hint="OCR values below the threshold need a person to confirm them."><Switch label="Review low-confidence OCR" checked={st.reviewLowConfidence} onChange={(v) => set({ reviewLowConfidence: v })} /></Row>
          <Row title="OCR confidence threshold" hint="Lowest word confidence allowed inside a value (40–99)."><input type="number" min={40} max={99} value={st.ocrConfidenceThreshold} aria-label="OCR confidence threshold" style={{ width: 80 }} onChange={(e) => { const n = Math.round(+e.target.value); if (n >= 40 && n <= 99) set({ ocrConfidenceThreshold: n }); }} /></Row>
          <Row title="OCR quality vs speed" hint="Accurate tries more image settings and rotations on difficult scans.">
            <select aria-label="OCR quality" value={st.ocrQuality} disabled={running} onChange={(e) => set({ ocrQuality: e.target.value })}><option value="fast">Fast</option><option value="balanced">Balanced</option><option value="accurate">Accurate (slower)</option></select>
          </Row>
          <Row title="Aadhaar checksum" hint="Verhoeff check digit. “Warn” reports a failure without blocking MATCH.">
            <select aria-label="Aadhaar checksum" value={st.aadhaarChecksum} onChange={(e) => set({ aadhaarChecksum: e.target.value })}><option value="warn">Warn only</option><option value="error">Treat as error</option></select>
          </Row>
          <Row title="Numeric date order" hint="Used for dates such as 05/03/2026 (6-field mode).">
            <select aria-label="Date order" value={st.dateOrder} onChange={(e) => set({ dateOrder: e.target.value })}><option value="DMY">DD/MM/YYYY</option><option value="MDY">MM/DD/YYYY</option></select>
          </Row>
        </section>
        <section className="card card-pad">
          <h2>Output & privacy</h2>
          <Row title="Default output folder" hint={st.outputDir || "Not set"}><Btn icon={FolderOpen} onClick={pickDir}>Choose…</Btn></Row>
          <Row title="Organise output into folders" hint="Verified, Mismatches, Missing_Data, OCR_Review, Processing_Errors, Reports."><Switch label="Organise output" checked={st.organiseOutput} onChange={(v) => set({ organiseOutput: v })} /></Row>
          <Row title="Default: PDF summary report"><Switch label="PDF report default" checked={st.exportPdf} onChange={(v) => set({ exportPdf: v })} /></Row>
          <Row title="Default: Excel report"><Switch label="Excel report default" checked={st.exportExcel} onChange={(v) => set({ exportExcel: v })} /></Row>
          <Row title="Mask Aadhaar in exports" hint="Recommended. Turn off only for restricted audit exports.">
            <Switch label="Mask Aadhaar in exports" checked={st.maskAadhaarInExports} onChange={(v) => { if (v) set({ maskAadhaarInExports: true }); else s.setConfirm({ title: "Include full Aadhaar numbers?", message: "Excel reports will contain complete Aadhaar numbers. Only do this for authorised audits and store the file securely.", confirmText: "Include full numbers", danger: true, onConfirm: () => { set({ maskAadhaarInExports: false }); s.setConfirm(null); } }); }} />
          </Row>
          <Row title="Ask before overwriting files"><Switch label="Confirm overwrite" checked={st.confirmOverwrite} onChange={(v) => set({ confirmOverwrite: v })} /></Row>
          <Row title="Include sub-folders when adding a folder"><Switch label="Include sub-folders" checked={st.includeSubfolders} onChange={(v) => set({ includeSubfolders: v })} /></Row>
          <Row title="Welcome guide"><Btn onClick={() => set({ firstRunDone: false })}>Show again</Btn></Row>
        </section>
      </div>
    </div>
  );
}
