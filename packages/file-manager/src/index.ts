// File tools restricted to approved directories. Nothing is indexed or uploaded outside them.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

const SKIP = new Set(["node_modules", ".git", "$recycle.bin", "system volume information", "appdata", ".cache"]);

export interface FileHit { path: string; size: number; modified: number }

/** Find files whose name contains the query (case-insensitive, `*` wildcard supported) inside approved roots. */
export function searchFiles(query: string, roots: string[], opts: { limit?: number; maxVisited?: number } = {}): { hits: FileHit[]; truncated: boolean } {
  const limit = opts.limit ?? 50;
  const maxVisited = opts.maxVisited ?? 60_000;
  const q = query.toLowerCase().trim();
  if (!q) return { hits: [], truncated: false };
  const re = q.includes("*") ? new RegExp("^" + q.split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*") + "$", "i") : null;
  const hits: FileHit[] = [];
  let visited = 0;
  const stack = [...new Set(roots)].filter((r) => fs.existsSync(r));
  while (stack.length && hits.length < limit && visited < maxVisited) {
    const dir = stack.pop()!;
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      visited++;
      if (e.isSymbolicLink()) continue; // never follow links out of approved roots
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (!SKIP.has(e.name.toLowerCase()) && !e.name.startsWith(".")) stack.push(full);
        continue;
      }
      const name = e.name.toLowerCase();
      if (re ? re.test(name) : name.includes(q)) {
        try {
          const st = fs.statSync(full);
          hits.push({ path: full, size: st.size, modified: st.mtimeMs });
        } catch { /* vanished */ }
        if (hits.length >= limit) break;
      }
    }
  }
  return { hits, truncated: hits.length >= limit || visited >= maxVisited };
}

export function readTextFile(file: string, maxBytes = 200_000): { text: string; truncated: boolean } {
  const st = fs.statSync(file);
  if (!st.isFile()) throw new Error("Not a file");
  const fd = fs.openSync(file, "r");
  try {
    const len = Math.min(st.size, maxBytes);
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, 0);
    if (buf.includes(0)) throw new Error("This looks like a binary file; open it with the right application instead");
    return { text: buf.toString("utf8"), truncated: st.size > maxBytes };
  } finally {
    fs.closeSync(fd);
  }
}

export function listDir(dir: string, limit = 300) {
  return fs.readdirSync(dir, { withFileTypes: true }).slice(0, limit).map((e) => ({
    name: e.name, type: e.isDirectory() ? "dir" : "file",
  }));
}

const MAX_TRANSFER = 180 * 1024; // keep a single control-task result within D1 / request limits
export const MAX_STREAM_FILE = 16 * 1024 * 1024;
export const CHUNK_BYTES = 64 * 1024;

function safeUploadName(name: string): string {
  const safe = path.basename(name).replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").trim();
  if (!safe || safe === "." || safe === "..") throw new Error("Invalid upload filename");
  return safe.slice(0, 150);
}

/** Chunked dashboard transfers; each result stays below the control-plane size limit. */
export function readFileChunk(file: string, offset: number): { name: string; size: number; offset: number; base64: string } {
  const st = fs.statSync(file);
  if (!st.isFile()) throw new Error("Not a file");
  if (st.size > MAX_STREAM_FILE) throw new Error("File exceeds the 16 MB dashboard transfer limit");
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > st.size) throw new Error("Invalid chunk offset");
  const len = Math.min(CHUNK_BYTES, st.size - offset);
  const buffer = Buffer.alloc(len);
  const fd = fs.openSync(file, "r");
  try { if (len) fs.readSync(fd, buffer, 0, len, offset); }
  finally { fs.closeSync(fd); }
  return { name: path.basename(file), size: st.size, offset, base64: buffer.toString("base64") };
}

function pendingUploadPath(dir: string, transferId: string) {
  if (!/^[0-9a-f-]{32,64}$/i.test(transferId)) throw new Error("Invalid transfer ID");
  return path.join(dir, `.jarvis-upload-${transferId}.part`);
}

/** Append strictly in order; never accept an out-of-order or oversized transfer. */
export function writeFileChunk(dir: string, transferId: string, offset: number, base64: string): { received: number } {
  if (!Number.isSafeInteger(offset) || offset < 0) throw new Error("Invalid chunk offset");
  const data = Buffer.from(base64, "base64");
  if (data.length > CHUNK_BYTES || offset + data.length > MAX_STREAM_FILE) throw new Error("Upload exceeds transfer limits");
  fs.mkdirSync(dir, { recursive: true });
  const temp = pendingUploadPath(dir, transferId);
  if (offset === 0) {
    // Exclusive creation ensures a second request cannot silently reset an existing upload.
    fs.writeFileSync(temp, data, { flag: "wx" });
  } else {
    const current = fs.statSync(temp);
    if (!current.isFile() || current.size !== offset) throw new Error("Upload chunks arrived out of order");
    fs.appendFileSync(temp, data);
  }
  return { received: offset + data.length };
}

/** Commit only after the complete upload passes an integrity check. */
export function finishFileUpload(dir: string, name: string, transferId: string, expectedSize: number, sha256: string, overwrite = false) {
  const temp = pendingUploadPath(dir, transferId);
  const dest = path.join(dir, safeUploadName(name));
  if (!Number.isSafeInteger(expectedSize) || expectedSize < 0 || expectedSize > MAX_STREAM_FILE) throw new Error("Invalid upload size");
  if (!/^[a-f0-9]{64}$/i.test(sha256)) throw new Error("Invalid file checksum");
  if (!fs.existsSync(temp) && expectedSize === 0) fs.writeFileSync(temp, Buffer.alloc(0), { flag: "wx" });
  const st = fs.statSync(temp);
  if (!st.isFile() || st.size !== expectedSize) throw new Error("Upload is incomplete");
  const actualHash = createHash("sha256").update(fs.readFileSync(temp)).digest("hex");
  if (actualHash !== sha256.toLowerCase()) throw new Error("Upload checksum mismatch");
  if (!overwrite && fs.existsSync(dest)) throw new Error("File already exists; confirm overwrite to replace it");
  fs.copyFileSync(temp, dest, overwrite ? 0 : fs.constants.COPYFILE_EXCL);
  fs.rmSync(temp);
  return { path: dest, size: st.size, sha256: actualHash };
}

/** Read a file's raw bytes as base64 for download. Caps at MAX_TRANSFER. */
export function readFileBase64(file: string): { name: string; size: number; base64: string; truncated: boolean } {
  const st = fs.statSync(file);
  if (!st.isFile()) throw new Error("Not a file");
  if (st.size > MAX_TRANSFER) throw new Error(`File is ${(st.size / 1024).toFixed(0)} KB; downloads are limited to ${MAX_TRANSFER / 1024} KB in this version`);
  const buf = fs.readFileSync(file);
  return { name: path.basename(file), size: st.size, base64: buf.toString("base64"), truncated: false };
}

/** Write base64 bytes pushed from the dashboard into an approved directory. */
export function writeFileBase64(dir: string, name: string, base64: string): { path: string; size: number } {
  const safe = safeUploadName(name);
  const buf = Buffer.from(base64, "base64");
  if (buf.length > MAX_TRANSFER) throw new Error(`Uploads are limited to ${MAX_TRANSFER / 1024} KB in this version`);
  fs.mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, safe);
  fs.writeFileSync(dest, buf);
  return { path: dest, size: buf.length };
}

/** Delete a file or (recursively) a directory. Returns how many entries were removed. */
export function deletePath(target: string): { removed: number; isDir: boolean } {
  const st = fs.statSync(target);
  if (st.isDirectory()) {
    let count = 0;
    const walk = (d: string) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else count++; } };
    try { walk(target); } catch { /* best-effort count */ }
    fs.rmSync(target, { recursive: true, force: true });
    return { removed: count, isDir: true };
  }
  fs.rmSync(target, { force: true });
  return { removed: 1, isDir: false };
}

/** Count files under a path without deleting — used to decide if a delete needs confirmation. */
export function countEntries(target: string): number {
  try {
    const st = fs.statSync(target);
    if (!st.isDirectory()) return 1;
    let count = 0;
    const walk = (d: string) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else count++; if (count > 9999) return; } };
    walk(target);
    return count;
  } catch { return 0; }
}
