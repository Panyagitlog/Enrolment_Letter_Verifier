import React, { useEffect, useId, useRef } from "react";
import { CheckCircle2, XCircle, MinusCircle, AlertTriangle, X, Loader2, Info } from "lucide-react";

export const VERDICT_STYLE = { MATCH: { cls: "ok", Icon: CheckCircle2 }, MISMATCH: { cls: "bad", Icon: XCircle }, "NOT AVAILABLE": { cls: "warn", Icon: MinusCircle } };
/** Status label always has text + icon (never colour alone). */
export function VerdictPill({ verdict }) {
  const s = VERDICT_STYLE[verdict] ?? { cls: "muted", Icon: Info };
  return <span className={`pill ${s.cls}`}><s.Icon size={14} aria-hidden />{verdict}</span>;
}
export function Btn({ variant = "secondary", size = "", icon: Icon, busy, children, ...p }) {
  return (
    <button type="button" className={`btn ${variant} ${size}`} {...p} disabled={p.disabled || busy} aria-busy={busy || undefined}>
      {busy ? <Loader2 size={16} className="spin" aria-hidden /> : Icon ? <Icon size={size === "sm" ? 14 : 16} aria-hidden /> : null}{children}
    </button>
  );
}
export function Switch({ checked, onChange, label }) {
  return <span className="switch"><input type="checkbox" role="switch" aria-label={label} checked={checked} onChange={(e) => onChange(e.target.checked)} /><i /></span>;
}
export const StatCard = ({ label, value, hint, tone = "" }) => (<div className={`card stat ${tone}`}><small>{label}</small><strong>{value}</strong><span>{hint}</span></div>);
export function Modal({ title, children, footer, onClose, wide }) {
  const ref = useRef(null);
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  const closingRef = useRef(false);
  const closeTimer = useRef(null);
  const [closing, setClosing] = React.useState(false);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);
  const close = React.useCallback(() => {
    if (closingRef.current || !onCloseRef.current) return;
    closingRef.current = true;
    setClosing(true);
    const rawDuration = window.getComputedStyle(ref.current).getPropertyValue("--duration-standard").trim();
    const match = rawDuration.match(/^([\d.]+)(ms|s)$/);
    const duration = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 0
      : match ? Number(match[1]) * (match[2] === "s" ? 1000 : 1) : 0;
    closeTimer.current = window.setTimeout(() => onCloseRef.current?.(), duration);
  }, []);
  const wrapFooter = (node) => {
    if (!React.isValidElement(node)) return node;
    const props = {};
    if (node.props.onClick === onClose) props.onClick = close;
    if (node.props.children) props.children = React.Children.map(node.props.children, wrapFooter);
    return React.cloneElement(node, props);
  };
  const footerContent = footer ? React.Children.map(footer, wrapFooter) : footer;
  useEffect(() => {
    const previousFocus = document.activeElement;
    const dialog = ref.current;
    dialog?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        close();
        return;
      }
      if (event.key !== "Tab" || !dialog) return;
      const focusable = dialog.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])');
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first) {
        event.preventDefault();
        dialog.focus();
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
      if (closeTimer.current) window.clearTimeout(closeTimer.current);
      if (previousFocus && previousFocus.isConnected && typeof previousFocus.focus === "function") previousFocus.focus();
    };
  }, [close]);
  return (
    <div className={`overlay ${closing ? "closing" : ""}`} role="presentation" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className={`modal ${wide ? "wide" : ""} ${closing ? "closing" : ""}`} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} ref={ref}>
        <div className="modal-head"><h2 id={titleId}>{title}</h2>{onClose && <button className="icon-btn" aria-label="Close" onClick={close}><X size={18} /></button>}</div>
        <div className="modal-body">{children}</div>
        {footerContent && <div className="modal-foot">{footerContent}</div>}
      </div>
    </div>
  );
}
export const Confirm = ({ title, message, confirmText = "Confirm", danger, onConfirm, onCancel }) => (
  <Modal title={title} onClose={onCancel} footer={<><Btn onClick={onCancel}>Cancel</Btn><Btn variant={danger ? "danger" : "primary"} onClick={onConfirm}>{confirmText}</Btn></>}><p style={{ color: "var(--muted)" }}>{message}</p></Modal>
);
export function Toasts({ items, dismiss }) {
  return (
    <div className="toasts" role="region" aria-label="Notifications">
      {items.map((t) => (
        <div key={t.id} className={`toast ${t.tone || ""}`} role={t.tone === "bad" ? "alert" : "status"} aria-live={t.tone === "bad" ? "assertive" : "polite"}>
          {t.tone === "bad" || t.tone === "warn" ? <AlertTriangle size={16} aria-hidden /> : t.tone === "ok" ? <CheckCircle2 size={16} aria-hidden /> : <Info size={16} aria-hidden />}<span>{t.text}</span>
          <button className="icon-btn toast-dismiss" aria-label="Dismiss notification" onClick={() => dismiss(t.id)}><X size={14} /></button>
        </div>
      ))}
    </div>
  );
}
export const Empty = ({ icon: Icon, title, children }) => (<div className="empty"><div className="ico"><Icon size={26} /></div><b>{title}</b><div>{children}</div></div>);
