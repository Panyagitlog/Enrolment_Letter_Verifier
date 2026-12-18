import React from "react";
import { ShieldCheck, ScanSearch, Table2, Settings, Info, PanelLeftClose, PanelLeftOpen, Lock, LayoutDashboard } from "lucide-react";

const NAV = [
  { id: "verify", label: "Verify Documents", Icon: ScanSearch },
  { id: "results", label: "Results & Reports", Icon: Table2 },
  { id: "settings", label: "Settings", Icon: Settings },
  { id: "about", label: "About", Icon: Info },
];
export default function Sidebar({ page, setPage, collapsed, setCollapsed, resultCount, version }) {
  return (
    <aside className={`sidebar ${collapsed ? "collapsed" : ""}`} aria-label="Main navigation">
      <div className="brand"><div className="brand-mark"><img src="./brand/icon-mint.png" className="lotlens-brand-icon" alt="" /></div><div><b>6 Field<br />Lot Lens</b><small>v{version}</small></div></div>
      <div className="side-label">WORKSPACE</div>
      <nav id="primary-navigation" aria-label="Workspace">
        {NAV.map(({ id, label, Icon }) => (
          <button key={id} className={`nav ${page === id ? "active" : ""}`} onClick={() => setPage(id)} title={label} aria-label={label} aria-current={page === id ? "page" : undefined}>
            <Icon size={18} /><span>{label}</span>{id === "results" && resultCount > 0 && !collapsed && <em className="count">{resultCount}</em>}
          </button>
        ))}
      </nav>
      <div className="side-foot">
        <div className="privacy-chip"><Lock size={15} /><span>Documents stay on this computer.</span></div>
        <button className="nav" onClick={() => setCollapsed(!collapsed)} title={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-controls="primary-navigation" aria-expanded={!collapsed}>{collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}<span>{collapsed ? "Expand" : "Collapse"}</span></button>
        <div className="dev">Developed by <b>Pranav Phalke</b><br/><small>Software Engineer - AI &amp; Automation</small></div>
      </div>
    </aside>
  );
}
export { LayoutDashboard };
