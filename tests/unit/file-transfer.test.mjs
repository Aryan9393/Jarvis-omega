import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { build } from "esbuild";
async function loadSource(entry) {
  const output = await build({ entryPoints: [new URL(entry, import.meta.url).pathname], bundle: true, platform: "node", format: "esm", write: false });
  return import(`data:text/javascript;base64,${Buffer.from(output.outputFiles[0].contents).toString("base64")}`);
}
const { CHUNK_BYTES, finishFileUpload, readFileChunk, writeFileChunk } = await loadSource("../../packages/file-manager/src/index.ts");
const { defaultPolicy, effectivePermissions, isPathAllowed } = await loadSource("../../packages/permissions/src/index.ts");

test("chunk upload and download preserve bytes with a checksum", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jarvis-transfer-test-"));
  try {
    const content = Buffer.alloc(CHUNK_BYTES + 91_000, 0xa3);
    const transferId = randomUUID();
    for (let offset = 0; offset < content.length; offset += CHUNK_BYTES) {
      const slice = content.subarray(offset, offset + CHUNK_BYTES);
      const r = writeFileChunk(dir, transferId, offset, slice.toString("base64"));
      assert.equal(r.received, Math.min(offset + slice.length, content.length));
    }
    const sha = createHash("sha256").update(content).digest("hex");
    const result = finishFileUpload(dir, "report.bin", transferId, content.length, sha);
    assert.equal(result.size, content.length);
    const reconstructed = [];
    for (let offset = 0; offset < content.length; offset += CHUNK_BYTES) {
      reconstructed.push(Buffer.from(readFileChunk(result.path, offset).base64, "base64"));
    }
    assert.deepEqual(Buffer.concat(reconstructed), content);
    assert.throws(() => finishFileUpload(dir, "report.bin", randomUUID(), 0, createHash("sha256").update("").digest("hex")), /already exists/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("upload rejects a bad checksum, duplicate destination, and out-of-order chunks", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jarvis-invalid-test-"));
  try {
    const id = randomUUID();
    assert.throws(() => writeFileChunk(dir, id, 3, Buffer.from("bad").toString("base64")));
    writeFileChunk(dir, id, 0, Buffer.from("good").toString("base64"));
    assert.throws(() => finishFileUpload(dir, "file.txt", id, 4, "0".repeat(64)), /checksum/);
    assert.throws(() => finishFileUpload(dir, "..", id, 4, createHash("sha256").update("good").digest("hex")), /Invalid upload filename/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("approved workspace cannot be escaped through symlinks", () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "jarvis-policy-test-"));
  try {
    const inside = path.join(base, "approved");
    const outside = path.join(base, "outside");
    fs.mkdirSync(inside); fs.mkdirSync(outside);
    fs.symlinkSync(outside, path.join(inside, "shortcut"), "dir");
    const local = defaultPolicy(os.homedir());
    local.workspaceDir = inside; local.approvedDirs = [inside];
    const perms = effectivePermissions(null, local);
    assert.equal(isPathAllowed(path.join(inside, "report.txt"), perms), true);
    assert.equal(isPathAllowed(path.join(inside, "shortcut", "private.txt"), perms), false);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});
