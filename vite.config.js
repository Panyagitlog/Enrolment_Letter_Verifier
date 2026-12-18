import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  let supabaseOrigin = "";
  try {
    const url = new URL(env.VITE_SUPABASE_URL);
    if (url.protocol === "https:" && url.hostname) supabaseOrigin = url.origin;
  } catch {
    // The renderer displays a configuration error when Supabase settings are absent or invalid.
  }
  return {
    plugins: [
      react(),
      {
        name: "elv-supabase-origin",
        generateBundle() {
          this.emitFile({
            type: "asset",
            fileName: "supabase-origin.json",
            source: JSON.stringify({ origin: supabaseOrigin, anonKey: env.VITE_SUPABASE_ANON_KEY || "", releasePublicKey: env.VITE_LOTLENS_RELEASE_PUBLIC_KEY || "", publisherThumbprint: env.VITE_LOTLENS_PUBLISHER_THUMBPRINT || "" }),
          });
        },
      },
    ],
    base: "./",
    build: { outDir: "dist", emptyOutDir: true, chunkSizeWarningLimit: 2500, target: "chrome120" },
    worker: { format: "es" },
    server: { host: "127.0.0.1", port: 5173, strictPort: true },
    test: { environment: "node", include: ["tests/**/*.test.mjs"], testTimeout: 240000, hookTimeout: 120000, pool: "forks" },
  };
});
