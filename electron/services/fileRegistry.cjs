// Files chosen through native dialogs (or dropped) are registered and referred to by opaque id. The renderer never
// sends a path that main will read: it sends ids.
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const MAX_PDF_BYTES = 150 * 1024 * 1024, MAX_EXCEL_BYTES = 60 * 1024 * 1024;
function createRegistry() {
  const byId = new Map(), byPath = new Map(), written = new Set();
  async function register(p, kind) {
    const full = path.normalize(p);
    const ext = path.extname(full).toLowerCase();
    if (kind === "pdf" && ext !== ".pdf") return null;
    if (kind === "excel" && ![".xlsx", ".xls", ".csv", ".xlsm"].includes(ext)) return null;
    let st;
    try { st = await fsp.stat(full); } catch { return null; }
    if (!st.isFile()) return null;
    const key = `${kind}:${process.platform === "win32" ? full.toLowerCase() : full}`;
    let id = byPath.get(key);
    if (!id) { id = crypto.randomUUID(); byPath.set(key, id); byId.set(id, { id, path: full, kind, name: path.basename(full) }); }
    return { id, name: path.basename(full), dir: path.dirname(full), size: st.size, kind };
  }
  return {
    register, get: (id) => byId.get(id) ?? null,
    async readBytes(id, kind) {
      const f = byId.get(id);
      if (!f || f.kind !== kind) throw new Error("That file is no longer available. Please add it again.");
      const st = await fsp.stat(f.path);
      const limit = kind === "pdf" ? MAX_PDF_BYTES : MAX_EXCEL_BYTES;
      if (st.size > limit) throw new Error(`The file is larger than the ${Math.round(limit / 1048576)} MB limit.`);
      return fsp.readFile(f.path);
    },
    async listPdfsInFolder(dir, recursive) {
      const out = [];
      async function walk(d, depth) {
        let entries;
        try { entries = await fsp.readdir(d, { withFileTypes: true }); } catch { return; }
        for (const e of entries) {
          const full = path.join(d, e.name);
          if (e.isFile() && e.name.toLowerCase().endsWith(".pdf")) out.push(full);
          else if (recursive && e.isDirectory() && depth < 4 && !e.name.startsWith(".")) await walk(full, depth + 1);
        }
      }
      await walk(dir, 0);
      out.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      return out.slice(0, 5000);
    },
    markWritten: (p) => written.add(path.normalize(p)), wasWritten: (p) => written.has(path.normalize(p)), exists: (p) => fs.existsSync(p),
  };
}
module.exports = { createRegistry };
