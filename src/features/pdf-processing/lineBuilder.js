// Turns positioned words (PDF.js or OCR) into reading-order lines, remembering which character range came from
// which word (per-field OCR confidence). Large horizontal gaps are written as three spaces ("column gap").
export function groupBoxesIntoLines(boxes, meta) {
  const items = boxes.map((b) => ({ ...b, text: String(b.text ?? "").replace(/\s+/g, " ").trim() })).filter((b) => b.text !== "" && Number.isFinite(b.x0) && Number.isFinite(b.y));
  items.sort((a, b) => a.y - b.y || a.x0 - b.x0);
  const rows = [];
  for (const it of items) {
    const row = rows.length ? rows[rows.length - 1] : null;
    const tol = Math.max(2, 0.5 * Math.min(it.h || 10, row?.h || 10));
    if (row && Math.abs(it.y - row.y) <= tol) {
      row.items.push(it);
      row.y = (row.y * (row.items.length - 1) + it.y) / row.items.length;
      row.h = Math.max(row.h, it.h || 0);
    } else rows.push({ y: it.y, h: it.h || 10, items: [it] });
  }
  return rows.map((row) => {
    row.items.sort((a, b) => a.x0 - b.x0);
    let text = "";
    const spans = [];
    let prev = null;
    for (const it of row.items) {
      if (prev) {
        const gap = it.x0 - prev.x1, h = Math.max(row.h, 1);
        if (gap > 1.6 * h) text += "   ";
        else if (gap > 0.12 * h) text += " ";
      }
      const start = text.length;
      text += it.text;
      spans.push({ start, end: text.length, conf: it.conf });
      prev = it;
    }
    return { text, spans, source: meta.source, page: meta.page, y: row.y };
  });
}
/** PDF.js text items -> boxes (top-down coordinates). */
export function boxesFromPdfJsItems(items) {
  const boxes = [];
  for (const it of items) {
    if (typeof it.str !== "string" || !it.str.trim() || !it.transform) continue;
    const e = it.transform[4], f = it.transform[5];
    const h = Math.hypot(it.transform[2], it.transform[3]) || it.height || 10;
    const width = it.width ?? Math.abs(it.transform[0]) * it.str.length * 0.5;
    boxes.push({ text: it.str, x0: e, x1: e + width, y: -(f + 0.3 * h), h: Math.abs(h), conf: null });
  }
  return boxes;
}
/** Tesseract words -> boxes. */
export function boxesFromOcrWords(words) {
  return (words ?? []).filter((w) => w?.text && w.bbox).map((w) => ({ text: w.text, x0: w.bbox.x0, x1: w.bbox.x1, y: (w.bbox.y0 + w.bbox.y1) / 2, h: w.bbox.y1 - w.bbox.y0, conf: typeof w.confidence === "number" ? w.confidence : null }));
}
