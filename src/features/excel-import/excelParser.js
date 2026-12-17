// Reads the Excel/CSV master file (main process and tests). Identifiers are ALWAYS strings (cell text, never a float);
// date cells become ISO dates from the serial number; headings are matched through aliases; the best sheet/header row is detected.
import * as XLSX from "xlsx";
import { FIELDS, EXCEL_HEADER_ALIASES } from "../verification/fields.js";
import { normHeader, normId, collapseSpaces } from "../verification/normalize.js";
import { buildMasterIndex } from "../verification/engine.js";
import { toIso, isRealDate } from "../verification/dates.js";

const ALIAS_SETS = Object.fromEntries(FIELDS.map((f) => [f.key, new Set(EXCEL_HEADER_ALIASES[f.key].map(normHeader))]));
const DEFAULT_REQUIRED = ["enrolmentNumber", "studentName", "aadhaarNumber"];

export class ExcelImportError extends Error {
  constructor(message, code = "EXCEL_INVALID", details = {}) { super(message); this.name = "ExcelImportError"; this.code = code; this.details = details; }
}
const dmy = (d, m, y) => `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`;

function cellToText(cell, key) {
  if (!cell || cell.v === undefined || cell.v === null) return { text: "" };
  const kind = FIELDS.find((f) => f.key === key)?.kind;
  const ssf = XLSX && XLSX.SSF;
  if (cell.t === "n") {
    if (kind === "date") {
      const dateFmt = !!(ssf && cell.z && typeof ssf.is_date === "function" && ssf.is_date(cell.z));
      if (dateFmt || (Number.isFinite(cell.v) && cell.v > 20000 && cell.v < 80000)) {
        let p = ssf && typeof ssf.parse_date_code === "function" ? ssf.parse_date_code(cell.v) : null;
        if (!p) {
          const base = new Date(Date.UTC(1899, 11, 30));
          const converted = new Date(base.getTime() + Number(cell.v) * 86400000);
          p = { y: converted.getUTCFullYear(), m: converted.getUTCMonth() + 1, d: converted.getUTCDate() };
        }
        if (p && isRealDate(p.y, p.m, p.d)) return { text: dmy(p.d, p.m, p.y), iso: toIso(p.y, p.m, p.d) };
      }
    }
    return { text: cell.w != null ? String(cell.w).trim() : String(cell.v), numeric: true };
  }
  if (cell.t === "d" && cell.v instanceof Date) {
    const d = cell.v;
    return { text: dmy(d.getUTCDate(), d.getUTCMonth() + 1, d.getUTCFullYear()), iso: toIso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()) };
  }
  if (cell.t === "b") return { text: cell.v ? "TRUE" : "FALSE" };
  if (cell.t === "e") return { text: "" };
  return { text: collapseSpaces(String(cell.v)) };
}
function readSheetRows(ws) {
  if (!ws["!ref"]) return [];
  const range = XLSX.utils.decode_range(ws["!ref"]);
  const rows = [];
  for (let r = range.s.r; r <= range.e.r; r++) {
    const cells = [];
    for (let c = range.s.c; c <= range.e.c; c++) cells.push(ws[XLSX.utils.encode_cell({ r, c })]);
    rows.push(cells);
  }
  return rows;
}
function detectHeader(rows) {
  let best = null;
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    const cols = {};
    rows[i].forEach((cell, c) => {
      const h = normHeader(cell?.w ?? cell?.v ?? "");
      if (!h) return;
      for (const f of FIELDS) if (cols[f.key] === undefined && ALIAS_SETS[f.key].has(h)) cols[f.key] = c;
    });
    const n = Object.keys(cols).length;
    if (n >= 2 && (!best || n > best.n)) best = { rowIndex: i, cols, n };
    if (n === FIELDS.length) break;
  }
  return best;
}

export function parseExcelBuffer(buffer, fileName = "master.xlsx", { requiredKeys = DEFAULT_REQUIRED } = {}) {
  let wb;
  try {
    wb = XLSX.read(buffer, { type: "buffer", cellDates: false, cellText: true, cellNF: true, raw: /\.csv$/i.test(fileName) });
  } catch (e) {
    throw new ExcelImportError(`The file could not be opened as a spreadsheet (${e.message}). It may be corrupted or password-protected.`, "EXCEL_UNREADABLE");
  }
  if (!wb.SheetNames.length) throw new ExcelImportError("The workbook contains no worksheets. Open the file, save it as a clean .xlsx or .csv, and try again.", "EXCEL_EMPTY");
  let chosen = null;
  const seenHeaders = [];
  for (const name of wb.SheetNames) {
    const rows = readSheetRows(wb.Sheets[name]);
    const hdr = detectHeader(rows);
    if (rows[0]) seenHeaders.push(...rows[0].map((c) => String(c?.w ?? c?.v ?? "").trim()).filter(Boolean));
    if (hdr && (!chosen || hdr.n > chosen.hdr.n)) chosen = { name, rows, hdr };
  }
  if (!chosen) throw new ExcelImportError("No valid master-sheet header was found. Use these columns: Enrolment Number, Student Name and Aadhaar Number. Save the file as a clean .xlsx or .csv and try again.", "EXCEL_NO_HEADERS", { foundHeaders: [...new Set(seenHeaders)].slice(0, 30) });

  const { rows, hdr, name } = chosen;
  if (!rows || !hdr || !Array.isArray(rows)) {
    throw new ExcelImportError("The spreadsheet structure could not be read. Save it as a clean .xlsx or .csv file and try again.", "EXCEL_INVALID");
  }
  const columns = {}, missingColumns = [], optionalMissing = [];
  for (const f of FIELDS) {
    if (hdr.cols[f.key] === undefined) (requiredKeys.includes(f.key) ? missingColumns : optionalMissing).push(f.key);
    else columns[f.key] = hdr.cols[f.key];
  }
  const knownCols = new Set(Object.values(columns));
  const unrecognisedHeaders = rows[hdr.rowIndex].map((c, i) => ({ i, h: String(c?.w ?? c?.v ?? "").trim() })).filter((x) => x.h && !knownCols.has(x.i)).map((x) => x.h);

  const records = [], warnings = [];
  for (let r = hdr.rowIndex + 1; r < rows.length; r++) {
    const values = {}, isoDates = {}, notes = [];
    let any = false;
    for (const f of FIELDS) {
      const c = columns[f.key];
      if (c === undefined) { values[f.key] = ""; continue; }
      const t = cellToText(rows[r][c], f.key);
      values[f.key] = t.text ?? "";
      if (t.iso) isoDates[f.key] = t.iso;
      if (t.numeric && f.kind === "id") notes.push(`${f.label} is stored as a number in Excel; format the column as Text.`);
      if (values[f.key]) any = true;
    }
    if (!any) continue;
    values.enrolmentNumber = String(values.enrolmentNumber).trim();
    records.push({ row: r + 1, values, isoDates, notes });
    if (!normId(values.enrolmentNumber)) warnings.push(`Row ${r + 1} has data but no enrolment number and can never be matched.`);
  }
  const index = buildMasterIndex(records);
  return {
    fileName, sheetName: name, headerRow: hdr.rowIndex + 1, columns, missingColumns, optionalMissing, unrecognisedHeaders, records,
    recordCount: records.length, duplicates: index.duplicates, duplicateCount: index.duplicates.length, warnings,
    valid: missingColumns.length === 0 && records.length > 0,
  };
}
