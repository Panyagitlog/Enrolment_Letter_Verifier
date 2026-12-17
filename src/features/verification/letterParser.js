// Label-driven extraction of the required fields from enrolment-letter text lines (embedded text or OCR).
// Large horizontal gaps are encoded as 3+ spaces so table layouts ("Student Name     JOHN DOE") and rows
// holding two label/value pairs can be read. The parser never guesses: an unlabelled field stays empty.
import { FIELDS, LETTER_LABELS, STOP_LABELS } from "./fields.js";
import { findDateText } from "./dates.js";
import { collapseSpaces } from "./normalize.js";

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const labelPattern = (text) => esc(text).replace(/\\? /g, "\\s+");
const GENERIC_STOPS = ["Date", "Level", "Place", "Ref", "Batch", "Location", "Duration", "Address", "Company", "Sector"];

const LABEL_DEFS = [];
for (const f of FIELDS) for (const l of LETTER_LABELS[f.key]) LABEL_DEFS.push({ key: f.key, text: l.text, colon: !!l.colon });
for (const t of STOP_LABELS) LABEL_DEFS.push({ key: null, text: t, colon: GENERIC_STOPS.includes(t) });
LABEL_DEFS.sort((a, b) => b.text.length - a.text.length);

const SEP_COLON = "[:\\uff1a]";
const START_RES = LABEL_DEFS.map((d) => ({ ...d, re: new RegExp(`^(${labelPattern(d.text)})(?![A-Za-z0-9])\\s*(?:${SEP_COLON}|[-\\u2013\\u2014](?=\\s)${d.colon ? "(?!)" : ""}|(?=\\s|$)${d.colon ? "(?!)" : ""})?`, "i") }));
const MID_RES = LABEL_DEFS.map((d) => ({ ...d, re: new RegExp(`(^|\\s)(${labelPattern(d.text)})\\s*${SEP_COLON}`, "ig") }));

function labelAtStart(text) {
  const t = text.replace(/^[\s|•·*\-–—]+/, "");
  const lead = text.length - t.length;
  for (const d of START_RES) {
    const m = d.re.exec(t);
    if (!m) continue;
    if (d.colon && !new RegExp(`^${labelPattern(d.text)}\\s*${SEP_COLON}`, "i").test(t)) continue;
    return { key: d.key, label: d.text, end: lead + m[0].length };
  }
  return null;
}
function midLabels(text) {
  const hits = [];
  for (const d of MID_RES) {
    d.re.lastIndex = 0;
    let m;
    while ((m = d.re.exec(text))) {
      const start = m.index + m[1].length;
      if (start === 0) continue;
      hits.push({ key: d.key, label: d.text, start, end: m.index + m[0].length });
    }
  }
  return hits
    .sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start))
    .filter((h, i, arr) => !arr.some((o, j) => j !== i && o.start <= h.start && o.end >= h.end && o.end - o.start > h.end - h.start))
    .filter((h, i, arr) => i === 0 || h.start >= arr[i - 1].end);
}
function segmentsOf(text) {
  const segs = [];
  const re = /[^\t]+?(?=(?:\s{3,}|\t|$))/g;
  let m;
  while ((m = re.exec(text))) {
    if (!m[0].trim()) continue;
    const lead = m[0].length - m[0].trimStart().length;
    const body = m[0].trim();
    segs.push({ text: body, start: m.index + lead, end: m.index + lead + body.length });
  }
  return segs;
}
export function textToLines(text, source = "native", page = 1) {
  return String(text ?? "").replace(/\r\n?/g, "\n").split("\n").map((t) => ({ text: t.replace(/\s+$/, ""), spans: null, source, page }));
}
function confidenceOf(line, start, end) {
  if (!line.spans) return line.source === "ocr" ? null : 100;
  let min = null;
  for (const sp of line.spans) {
    if (sp.end <= start || sp.start >= end || sp.conf == null) continue;
    min = min === null ? sp.conf : Math.min(min, sp.conf);
  }
  return min;
}
const cleanLead = (s) => s.replace(/^[\s:：|•·*]+/, "").replace(/^[-–—]\s+/, "");
const cleanTail = (s) => s.replace(/[\s|]+$/, "");

function finishValue(kind, raw, notes) {
  const v = collapseSpaces(cleanTail(cleanLead(raw)));
  if (!v) return "";
  if (kind === "id") {
    const tokens = v.split(" ");
    let out = tokens[0];
    let used = 1;
    for (let i = 1; i < tokens.length && i < 4; i++) {
      const t = tokens[i];
      if (!/^[A-Za-z0-9\-/_.]+$/.test(t)) break;
      const hasDigit = /\d/.test(t);
      const accDigits = (out.match(/\d/g) || []).length;
      if (accDigits >= 4 || (!hasDigit && accDigits > 0) || (!hasDigit && !/^[A-Z]+$/.test(t))) break;
      out += t;
      used++;
    }
    if (used > 1) notes.push(`Enrolment number was split across ${used} parts and joined.`);
    return out.replace(/[.,;]+$/, "");
  }
  if (kind === "aadhaar") {
    const m = /(?:[0-9OIlSBZ]{4}[\s-]?){2}[0-9OIlSBZ]{4}/.exec(v);
    if (m) return m[0].trim();
    const loose = /^[0-9A-Za-z][0-9A-Za-z\s-]*/.exec(v);
    return loose ? loose[0].trim() : v;
  }
  if (kind === "date") return findDateText(v) ?? v.split(/\s{2,}/)[0];
  return v.replace(/[,;]+$/, "").trim();
}
const CONNECTOR_END = /(?:\band|&|-|,|\bof|\bin|\bfor|\bto|\bwith|\bat)$/i;
function continuationOk(kind, current, nextText) {
  const t = nextText.trim();
  if (!t || t.length > 70) return false;
  if (/:/.test(t) || /\s{3,}/.test(t) || labelAtStart(t)) return false;
  const words = t.split(/\s+/);
  if (kind === "text-name") {
    return /^[\p{L}.'’-]+(?: [\p{L}.'’-]+)*$/u.test(t) && words.length <= 4 && !/\d/.test(t) && !/[.]$/.test(t) && /^[\p{Lu}]/u.test(t) && (t === t.toUpperCase() ? current === current.toUpperCase() : true);
  }
  if (kind === "text-program") {
    if (words.length > 10) return false;
    if (/[.]$/.test(t) && words.length > 3) return false;
    if (CONNECTOR_END.test(current) || t.startsWith("(")) return true;
    const capWords = words.filter((w) => /^[\p{Lu}\d(&]/u.test(w)).length;
    return capWords / words.length >= 0.6 && !/^(this|the|we|dear|please|kindly|you|your|it)\b/i.test(t);
  }
  return false;
}

/** @returns {{fields: Record<string, any>, labelsFound: number}} */
export function parseLetter(lines) {
  const cands = Object.fromEntries(FIELDS.map((f) => [f.key, []]));
  let labelsFound = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const segs = segmentsOf(line.text);
    for (let si = 0; si < segs.length; si++) {
      const seg = segs[si];
      const hits = [];
      const startHit = labelAtStart(seg.text);
      if (startHit) hits.push({ key: startHit.key, label: startHit.label, start: 0, end: startHit.end });
      const floor = startHit ? startHit.end : 0;
      for (const h of midLabels(seg.text)) if (h.start >= floor) hits.push(h);
      hits.sort((a, b) => a.start - b.start);
      for (let hi = 0; hi < hits.length; hi++) {
        const hit = hits[hi];
        labelsFound++;
        if (!hit.key) continue;
        const kind = FIELDS.find((f) => f.key === hit.key).kind;
        const nextHit = hits[hi + 1];
        const regionEnd = nextHit ? nextHit.start : seg.text.length;
        let raw = seg.text.slice(hit.end, regionEnd);
        let via = "same-line", lineIdx = i, absStart = seg.start + hit.end, absEnd = seg.start + regionEnd;
        if (!collapseSpaces(cleanLead(raw))) {
          const nextSeg = segs[si + 1];
          if (nextSeg && !labelAtStart(nextSeg.text) && !nextHit) {
            raw = nextSeg.text; absStart = nextSeg.start; absEnd = nextSeg.end; via = "next-column";
          } else {
            let j = i + 1;
            while (j < lines.length && !lines[j].text.trim()) j++;
            if (j < lines.length && j - i <= 2) {
              const nSegs = segmentsOf(lines[j].text);
              if (nSegs.length && !labelAtStart(nSegs[0].text)) { raw = nSegs[0].text; lineIdx = j; absStart = nSegs[0].start; absEnd = nSegs[0].end; via = "next-line"; }
              else raw = "";
            } else raw = "";
          }
        }
        const notes = [];
        let value = finishValue(kind, raw, notes);
        if (!value) continue;
        let conf = confidenceOf(lines[lineIdx], absStart, absEnd);
        const ckind = hit.key === "studentName" ? "text-name" : hit.key === "programName" ? "text-program" : null;
        if (ckind) {
          let k = lineIdx + 1, extra = 0;
          while (extra < 2 && k < lines.length) {
            if (!lines[k].text.trim() || !continuationOk(ckind, value, lines[k].text)) break;
            const addSeg = segmentsOf(lines[k].text)[0];
            value = `${value} ${collapseSpaces(addSeg.text)}`;
            const c2 = confidenceOf(lines[k], addSeg.start, addSeg.end);
            if (c2 != null) conf = conf == null ? c2 : Math.min(conf, c2);
            notes.push("Value continued on the next line and was joined.");
            k++; extra++;
          }
        }
        cands[hit.key].push({ value, confidence: conf, page: line.page ?? 1, source: line.source ?? "native", label: hit.label, via, notes });
      }
    }
  }
  const fields = {};
  for (const f of FIELDS) {
    const list = cands[f.key];
    const p = list[0] ?? null;
    fields[f.key] = { value: p?.value ?? "", source: p?.source ?? null, confidence: p?.confidence ?? null, page: p?.page ?? null, label: p?.label ?? null, notes: p?.notes ?? [], candidates: list, found: !!p };
  }
  return { fields, labelsFound };
}
