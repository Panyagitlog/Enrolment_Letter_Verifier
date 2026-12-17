// Authenticated release discovery. The service key remains in the Edge runtime.
import { createClient } from "npm:@supabase/supabase-js@2.57.0";

const BUCKET = "lotlens-releases";
const URL_TTL_SECONDS = 600;
const PAGE_SIZE = 500;
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
const reply = (status: number, value: unknown) => new Response(JSON.stringify(value), {
  status, headers: { ...cors, "Content-Type": "application/json" },
});

type Release = {
  id: string; version: string; installer_path: string; manifest_path: string | null;
  blockmap_path: string | null; sha512: string | null; size_bytes: number | string | null;
  release_notes: string; published_at: string | null;
};

function versionParts(version: string): number[] | null {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) return null;
  const parts = version.split(".").map(Number);
  return parts.every(Number.isSafeInteger) ? parts : null;
}
function compareVersions(a: number[], b: number[]): number {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1;
  return 0;
}
function validPath(value: unknown, extension: string): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 1024 &&
    !value.startsWith("/") && !value.includes("\\") &&
    !value.split("/").some((part) => !part || part === "." || part === "..") &&
    value.toLowerCase().endsWith(extension);
}
function validSha512(value: unknown): value is string {
  if (typeof value !== "string" || !/^[A-Za-z0-9+/]{86}==$/.test(value)) return false;
  try { return atob(value).length === 64; } catch { return false; }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return reply(405, { error: "Method not allowed" });
  const match = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") || "");
  if (!match) return reply(401, { error: "Authentication required" });
  const url = Deno.env.get("SUPABASE_URL");
  const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !secret) return reply(503, { error: "Update service is not configured" });

  try {
    const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
    // A verified, non-anonymous Supabase user is required, independently of gateway JWT settings.
    const { data: auth, error: authError } = await admin.auth.getUser(match[1]);
    if (authError || !auth.user || auth.user.is_anonymous) return reply(401, { error: "Authentication required" });

    // Fail closed until the RTHC administrator defines a trusted Lot Lens entitlement.
    // A project-wide authenticated user is not necessarily an authorized Lot Lens user.
    return reply(503, { error: "Update access policy is not configured" });

    let latest: Release | null = null;
    let latestParts: number[] | null = null;
    const now = new Date().toISOString();
    for (let start = 0; ; start += PAGE_SIZE) {
      const { data, error } = await admin.from("lotlens_software_releases")
        .select("id,version,installer_path,manifest_path,blockmap_path,sha512,size_bytes,release_notes,published_at")
        .eq("status", "published").lte("published_at", now).order("id")
        .range(start, start + PAGE_SIZE - 1);
      if (error || !data) throw new Error("Release lookup failed");
      for (const row of data as Release[]) {
        const parts = versionParts(row.version);
        if (!parts) throw new Error("Published release has an invalid version");
        if (!latestParts || compareVersions(parts, latestParts) > 0) { latest = row; latestParts = parts; }
      }
      if (data.length < PAGE_SIZE) break;
    }
    if (!latest) return reply(200, { release: null });
    const size = Number(latest.size_bytes);
    if (!validPath(latest.installer_path, ".exe") || !validPath(latest.manifest_path, ".yml") ||
      (latest.blockmap_path !== null && !validPath(latest.blockmap_path, ".blockmap")) ||
      !validSha512(latest.sha512) || !Number.isSafeInteger(size) || size <= 0) {
      throw new Error("Published release metadata is invalid");
    }
    const sign = async (objectPath: string) => {
      const { data, error } = await admin.storage.from(BUCKET).createSignedUrl(objectPath, URL_TTL_SECONDS);
      if (error || !data?.signedUrl) throw new Error("Artifact authorization failed");
      return data.signedUrl;
    };
    const [installerUrl, manifestUrl, blockmapUrl] = await Promise.all([
      sign(latest.installer_path), sign(latest.manifest_path),
      latest.blockmap_path ? sign(latest.blockmap_path) : Promise.resolve(null),
    ]);
    return reply(200, { release: {
      version: latest.version, sha512: latest.sha512, sizeBytes: size,
      releaseNotes: latest.release_notes, publishedAt: latest.published_at,
      installerUrl, manifestUrl, blockmapUrl, expiresIn: URL_TTL_SECONDS,
    } });
  } catch {
    // Do not leak database details, credentials, or signed URLs to clients or logs.
    return reply(503, { error: "Unable to check for updates. Please retry." });
  }
});
