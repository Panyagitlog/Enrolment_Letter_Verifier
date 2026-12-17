// Writes fictional Excel/CSV master workbooks for tests.
import * as XLSX from "xlsx";
const toSheetRows = (rows) => rows.map((r) => r);
export function buildMasterWorkbook(records, { headers = ["Enrolment Number", "Student Name", "Aadhaar Number", "Program Name", "Commencement", "Expected Completion"], title } = {}) {
  const head = title ? [[title], []] : [];
  const rows = [...head, headers, ...records.map((r) => [r.enrolmentNumber, r.studentName, r.aadhaarNumber, r.programName, r.commencement, r.expectedCompletion])];
  const ws = XLSX.utils.aoa_to_sheet(toSheetRows(rows), { cellDates: false });
  // enrolment and Aadhaar columns are formatted as Text so leading zeros survive
  for (let r = head.length + 1; r < rows.length; r++) {
    for (const c of [0, 2]) { const ref = XLSX.utils.encode_cell({ r, c }); if (ws[ref]) { ws[ref].t = "s"; ws[ref].v = String(ws[ref].v); ws[ref].z = "@"; } }
  }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Students");
  return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
}
export function buildCsv(records) {
  const lines = ["Enrolment Number,Student Name,Aadhaar Number,Program Name,Commencement,Expected Completion", ...records.map((r) => [r.enrolmentNumber, `"${r.studentName}"`, r.aadhaarNumber, `"${r.programName}"`, r.commencement, r.expectedCompletion].join(","))];
  return new TextEncoder().encode(lines.join("\n"));
}
