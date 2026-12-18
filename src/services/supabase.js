import { api, hasBridge } from "./api.js";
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

let remember=false;let memory=null;const extras=new Map();
export async function setRemember(value){remember=!!value;if(!remember&&hasBridge())await api.secureRemove();}
const storage={async getItem(key){if(key!=="elv-auth")return extras.get(key)||null;if(memory!==null)return memory;if(!hasBridge())return null;try{memory=await api.secureGet();if(memory)remember=true;return memory;}catch{return null;}},async setItem(key,value){if(key!=="elv-auth"){extras.set(key,value);return;}memory=value;if(remember&&hasBridge()){try{await api.secureSet(value);}catch{remember=false;await api.secureRemove().catch(()=>{});}}},async removeItem(key){if(key!=="elv-auth"){extras.delete(key);return;}memory=null;remember=false;if(hasBridge())await api.secureRemove().catch(()=>{});}};
export const supabase = supabaseConfigError ? null : createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage,
    storageKey: "elv-auth",
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});
