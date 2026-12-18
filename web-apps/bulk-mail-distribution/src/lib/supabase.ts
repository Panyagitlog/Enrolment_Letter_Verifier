import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY;
export const storageBucket = "enrollment-private";

export function normalizeStoragePath(path: string) {
  return path
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .replace(/^documents\//i, "")
    .trim();
}

export function getSupabaseConfigError() {
  if (!supabaseUrl || !supabaseAnonKey) {
    return "VITE_SUPABASE_URL and a Supabase publishable key are required.";
  }
  if (supabaseAnonKey.includes("<") || supabaseAnonKey.includes(">") || supabaseAnonKey === "YOUR_SUPABASE_PUBLISHABLE_KEY" || supabaseAnonKey === "YOUR_SUPABASE_ANON_KEY") {
    return "The Supabase browser key still contains a placeholder. Set it to the real sb_publishable_ key.";
  }
  if (supabaseAnonKey.startsWith("sb_secret_") || supabaseAnonKey.includes("service_role")) {
    return "A Supabase secret or service-role key cannot be used in the frontend.";
  }
  return null;
}

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    "Missing Supabase environment variables. Check .env.local file."
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, { global: { fetch: (input, init) => { const timeout = AbortSignal.timeout(100000); return fetch(input, {...init, signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout}); } } });

