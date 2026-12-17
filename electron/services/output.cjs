// Copies document PDFs and writes reports into the chosen output folder. Never touches originals; never overwrites silently.
const fsp = require("node:fs/promises");
const fs = require("node:fs");
const path = require("node:path");
const { loadFeature } = require("../esm.cjs");

const stamp = (d = new Date()) => { const p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`; };

async function withOutputNames(entries, organise) {
  const { planDocumentNames } = await loadFeature("output/planner.js");
  const plan = planDocumentNames(entries.map((e) => ({ key: e.result.id, result: e.result, manualName: e.manualName })), { organise, join: (a, b) => path.join(a, b) });
  const byKey = new Map(plan.map((p) => [p.key, p]));
  return entries.map((e) => { const p = byKey.get(e.result.id); return { ...e.result, outputFileName: p ? path.posix.join(p.folder || "", p.fileName) : "" }; });
}
async function buildReports(kind, { results, excelName, includeFullAadhaar, generatedAt = new Date(), onlyExceptions = false }) {
  const { STATUS } = await loadFeature("verification/fields.js");
  const list = onlyExceptions ? results.filter((r) => r.status !== STATUS.VERIFIED) : results;
  if (kind === "pdf") { const { buildSummaryPdf } = await loadFeature("reports/pdfReport.js"); return Buffer.from(buildSummaryPdf({ results: list, excelName, generatedAt })); }
  const { buildExcelReport } = await loadFeature("reports/excelReport.js");
  return Buffer.from(await buildExcelReport({ results: list, excelName, generatedAt, includeFullAadhaar }));
}
async function freeName(dir, base, ext, reserved) {
  let n = 1, name = `${base}${ext}`;
  while (reserved.has(path.join(dir, name).toLowerCase()) || fs.existsSync(path.join(dir, name))) { n++; name = `${base}_${String(n).padStart(2, "0")}${ext}`; }
  reserved.add(path.join(dir, name).toLowerCase());
  return name;
}
/** conflictMode: 'ask' | 'overwrite' | 'keepBoth' | 'skip' */
async function saveOutputs({ registry, entries, outputDir, organise, conflictMode, saveDocuments, individualReports, batchFormats, excelName, includeFullAadhaar }) {
  const { planDocumentNames } = await loadFeature("output/planner.js");
  const { buildDocumentPdf } = await loadFeature("reports/pdfReport.js");
  const { baseNameFor, allocateNames } = await loadFeature("output/fileNaming.js");
  const plan = planDocumentNames(entries.map((e) => ({ key: e.id, result: e.result, manualName: e.manualName })), { organise, join: (a, b) => path.join(a, b) });
  const jobs = [];
  for (const e of entries) {
    const p = plan.find((x) => x.key === e.id);
    const src = registry.get(e.id)?.path;
    if (saveDocuments && src) jobs.push({ type: "doc", id: e.id, src, dir: path.join(outputDir, p.folder), fileName: p.fileName, entry: e });
  }
  if (individualReports) {
    const names = allocateNames(entries.map((e) => ({ key: e.id, dir: "", base: baseNameFor(e.result, e.manualName).base, ext: ".pdf" })), path.join);
    entries.forEach((e, i) => jobs.push({ type: "report", id: e.id, dir: path.join(outputDir, "Reports"), fileName: names[i].fileName, entry: e }));
  }
  const ts = stamp();
  if (batchFormats?.pdf) jobs.push({ type: "batch", format: "pdf", dir: path.join(outputDir, "Reports"), fileName: `Enrolment_Verification_Summary_${ts}.pdf` });
  if (batchFormats?.xlsx) jobs.push({ type: "batch", format: "xlsx", dir: path.join(outputDir, "Reports"), fileName: `Enrolment_Verification_Details_${ts}.xlsx` });

  const conflicts = [];
  for (const j of jobs) {
    const dest = path.join(j.dir, j.fileName);
    const isSource = j.type === "doc" && path.normalize(j.src).toLowerCase() === dest.toLowerCase();
    if (isSource) j.sourceCollision = true;
    if (fs.existsSync(dest) || isSource) conflicts.push({ fileName: j.fileName, folder: path.relative(outputDir, j.dir) || ".", isSource });
  }
  if (conflicts.length && conflictMode === "ask") return { needsConfirmation: true, conflicts, outputDir };

  const reserved = new Set();
  const outcome = { copied: 0, reports: 0, skipped: 0, errors: [], files: [], outputDir };
  await fsp.mkdir(outputDir, { recursive: true });
  const namedResults = await withOutputNames(entries.map((e) => ({ result: e.result, manualName: e.manualName })), organise);
  const reportCtx = { results: namedResults, excelName, includeFullAadhaar };
  for (const j of jobs) {
    try {
      await fsp.mkdir(j.dir, { recursive: true });
      let dest = path.join(j.dir, j.fileName);
      if (fs.existsSync(dest) || j.sourceCollision) {
        if (j.sourceCollision || conflictMode === "keepBoth") { const ext = path.extname(j.fileName); j.fileName = await freeName(j.dir, path.basename(j.fileName, ext), ext, reserved); dest = path.join(j.dir, j.fileName); }
        else if (conflictMode === "skip") { outcome.skipped++; continue; }
      } else reserved.add(dest.toLowerCase());
      if (j.type === "doc") { await fsp.copyFile(j.src, dest); outcome.copied++; }
      else if (j.type === "report") {
        const named = namedResults.find((r) => r.id === j.entry.result.id);
        await fsp.writeFile(dest, Buffer.from(buildDocumentPdf({ result: j.entry.result, excelName, outputFileName: named?.outputFileName?.split("/").pop() ?? "" })));
        outcome.reports++;
      } else { await fsp.writeFile(dest, await buildReports(j.format, reportCtx)); outcome.reports++; }
      registry.markWritten(dest);
      outcome.files.push({ id: j.id ?? null, type: j.type, path: dest });
    } catch (e) { outcome.errors.push({ id: j.id ?? null, file: j.fileName, message: e.message }); }
  }
  return outcome;
}
module.exports = { saveOutputs, withOutputNames, buildReports, stamp };
