import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim() || "";
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() || "";
let validUrl = false;

try {
  const url = new URL(supabaseUrl);
  validUrl = url.protocol === "https:" && !!url.hostname
    && url.pathname === "/" && !url.search && !url.hash;
} catch {
  validUrl = false;
}

export const supabaseConfigError = !supabaseUrl || !supabaseAnonKey || !validUrl
  ? "Supabase sign-in is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to the app's .env file, then restart it."
  : "";

export const supabase = supabaseConfigError ? null : createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: window.sessionStorage,
    storageKey: "elv-auth",
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});
