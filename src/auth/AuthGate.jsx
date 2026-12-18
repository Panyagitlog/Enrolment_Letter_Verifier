import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, Eye, EyeOff, Loader2, Lock, ShieldCheck } from "lucide-react";
import { supabase, supabaseConfigError, setRemember } from "../services/supabase.js";

import { api } from "../services/api.js";
/* -------------------------------------------------------------------------- */
/* Embedded CSS (Scoped to prevent conflicts)                                 */
/* -------------------------------------------------------------------------- */
const authStyles = `
  .cyber-auth-layout.cyber-auth-light {background:#f1f5f9;color:#0f172a}
  .cyber-auth-light .cyber-auth-form-panel {background:#f8fafc}
  .cyber-auth-light .cyber-title,.cyber-auth-light .cyber-label-row label {color:#0f172a}
  .cyber-auth-light .cyber-intro,.cyber-auth-light .cyber-footer {color:#475569}
  .cyber-auth-light .cyber-input {background:white;border-color:#cbd5e1;color:#0f172a}
  .cyber-auth-light .cyber-input:focus {background:white}
  .cyber-auth-light .cyber-link {color:#047857}
  .cyber-auth-light .cyber-error {color:#b91c1c}
  .cyber-auth-light .cyber-notice {color:#047857}

  .cyber-auth-layout {
    display: flex;
    min-height: 100vh;
    background-color: #060a14;
    color: #f8fafc;
    font-family: 'Inter', system-ui, -apple-system, sans-serif;
    overflow: hidden;
  }

  /* ------------------------------------------------------------------------ */
  /* Left Panel - Illustration & Branding                                     */
  /* ------------------------------------------------------------------------ */
  .cyber-auth-illustration {
    flex: 1.2;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 3rem;
    background: radial-gradient(circle at 30% 50%, #0f172a 0%, #060a14 70%);
    border-right: 1px solid #1e293b;
    position: relative;
    overflow: hidden;
  }

  /* Animated Background Grid */
  .cyber-auth-illustration::before {
    content: '';
    position: absolute;
    inset: 0;
    background-image: 
      linear-gradient(rgba(16, 185, 129, 0.03) 1px, transparent 1px),
      linear-gradient(90deg, rgba(16, 185, 129, 0.03) 1px, transparent 1px);
    background-size: 40px 40px;
    animation: gridMove 20s linear infinite;
    pointer-events: none;
  }

  @keyframes gridMove {
    0% { transform: translateY(0); }
    100% { transform: translateY(40px); }
  }

  .cyber-brand-header {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    font-weight: 700;
    font-size: 1.25rem;
    letter-spacing: 1px;
    color: #f8fafc;
    z-index: 10;
    animation: slideDown 0.8s cubic-bezier(0.16, 1, 0.3, 1) forwards;
  }

  .cyber-visual-container {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    flex: 1;
    z-index: 10;
  }

  .cyber-svg {
    width: 100%;
    max-width: 380px;
    height: auto;
    margin-bottom: 2rem;
    animation: scaleIn 1.2s cubic-bezier(0.16, 1, 0.3, 1) forwards;
    opacity: 0;
  }

  .cyber-heading {
    font-size: 1.4rem;
    font-weight: 800;
    margin-bottom: 0.75rem;
    text-align: center;
    letter-spacing: 1px;
    background: linear-gradient(135deg, #f8fafc 0%, #94a3b8 100%);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    animation: fadeUp 0.8s cubic-bezier(0.16, 1, 0.3, 1) 0.2s forwards;
    opacity: 0;
  }

  .cyber-subtext {
    color: #94a3b8;
    text-align: center;
    max-width: 400px;
    line-height: 1.6;
    font-size: 0.95rem;
    animation: fadeUp 0.8s cubic-bezier(0.16, 1, 0.3, 1) 0.3s forwards;
    opacity: 0;
  }

  .cyber-status-bar {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.85rem;
    color: #64748b;
    font-family: monospace;
    z-index: 10;
    animation: fadeIn 1s ease 0.8s forwards;
    opacity: 0;
  }

  .cyber-status-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background-color: #AAFFAA;
    box-shadow: 0 0 12px #AAFFAA;
    animation: pulseDot 2s ease-in-out infinite;
  }

  /* ------------------------------------------------------------------------ */
  /* Right Panel - Form                                                       */
  /* ------------------------------------------------------------------------ */
  .cyber-auth-form-panel {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 2rem;
    background: rgba(13, 20, 36, 0.7);
    backdrop-filter: blur(20px);
    position: relative;
  }

  .cyber-form-wrapper {
    width: 100%;
    max-width: 400px;
    z-index: 10;
  }

  .cyber-card-head { margin-bottom: 2.5rem; }
  
  .cyber-title { 
    font-size: 2rem; 
    font-weight: 800; 
    margin-bottom: 0.5rem; 
    letter-spacing: -0.5px;
    animation: fadeUp 0.6s cubic-bezier(0.16, 1, 0.3, 1) 0.1s forwards;
    opacity: 0;
  }
  
  .cyber-intro { 
    color: #94a3b8; 
    font-size: 0.95rem; 
    line-height: 1.5; 
    animation: fadeUp 0.6s cubic-bezier(0.16, 1, 0.3, 1) 0.2s forwards;
    opacity: 0;
  }

  .cyber-form { display: flex; flex-direction: column; gap: 1.25rem; }
  .cyber-field { display: flex; flex-direction: column; gap: 0.5rem; }
  
  .cyber-field:nth-child(1) { animation: fadeUp 0.6s cubic-bezier(0.16, 1, 0.3, 1) 0.3s forwards; opacity: 0; }
  .cyber-field:nth-child(2) { animation: fadeUp 0.6s cubic-bezier(0.16, 1, 0.3, 1) 0.4s forwards; opacity: 0; }
  
  .cyber-label-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .cyber-label-row label {
    font-size: 0.875rem;
    font-weight: 500;
    color: #f8fafc;
  }

  .cyber-link {
    background: none;
    border: none;
    color: #AAFFAA;
    font-size: 0.875rem;
    cursor: pointer;
    padding: 0;
    font-weight: 500;
    transition: color 0.2s;
  }
  .cyber-link:hover { color: #AAFFAA; text-decoration: underline; }

  .cyber-input {
    width: 100%;
    padding: 0.875rem 1rem;
    background-color: #0f172a;
    border: 1px solid #1e293b;
    border-radius: 8px;
    color: #f8fafc;
    font-size: 1rem;
    transition: all 0.2s ease;
    box-sizing: border-box;
  }

  .cyber-input:focus {
    outline: none;
    border-color: #AAFFAA;
    background-color: #131c31;
    box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.15);
  }

  .cyber-input-wrap {
    position: relative;
    display: flex;
    align-items: center;
  }

  .cyber-input-wrap .cyber-input { padding-right: 3rem; }

  .cyber-reveal {
    position: absolute;
    right: 1rem;
    top: 50%;
    transform: translateY(-50%);
    background: none;
    border: none;
    color: #64748b;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    transition: color 0.2s ease;
  }
  
  .cyber-reveal:hover { color: #f8fafc; }

  .cyber-submit {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    padding: 1rem;
    margin-top: 0.5rem;
    background: linear-gradient(135deg, #AAFFAA 0%, #059669 100%);
    color: #ffffff;
    border: none;
    border-radius: 8px;
    font-size: 1rem;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.3s ease;
    animation: fadeUp 0.6s cubic-bezier(0.16, 1, 0.3, 1) 0.5s forwards;
    opacity: 0;
    box-shadow: 0 4px 15px rgba(16, 185, 129, 0.2);
  }

  .cyber-submit:hover:not(:disabled) { 
    background: linear-gradient(135deg, #AAFFAA 0%, #AAFFAA 100%);
    transform: translateY(-2px);
    box-shadow: 0 6px 20px rgba(16, 185, 129, 0.3);
  }
  .cyber-submit:disabled { opacity: 0.6; cursor: not-allowed; transform: none; }

  .cyber-error, .cyber-notice {
    display: flex;
    align-items: flex-start;
    gap: 0.75rem;
    padding: 1rem;
    border-radius: 8px;
    font-size: 0.875rem;
    line-height: 1.4;
    animation: fadeIn 0.3s ease forwards;
  }

  .cyber-error {
    background-color: rgba(239, 68, 68, 0.1);
    border: 1px solid rgba(239, 68, 68, 0.2);
    color: #f87171;
  }

  .cyber-notice {
    background-color: rgba(16, 185, 129, 0.1);
    border: 1px solid rgba(16, 185, 129, 0.2);
    color: #AAFFAA;
  }

  .cyber-footer {
    margin-top: 2rem;
    text-align: center;
    font-size: 0.85rem;
    color: #94a3b8;
    line-height: 1.5;
    animation: fadeUp 0.6s cubic-bezier(0.16, 1, 0.3, 1) 0.6s forwards;
    opacity: 0;
  }

  .cyber-text-muted { color: #64748b; }
  .cyber-text-red { color: #f87171; }
  .cyber-text-emerald { color: #AAFFAA; }
  .cyber-loading { display: flex; justify-content: center; padding: 3rem 0; }

  /* ------------------------------------------------------------------------ */
  /* Keyframe Animations                                                      */
  /* ------------------------------------------------------------------------ */
  @keyframes fadeUp {
    0% { opacity: 0; transform: translateY(20px); }
    100% { opacity: 1; transform: translateY(0); }
  }

  @keyframes fadeIn {
    0% { opacity: 0; }
    100% { opacity: 1; }
  }

  @keyframes slideDown {
    0% { opacity: 0; transform: translateY(-20px); }
    100% { opacity: 1; transform: translateY(0); }
  }

  @keyframes scaleIn {
    0% { opacity: 0; transform: scale(0.95); }
    100% { opacity: 1; transform: scale(1); }
  }

  @keyframes pulseDot {
    0%, 100% { opacity: 1; box-shadow: 0 0 12px #AAFFAA; }
    50% { opacity: 0.5; box-shadow: 0 0 4px #AAFFAA; }
  }

  @keyframes cyber-spin { 100% { transform: rotate(360deg); } }
  .cyber-spin { animation: cyber-spin 1s linear infinite; }

  @keyframes cyber-spin-slow { 100% { transform: rotate(360deg); } }
  .cyber-spin-slow { animation: cyber-spin-slow 25s linear infinite; transform-origin: center; }

  @keyframes cyber-spin-reverse { 100% { transform: rotate(-360deg); } }
  .cyber-spin-reverse { animation: cyber-spin-reverse 35s linear infinite; transform-origin: center; }

  @keyframes cyber-float {
    0%, 100% { transform: translateY(0); }
    50% { transform: translateY(-10px); }
  }
  .cyber-float { animation: cyber-float 6s ease-in-out infinite; }

  @keyframes cyber-pulse {
    0%, 100% { opacity: 0.4; transform: scale(1); }
    50% { opacity: 1; transform: scale(1.1); }
  }
  .cyber-pulse { animation: cyber-pulse 2s ease-in-out infinite; transform-origin: center; }

  @keyframes cyber-active-pulse {
    0%, 100% { opacity: 0.7; }
    50% { opacity: 1; }
  }
  .cyber-pulse-active { animation: cyber-active-pulse 1.5s ease-in-out infinite; }

  @keyframes cyber-scan {
    0% { transform: translateY(110px); opacity: 0; }
    10% { opacity: 1; }
    90% { opacity: 1; }
    100% { transform: translateY(390px); opacity: 0; }
  }
  .cyber-scan { animation: cyber-scan 4s cubic-bezier(0.4, 0, 0.2, 1) infinite; }

  /* Responsive */
  @media (max-width: 900px) {
    .cyber-auth-layout { flex-direction: column; }
    .cyber-auth-illustration { display: none; }
    .cyber-auth-form-panel { padding: 1.5rem; min-height: 100vh; }
  }
`;

/* -------------------------------------------------------------------------- */
/* Document Scanning & Validation SVG Illustration                            */
/* -------------------------------------------------------------------------- */
function CyberSecurityIllustration() {
  return (
    <svg viewBox="0 0 500 500" className="cyber-svg" fill="none" xmlns="http://www.w3.org/2000/svg" aria-label="Six-field enrollment document verification illustration">
      <defs>
        <radialGradient id="ambientGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#AAFFAA" stopOpacity="0.15" />
          <stop offset="100%" stopColor="#AAFFAA" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="docSurface" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#1e293b" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#0f172a" stopOpacity="0.9" />
        </linearGradient>
        <linearGradient id="docBorder" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#334155" />
          <stop offset="50%" stopColor="#AAFFAA" stopOpacity="0.5" />
          <stop offset="100%" stopColor="#334155" />
        </linearGradient>
        <linearGradient id="scanLaser" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#AAFFAA" stopOpacity="0" />
          <stop offset="50%" stopColor="#AAFFAA" stopOpacity="0.8" />
          <stop offset="100%" stopColor="#AAFFAA" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="shieldGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#AAFFAA" />
          <stop offset="100%" stopColor="#059669" />
        </linearGradient>
        <filter id="floatShadow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="15" stdDeviation="15" floodColor="#000000" floodOpacity="0.6" />
        </filter>
        <filter id="glowEffect" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="6" result="blur" />
          <feComposite in="SourceGraphic" in2="blur" operator="over" />
        </filter>
        <clipPath id="docMask">
          <rect x="150" y="110" width="200" height="280" rx="12" />
        </clipPath>
      </defs>

      <circle cx="250" cy="250" r="220" fill="url(#ambientGlow)" />
      <circle cx="250" cy="250" r="180" stroke="#1e293b" strokeWidth="2" strokeDasharray="8 12" className="cyber-spin-slow" />
      <circle cx="250" cy="250" r="130" stroke="#1e293b" strokeWidth="1" strokeDasharray="4 8" className="cyber-spin-reverse" />
      
      <circle cx="90" cy="180" r="4" fill="#334155" className="cyber-pulse" />
      <circle cx="420" cy="340" r="4" fill="#334155" className="cyber-pulse" style={{ animationDelay: "1s" }} />
      <path d="M90 180 L150 200 M420 340 L350 320" stroke="#1e293b" strokeWidth="1" strokeDasharray="3 3" />

      <g filter="url(#floatShadow)" className="cyber-float">
        <rect x="150" y="110" width="200" height="280" rx="12" fill="url(#docSurface)" stroke="url(#docBorder)" strokeWidth="2" />
        <rect x="170" y="130" width="100" height="8" rx="4" fill="#475569" />
        <rect x="170" y="148" width="60" height="6" rx="3" fill="#334155" />
        <line x1="170" y1="170" x2="330" y2="170" stroke="#334155" strokeWidth="1" strokeDasharray="2 2" />

        {/* 6 Validation Fields */}
        {[0, 1, 2, 3, 4, 5].map((i) => {
          const isActive = i === 2; // Simulate scanning on the 3rd field
          return (
            <g key={i} transform={`translate(170, ${190 + i * 30})`} className={isActive ? "cyber-pulse-active" : ""}>
              <rect width="140" height="20" rx="4" fill="#0f172a" stroke={isActive ? "#AAFFAA" : "#1e293b"} strokeWidth={isActive ? "1.5" : "1"} />
              <rect x="8" y="7" width={30 + i * 8} height="6" rx="3" fill={isActive ? "#AAFFAA" : "#334155"} opacity={isActive ? 0.4 : 1} />
              {!isActive && (
                <>
                  <circle cx="125" cy="10" r="6" fill="#AAFFAA" opacity="0.2" />
                  <path d="M122 10 L124 12 L128 8" stroke="#AAFFAA" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </>
              )}
              {isActive && <circle cx="125" cy="10" r="4" fill="#AAFFAA" className="cyber-pulse" />}
            </g>
          );
        })}

        <g clipPath="url(#docMask)">
          <rect x="150" y="0" width="200" height="2" fill="url(#scanLaser)" className="cyber-scan" />
          <rect x="150" y="0" width="200" height="40" fill="url(#scanLaser)" opacity="0.1" className="cyber-scan" />
        </g>
      </g>

      <g transform="translate(380, 140)" className="cyber-float" style={{ animationDelay: "0.5s" }}>
        <path d="M-50 100 L-100 140" stroke="#AAFFAA" strokeWidth="1.5" strokeDasharray="4 4" opacity="0.6" />
        <path d="M-30 130 L-70 180" stroke="#AAFFAA" strokeWidth="1.5" strokeDasharray="4 4" opacity="0.4" />
        <circle cx="0" cy="0" r="30" fill="#0f172a" stroke="url(#shieldGrad)" strokeWidth="2" filter="url(#floatShadow)" />
        <circle cx="0" cy="0" r="30" fill="url(#shieldGrad)" opacity="0.1" className="cyber-pulse" />
        <path d="M-12 0 L-4 8 L14 -10" stroke="url(#shieldGrad)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" filter="url(#glowEffect)" />
      </g>

      <rect x="120" y="80" width="8" height="8" rx="2" fill="#1e293b" stroke="#AAFFAA" strokeWidth="1" className="cyber-float" style={{ animationDelay: "1s" }} />
      <circle cx="400" cy="280" r="5" fill="#1e293b" stroke="#AAFFAA" strokeWidth="1" className="cyber-float" style={{ animationDelay: "1.5s" }} />
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/* Copy & Constants                                                           */
/* -------------------------------------------------------------------------- */
const SIGN_IN_ERRORS = {
  invalid_credentials: "That email and password don't match. Check both and try again.",
  user_not_found: "That email and password don't match. Check both and try again.",
  email_not_confirmed: "Confirm your email address first — the link is in your inbox.",
  over_request_rate_limit: "Too many attempts. Wait a minute, then try again.",
};

const SIGN_IN_FALLBACK = "Sign-in couldn't be completed. Check your connection and account details.";
const NETWORK_FALLBACK = "We couldn't reach the sign-in service. Check your internet connection.";
const RESTORE_FALLBACK = "We couldn't restore your previous session. Please sign in again.";
const RESET_REDIRECT = import.meta.env.VITE_RTHC_RESET_URL || "";

/* -------------------------------------------------------------------------- */
/* State Hook                                                                 */
/* -------------------------------------------------------------------------- */
function useAuthSession() {
  const [user, setUser] = useState(null);
  const [accessToken,setAccessToken]=useState("");
  const [restoring, setRestoring] = useState(Boolean(supabase));
  const [pending, setPending] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!supabase) return undefined;
    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) {setUser(session?.user ?? null);setAccessToken(session?.access_token||"");}
    });

    supabase.auth.getSession()
      .then(({ data, error: sessionError }) => {
        if (!active) return;
        if (sessionError) setError(RESTORE_FALLBACK);
        else {setUser(data.session?.user ?? null);setAccessToken(data.session?.access_token||"");}
      })
      .catch(() => { if (active) setError(RESTORE_FALLBACK); })
      .finally(() => { if (active) setRestoring(false); });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const signIn = useCallback(async (email, password, remember) => {
    if (!supabase) return;
    setPending("signin");
    setError("");
    setNotice("");
    try {
      await setRemember(remember);
      const { data, error: signInError } = await supabase.auth.signInWithPassword({ email, password });
      if (signInError) {
        setError(SIGN_IN_ERRORS[signInError.code] ?? SIGN_IN_FALLBACK);
        return;
      }
      setUser(data.user ?? data.session?.user ?? null);setAccessToken(data.session?.access_token||"");
    } catch {
      setError(NETWORK_FALLBACK);
    } finally {
      setPending(null);
    }
  }, []);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    setPending("signout");
    try {
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) throw signOutError;
      setUser(null);setAccessToken("");await api.clearAuth();
    } catch {
      setError("Sign-out failed. Check your connection and try again.");
    } finally {
      setPending(null);
    }
  }, []);

  const sendResetLink = useCallback(async (email) => {
    if (!supabase) return;
    setPending("reset");
    setError("");
    setNotice("");
    try {
      if(!RESET_REDIRECT){setNotice("Contact your System Administrator to reset your RTHC password.");return;}
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: RESET_REDIRECT });
      if (resetError) {
        setError("We couldn't send the reset email. Check the address and try again.");
        return;
      }
      setNotice("If that address has an account, a reset link is on its way.");
    } catch {
      setError(NETWORK_FALLBACK);
    } finally {
      setPending(null);
    }
  }, []);

  return { user, accessToken, restoring, pending, error, notice, signIn, signOut, sendResetLink };
}

/* -------------------------------------------------------------------------- */
/* Shell / Layout                                                             */
/* -------------------------------------------------------------------------- */
function AuthPage({ children }) {
  const [light,setLight]=useState(false),[version,setVersion]=useState("");
  useEffect(()=>{api.appInfo().then(info=>setVersion(info.version)).catch(()=>{});},[]);
  return (
    <>
      <style>{authStyles}</style>
      <main className={`cyber-auth-layout ${light?"cyber-auth-light":""}`}>
        <aside className="cyber-auth-illustration">
          <div className="cyber-brand-header">
            <img src="./brand/icon-mint.png" className="lotlens-brand-icon" alt="" />
            <span>6 FIELD LOT LENS</span>
          </div>
          <div className="cyber-visual-container">
            <img src="./brand/wordmark-dark.png" className="lotlens-auth-wordmark" alt="6 Field Lot Lens — Precision. Intelligence. Automation." />
            <h6 className="cyber-heading">DMCFS INTELLIGENT ENROLLMENT LETTER VERIFICATION</h6>
            <p className="cyber-subtext">Smart six-field validation for accurate, reliable and efficient enrollment lot checking.</p>
          </div>
          <div className="cyber-status-bar">
            <span className="cyber-status-dot"></span> DMC Finishing School Pvt. Ltd. · {version?`v${version}`:"Desktop application"}
          </div>
        </aside>

        <section className="cyber-auth-form-panel">
          <div className="cyber-form-wrapper">
            <button type="button" className="cyber-link" style={{display:"block",marginLeft:"auto",marginBottom:24}} onClick={()=>setLight(v=>!v)}>{light?"Dark mode":"Light mode"}</button>
            {children}
          </div>
        </section>
      </main>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Screens                                                                    */
/* -------------------------------------------------------------------------- */
function SignInScreen({ onSignIn, onResetPassword, error, notice, pending }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember,setRememberChoice]=useState(false);
  const [localError, setLocalError] = useState("");
  const emailRef = useRef(null);

  const busy = pending !== null;
  const signingIn = pending === "signin";
  const sendingReset = pending === "reset";
  const message = localError || error;

  function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;
    setLocalError("");
    onSignIn(email.trim(), password, remember);
  }

  function handleReset() {
    if (busy) return;
    const trimmed = email.trim();
    if (!trimmed) {
      setLocalError("Enter your email address first, then request a reset link.");
      emailRef.current?.focus();
      return;
    }
    setLocalError("");
    onResetPassword(trimmed);
  }

  return (
    <AuthPage>
      <div className="cyber-card-head">
        <h1 className="cyber-title">Welcome Back</h1>
        <p className="cyber-intro">Enter your credentials to access the verification workspace.</p>
      </div>

      <form className="cyber-form" onSubmit={handleSubmit}>
        <div className="cyber-field">
          <label htmlFor="auth-email">Email Address</label>
          <input
            ref={emailRef}
            id="auth-email"
            type="email"
            autoComplete="username"
            required
            autoFocus
            className="cyber-input"
            value={email}
            disabled={busy}
            onChange={(e) => { setEmail(e.target.value); setLocalError(""); }}
            placeholder="admin@example.com"
          />
        </div>

        <div className="cyber-field">
          <div className="cyber-label-row">
            <label htmlFor="auth-password">Password</label>
            <button type="button" className="cyber-link" onClick={handleReset} disabled={busy}>
              {sendingReset ? "Sending..." : "Forgot password?"}
            </button>
          </div>
          <div className="cyber-input-wrap">
            <input
              id="auth-password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
              className="cyber-input"
              value={password}
              disabled={busy}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
            <button
              type="button"
              className="cyber-reveal"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </div>

        <label style={{display:"flex",gap:8,alignItems:"center"}}><input type="checkbox" checked={remember} onChange={e=>setRememberChoice(e.target.checked)} disabled={busy}/> Remember me on this computer</label>
        {message && (
          <div className="cyber-error" role="alert">
            <AlertCircle size={18} />
            <span>{message}</span>
          </div>
        )}

        {notice && (
          <div className="cyber-notice" role="status">
            <span>{notice}</span>
          </div>
        )}

        <button className="cyber-submit" type="submit" disabled={busy}>
          {signingIn ? <Loader2 size={18} className="cyber-spin" /> : <Lock size={18} />}
          {signingIn ? "Authenticating..." : "Secure Sign In"}
        </button>
      </form>
      
      <p className="cyber-footer">
        Protected by Supabase Auth. <br />
        <span className="cyber-text-muted">Unauthorized access is prohibited.</span>
      </p>
    </AuthPage>
  );
}

function LoadingScreen() {
  return (
    <AuthPage>
      <div className="cyber-card-head">
        <h1 className="cyber-title">Authenticating</h1>
        <p className="cyber-intro">Verifying your secure session...</p>
      </div>
      <div className="cyber-loading">
        <Loader2 size={40} className="cyber-spin cyber-text-emerald" />
      </div>
    </AuthPage>
  );
}

function ConfigurationErrorScreen() {
  return (
    <AuthPage>
      <div className="cyber-card-head">
        <h1 className="cyber-title cyber-text-red">System Error</h1>
      </div>
      <div className="cyber-error" role="alert">
        <AlertCircle size={18} />
        <span>{supabaseConfigError}</span>
      </div>
      <p className="cyber-footer">Please contact your system administrator.</p>
    </AuthPage>
  );
}

/* -------------------------------------------------------------------------- */
/* Gate                                                                       */
/* -------------------------------------------------------------------------- */
export default function AuthGate({ children }) {
  const { user, accessToken, restoring, pending, error, notice, signIn, signOut, sendResetLink } = useAuthSession();
  const [entitlement,setEntitlement]=useState(null),[denied,setDenied]=useState("");
  useEffect(()=>{let active=true;if(!accessToken){setEntitlement(null);setDenied("");api.clearAuth().catch(()=>{});return;} const verify=()=>api.authorize(accessToken).then(a=>{if(active){setEntitlement(a);setDenied("");}}).catch(e=>{if(active){setEntitlement(null);setDenied(e.message||"Access denied.");}});verify();const timer=setInterval(verify,15*60*1000);return()=>{active=false;clearInterval(timer);};},[accessToken]);

  if (supabaseConfigError) return <ConfigurationErrorScreen />;
  if (restoring) return <LoadingScreen />;

  if (!user) {
    return (
      <SignInScreen
        onSignIn={signIn}
        onResetPassword={sendResetLink}
        error={error}
        notice={notice}
        pending={pending}
      />
    );
  }

  if(denied)return <AuthPage><h1 className="cyber-title">Access unavailable</h1><p className="cyber-error">{denied}</p><button className="cyber-submit" onClick={signOut}>Sign out</button></AuthPage>;
  if(!entitlement||entitlement.id!==user.id)return <LoadingScreen/>;
  return children({ user, profile:entitlement.profile, role:entitlement.role,lastSignIn:entitlement.lastSignIn, signOut, signingOut: pending === "signout", error, notice });
}
