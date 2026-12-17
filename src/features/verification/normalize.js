// Normalisation helpers: remove only harmless formatting differences, never "fix" content.
export const collapseSpaces = (s) => String(s ?? "").replace(/[\s\u00a0\u2000-\u200b\u3000]+/g, " ").trim();
const DASHES = /[‐-―−]/g;
const SINGLE_QUOTES = /[‘’‛ʼ`´]/g;
const DOUBLE_QUOTES = /[“”„]/g;

export const normHeader = (s) => String(s ?? "").normalize("NFKC").toLowerCase().replace(/[^a-z0-9]/g, "");
export function normText(s) {
  return collapseSpaces(String(s ?? "").normalize("NFKC").replace(DASHES, "-").replace(SINGLE_QUOTES, "'").replace(DOUBLE_QUOTES, '"')).toLowerCase();
}
export function normId(s) {
  return String(s ?? "").normalize("NFKC").replace(DASHES, "-").replace(/[\s\u00a0\u200b]+/g, "").toUpperCase();
}
export function normAadhaar(s) {
  const v = String(s ?? "").normalize("NFKC").trim();
  if (/^[\d\s-]*$/.test(v)) return v.replace(/[\s-]/g, "");
  return v.replace(/[\s-]/g, "").toUpperCase();
}
export const CONFUSABLE_TO_DIGIT = { O: "0", Q: "0", D: "0", I: "1", L: "1", Z: "2", S: "5", B: "8", G: "6" };

/** Alternative readings of an identifier with look-alike characters swapped (0/O, 1/I/L, 5/S, 8/B, 2/Z). Capped. */
export function confusableVariants(value, max = 64) {
  const v = normId(value);
  const swaps = { 0: ["O"], O: ["0"], 1: ["I", "L"], I: ["1"], L: ["1"], 5: ["S"], S: ["5"], 8: ["B"], B: ["8"], 2: ["Z"], Z: ["2"] };
  let variants = [v];
  for (let i = 0; i < v.length; i++) {
    const options = swaps[v[i]];
    if (!options) continue;
    const next = [];
    for (const base of variants) {
      next.push(base);
      for (const o of options) next.push(base.slice(0, i) + o + base.slice(i + 1));
    }
    variants = next.length > max * 4 ? next.slice(0, max * 4) : next;
  }
  return [...new Set(variants)].filter((x) => x !== v).slice(0, max);
}
export function suggestDigits(value) {
  return String(value ?? "").toUpperCase().replace(/[\s-]/g, "").replace(/[OQDILZSBG]/g, (c) => CONFUSABLE_TO_DIGIT[c]);
}
