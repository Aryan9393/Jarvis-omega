// Acceptance test: A.R.Y.A.N. runs its brain and tools with zero dashboard login and no paired device.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const data = fs.mkdtempSync(path.join(os.tmpdir(), "aryan-local-e2e-"));
const agent = path.join(root, "dist", "app", "agent.cjs");
const master = path.join(root, "dist", "master", "master.cjs");
const fakeCodex = path.join(root, "tests", "e2e", "fake-codex.mjs");
const env = { ...process.env, JARVIS_DATA_DIR: data, JARVIS_DEV: "1", JARVIS_DISABLE_BROWSER: "1", JARVIS_CODEX_BIN: fakeCodex, JARVIS_APP_DIR: path.dirname(agent) };
const run = (entry, ...args) => execFileSync(process.execPath, [entry, ...args], { env, encoding: "utf8", timeout: 15000 });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let daemon;
try {
  const workspace = path.join(data, "workspace");
  run(agent, "init", "--workspace", workspace, "--voice", "false");
  daemon = spawn(process.execPath, [agent, "--background"], { env, stdio: "ignore", detached: true });
  const until = Date.now() + 25000;
  let status;
  while (Date.now() < until) {
    try { status = JSON.parse(run(agent, "status")); break; } catch { await sleep(500); }
  }
  assert.ok(status, "local agent started");
  assert.equal(status.paired, false, "no cloud pairing required");
  assert.equal(status.codex, "ready", "local Codex is connected");
  const input = execFileSync(process.execPath, [master, "chat", "--stdin"], {
    env, input: "Research AI and save a report", encoding: "utf8", timeout: 15000,
  }).trim().split("\n").pop();
  const { id } = JSON.parse(input);
  assert.match(id, /^local-/);
  let task;
  const taskDeadline = Date.now() + 30000;
  while (Date.now() < taskDeadline) {
    const response = run(master, "local-status", id).trim().split("\n").pop();
    task = JSON.parse(response);
    if (["COMPLETED", "FAILED", "CANCELLED"].includes(task.status)) break;
    await sleep(450);
  }
  assert.equal(task.status, "COMPLETED", task.error);
  assert.match(task.result, /Report done/);
  assert.ok(fs.existsSync(path.join(data, "workspace", "Reports", "AI developments.md")));
  const finalStatus = JSON.parse(run(agent, "status"));
  assert.equal(finalStatus.paired, false, "task completed without any remote connection");
  console.log("✓ local-first acceptance: Codex + MCP + memory + files, no dashboard login");
} finally {
  try { run(agent, "stop"); } catch {}
  if (daemon?.pid) try { process.kill(-daemon.pid, "SIGTERM"); } catch {}
  fs.rmSync(data, { recursive: true, force: true });
}
