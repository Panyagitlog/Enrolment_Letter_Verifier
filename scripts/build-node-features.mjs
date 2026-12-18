import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
for (const name of ["excelReport", "extractionReport"]) {
  await build({
    entryPoints: [path.join(root, "src", "features", "reports", `${name}.js`)],
    outfile: path.join(root, "dist", "features", "reports", `${name}.cjs`),
    bundle: true, platform: "node", format: "cjs", target: "node20",
    sourcemap: false, minify: false, logLevel: "warning",
  });
}
