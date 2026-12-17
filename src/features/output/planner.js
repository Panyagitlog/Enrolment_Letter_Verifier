import { baseNameFor, allocateNames, folderForStatus } from "./fileNaming.js";
/** Folder and final file name of every document copy in a batch (pure). */
export function planDocumentNames(items, { organise, join }) {
  const prepared = items.map((it) => {
    const { base, kind } = baseNameFor(it.result, it.manualName);
    return { key: it.key, dir: folderForStatus(it.result.status, organise), base, ext: ".pdf", kind };
  });
  const names = allocateNames(prepared, join);
  return prepared.map((p, i) => ({ key: p.key, folder: p.dir, fileName: names[i].fileName, kind: p.kind, base: p.base }));
}
