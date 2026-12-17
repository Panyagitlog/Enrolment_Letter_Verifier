// Date parsing to ISO (YYYY-MM-DD). Impossible dates are rejected; numeric dates readable two ways are flagged ambiguous.
const MONTHS = { jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12 };
export const MIN_YEAR = 1990;
export const MAX_YEAR = 2100;
const pad = (n) => String(n).padStart(2, "0");
export const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
export const isRealDate = (y, m, d) => Number.isInteger(y) && Number.isInteger(m) && Number.isInteger(d) && m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
export const toIso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
export function isoToDisplay(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso || "";
}
function build(y, m, d, extra = {}) {
  if (y < 100) return { error: "Two-digit years are not accepted; the date needs a four-digit year." };
  if (!isRealDate(y, m, d)) return { error: `"${pad(d)}/${pad(m)}/${y}" is not a real calendar date.` };
  if (y < MIN_YEAR || y > MAX_YEAR) return { error: `Year ${y} is outside the plausible range ${MIN_YEAR}–${MAX_YEAR}.` };
  return { iso: toIso(y, m, d), ambiguous: false, ...extra };
}
/** @returns {{iso?:string, ambiguous?:boolean, alt?:string, error?:string, format?:string}} */
export function parseDate(input, opts = {}) {
  const order = opts.order === "MDY" ? "MDY" : "DMY";
  const s = String(input ?? "").normalize("NFKC").replace(/[\u00a0\s]+/g, " ").trim().replace(/[.,;]+$/, "");
  if (!s) return { error: "empty" };
  let m = /^(\d{4})[./-](\d{1,2})[./-](\d{1,2})$/.exec(s);
  if (m) return { ...build(+m[1], +m[2], +m[3]), format: "ISO" };
  m = /^(\d{1,2})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{4})$/.exec(s) || /^(\d{1,2}) (\d{1,2}) (\d{4})$/.exec(s);
  if (m) {
    const a = +m[1], b = +m[2], y = +m[3];
    const [d, mo, altD, altMo] = order === "DMY" ? [a, b, b, a] : [b, a, a, b];
    const r = build(y, mo, d, { format: order });
    if (r.iso && a <= 12 && b <= 12 && a !== b) {
      const alt = build(y, altMo, altD);
      if (alt.iso) return { ...r, ambiguous: true, alt: alt.iso };
    }
    return r;
  }
  m = /^(\d{1,2})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{2})$/.exec(s);
  if (m) return { error: "Two-digit years are not accepted; the date needs a four-digit year." };
  m = /^(\d{1,2})(?:st|nd|rd|th)?[ ./-]+([A-Za-z]{3,9})\.?[ ./,-]+(\d{4})$/.exec(s);
  if (m && MONTHS[m[2].toLowerCase()]) return { ...build(+m[3], MONTHS[m[2].toLowerCase()], +m[1]), format: "D Mon YYYY" };
  m = /^([A-Za-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})$/.exec(s);
  if (m && MONTHS[m[1].toLowerCase()]) return { ...build(+m[3], MONTHS[m[1].toLowerCase()], +m[2]), format: "Mon D, YYYY" };
  return { error: `"${s}" is not a recognised date format.` };
}
const DATE_PATTERNS = [/\b\d{4}[./-]\d{1,2}[./-]\d{1,2}\b/, /\b\d{1,2}\s*[./-]\s*\d{1,2}\s*[./-]\s*\d{2,4}\b/, /\b\d{1,2}(?:st|nd|rd|th)?[ ./-]+[A-Za-z]{3,9}\.?[ ./,-]+\d{4}\b/, /\b[A-Za-z]{3,9}\.? \d{1,2}(?:st|nd|rd|th)?,? \d{4}\b/];
export function findDateText(text) {
  const t = String(text ?? "");
  let best = null;
  for (const re of DATE_PATTERNS) {
    const m = re.exec(t);
    if (m && (best === null || m.index < best.index)) best = { text: m[0], index: m.index };
  }
  return best ? best.text.replace(/\s*([./-])\s*/g, "$1") : null;
}
/** Suggest (never apply) a reading where look-alike letters sit among digits. */
export function suggestDateFix(raw) {
  const s = String(raw ?? "");
  const fixed = s
    .replace(/(?<=[\d./-])[OoQ](?=[\d./-]|$)|^[OoQ](?=[\d./-])/g, "0")
    .replace(/(?<=[\d./-])[Il|](?=[\d./-]|$)|^[Il|](?=[\d./-])/g, "1")
    .replace(/(?<=[\d./-])S(?=[\d./-]|$)/g, "5")
    .replace(/(?<=[\d./-])B(?=[\d./-]|$)/g, "8");
  return fixed !== s && parseDate(fixed).iso ? fixed : null;
}
