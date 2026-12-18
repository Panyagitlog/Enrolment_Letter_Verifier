import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const webRoot = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(webRoot, "../..");
const require = createRequire(import.meta.url);
const tailwindcss = require("tailwindcss");
const autoprefixer = require("autoprefixer");

export default defineConfig({
  root: webRoot,
  envDir: projectRoot,
  plugins: [react()],
  base: "./",
  css: {
    postcss: {
      plugins: [tailwindcss({ config: path.resolve(webRoot, "tailwind.config.cjs") }), autoprefixer()],
    },
  },
  build: {
    outDir: path.resolve(projectRoot, "dist/bulk-mail"),
    emptyOutDir: false,
    target: "chrome120",
    sourcemap: false,
  },
});
