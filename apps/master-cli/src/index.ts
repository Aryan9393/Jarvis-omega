/** JARVIS Master — authenticated central-dashboard CLI, no PC-side Codex login. */
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { stdin, stdout, stderr } from "node:process";
import { protectSecret, unprotectSecret } from "../../../packages/credential-vault/src/index";
import { ipcCall } from "../../windows-agent/src/core/ipc";

const MASTER_DIR = path.join(process.env.APPDATA || path.join(os.homedir(), ".config"), "JARVIS");
const SESSION_FILE = path.join(MASTER_DIR, "master-session.dpapi");
const CONFIG_FILE = path.join(MASTER_DIR, "master-config.json");
function savedUrl(): string {
  try { return String(JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8")).apiBaseUrl || ""); }
  catch { return ""; }
}
function pairedAgentUrl(): string {
  try { return String(JSON.parse(fs.readFileSync(path.join(MASTER_DIR, "config.json"), "utf8")).apiUrl || ""); }
  catch { return ""; }
}
let URL_ORIGIN = process.env.JARVIS_API_URL?.replace(/\/$/, "") || savedUrl().replace(/\/$/, "") || pairedAgentUrl().replace(/\/$/, "");
type Device = { id: string; name: string; online: boolean; agentVersion: string; sessionActive: boolean };
type Task = { id: string; status: string; result?: string | null; error?: string | null };

function out(text: string) { stdout.write(text + "\n"); }
function errorText(e: unknown) { return e instanceof Error ? e.message : String(e); }
function validateOrigin() {
  if (!URL_ORIGIN) throw new Error("Supabase backend not configured. Run `jarvis config https://PROJECT.supabase.co/functions/v1/jarvis-api` first.");
  const u = new URL(URL_ORIGIN);
  if (u.username || u.password || u.hash || u.search || (u.protocol !== "https:" && !(u.hostname === "localhost" && u.protocol === "http:"))) {
    throw new Error("JARVIS backend must use a valid HTTPS URL (HTTP localhost only for development)");
  }
}

async function token(): Promise<string> {
  if (!fs.existsSync(SESSION_FILE)) throw new Error("Not signed in. Run `jarvis login` first.");
  try { return await unprotectSecret(fs.readFileSync(SESSION_FILE, "utf8")); }
  catch { throw new Error("Could not unlock the Windows-protected session. Run `jarvis login` again under your Windows account."); }
}

async function request<T>(route: string, body?: unknown, authenticated = true): Promise<T> {
  validateOrigin();
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (authenticated) headers.authorization = `Bearer ${await token()}`;
  let res: Response;
  try { res = await fetch(URL_ORIGIN + route, { method: body === undefined ? "GET" : "POST", headers,
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(30000) }); }
  catch (e) { throw new Error(`Cannot reach central dashboard at ${URL_ORIGIN}: ${errorText(e)}`); }
  const data = await res.json().catch(() => ({})) as { error?: string; code?: string } & T;
  if (!res.ok) throw new Error(`${res.status}: ${data.error || "Request failed"}${data.code ? ` [${data.code}]` : ""}`);
  return data;
}

async function secretPrompt(label: string): Promise<string> {
  if (!stdin.isTTY || !stdout.isTTY) throw new Error("Interactive sign-in requires a terminal");
  stdout.write(label);
  return new Promise<string>((resolve, reject) => {
    let value = "";
    const onData = (key: Buffer) => {
      const s = key.toString("utf8");
      if (s === "\r" || s === "\n") { cleanup(); stdout.write("\n"); resolve(value); }
      else if (s === "\x03") { cleanup(); stdout.write("\n"); reject(new Error("Cancelled")); }
      else if (s === "\x7f" || s === "\b") value = value.slice(0, -1);
      else if (s.length === 1 && s.charCodeAt(0) >= 32) value += s;
    };
    const cleanup = () => { stdin.removeListener("data", onData); stdin.setRawMode(false); stdin.pause(); };
    stdin.setRawMode(true);
    stdin.resume();
    stdin.on("data", onData);
  });
}

async function promptLine(message: string): Promise<string> {
  const rl = createInterface({ input: stdin, output: stdout });
  try { return (await rl.question(message)).trim(); }
  finally { rl.close(); }
}

async function login(fromStdin = false) {
  let username: string, password: string;
  if (fromStdin) {
    const chunks: Buffer[] = [];
    for await (const chunk of stdin) chunks.push(Buffer.from(chunk));
    const details = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    username = String(details.username || ""); password = String(details.password || "");
  } else {
    username = await promptLine("Username: ");
    password = await secretPrompt("Password (hidden): ");
  }
  try {
    const r = await request<{ token: string; user: { username: string } }>("/api/auth/login", { username, password }, false);
    // Token never appears in argv, environment variables, stdout or plain text on disk.
    fs.mkdirSync(path.dirname(SESSION_FILE), { recursive: true });
    fs.writeFileSync(SESSION_FILE, await protectSecret(r.token), { mode: 0o600 });
    out(`Connected to the central dashboard as ${r.user.username}.`);
  } finally { /* Password lifetime is limited to this function. */ }
}

async function devices(): Promise<Device[]> {
  const r = await request<{ devices: Device[] }>("/api/devices");
  return r.devices;
}
async function showDevices() {
  const list = await devices();
  if (!list.length) { out("No enrolled devices. Pair your PC through the dashboard's Devices page."); return; }
  for (const d of list) out(`${d.online ? "●" : "○"} ${d.name.padEnd(22)} ${d.agentVersion.padEnd(8)} ${d.online ? "ONLINE" : "OFFLINE"}  ${d.id}`);
}

async function targetDevice(name: string): Promise<Device> {
  const all = await devices();
  const d = all.find((item) => item.id === name) || all.find((item) => item.name.toLowerCase() === name.toLowerCase());
  if (!d) throw new Error(`Remote device '${name}' not found. Run aryan devices.`);
  if (!d.online) throw new Error(`${d.name} is offline. Remote commands cannot be delivered right now.`);
  return d;
}

async function remoteControl(name: string, action: string, args: Record<string, unknown> = {}, confirmed = false): Promise<any> {
  const allowed = ["files.search", "files.list", "files.fetch_chunk", "files.put_chunk", "files.put_commit", "files.delete",
    "message.show", "terminal.exec", "screen.capture", "system.info", "power.shutdown", "power.restart", "power.sleep", "power.lock", "power.cancel"];
  if (!allowed.includes(action)) throw new Error("Unsupported remote control action. Use built-in A.R.Y.A.N. commands.");
  if (["files.delete", "files.put_commit", "power.shutdown", "power.restart", "terminal.exec"].includes(action) && !confirmed) {
    throw new Error(`Sensitive remote action '${action}' requires --confirm after reviewing its target and arguments.`);
  }
  const d = await targetDevice(name);
  const created = await request<{ task: Task }>("/api/tasks", { prompt: `${action} on ${d.name}`, deviceId: d.id,
    kind: "control", controlAction: action, controlArgs: args });
  const task = await waitTask(created.task.id, 150_000);
  if (task.status !== "COMPLETED") throw new Error(task.error || `Remote ${action} ${task.status.toLowerCase()}`);
  try { return JSON.parse(task.result ?? "null"); } catch { return task.result; }
}

const downloadsDir = () => path.join(os.homedir(), "Documents", "ARYAN", "Downloads");

async function remoteScreenshot(device: string) {
  out("Waiting for the other PC's screen-view consent…");
  const result = await remoteControl(device, "screen.capture");
  const data = String(result?.base64 ?? "");
  if (!data || data.length > 26_000_000) throw new Error("Invalid or oversized screenshot response");
  const dir = path.join(downloadsDir(), "Screenshots");
  fs.mkdirSync(dir, { recursive: true });
  const name = `ARYAN-screen-${Date.now()}.png`;
  const dest = path.join(dir, name);
  fs.writeFileSync(dest, Buffer.from(data, "base64"), { mode: 0o600 });
  out(`Screen capture saved locally: ${dest}`);
}

async function remoteDownload(device: string, remotePath: string) {
  if (!remotePath) throw new Error("Usage: aryan remote-get <device> <approved-remote-file>");
  let offset = 0;
  let expected = -1;
  let name = "remote-download.bin";
  const chunks: Buffer[] = [];
  do {
    const result = await remoteControl(device, "files.fetch_chunk", { path: remotePath, offset });
    expected = Number(result.size);
    name = path.basename(String(result.name || "remote-download.bin"));
    if (!Number.isInteger(expected) || expected < 0 || expected > 16 * 1024 * 1024) throw new Error("Remote file is too large (16 MB max)");
    const chunk = Buffer.from(String(result.base64 ?? ""), "base64");
    if (chunk.length === 0 && offset < expected) throw new Error("Remote PC returned an empty chunk");
    offset += chunk.length;
    if (offset > expected) throw new Error("Remote PC returned excess data");
    chunks.push(chunk);
  } while (offset < expected);
  const dir = downloadsDir(); fs.mkdirSync(dir, { recursive: true });
  const destination = path.join(dir, name);
  if (fs.existsSync(destination)) throw new Error(`Download exists: ${destination}. Rename the local file before retrying.`);
  fs.writeFileSync(destination, Buffer.concat(chunks), { flag: "wx", mode: 0o600 });
  out(`Downloaded ${offset} bytes: ${destination}`);
}

async function remoteUpload(device: string, localPath: string, remoteDir: string, replace = false) {
  if (!localPath || !remoteDir) throw new Error("Usage: aryan remote-put <device> <local-file> <remote-directory> [--replace]");
  const file = path.resolve(localPath);
  const stats = fs.statSync(file);
  if (!stats.isFile() || stats.size > 16 * 1024 * 1024) throw new Error("Select a local file of 16 MB or less");
  const content = fs.readFileSync(file);
  const transferId = crypto.randomUUID();
  for (let offset = 0; offset < content.length; offset += 64 * 1024) {
    await remoteControl(device, "files.put_chunk", { dir: remoteDir, transferId, offset,
      base64: content.subarray(offset, offset + 64 * 1024).toString("base64") });
  }
  const result = await remoteControl(device, "files.put_commit", { dir: remoteDir, name: path.basename(file),
    transferId, size: content.length, sha256: crypto.createHash("sha256").update(content).digest("hex"), overwrite: replace }, true);
  out(`Remote upload completed: ${result?.path || path.basename(file)}`);
}

async function waitTask(id: string, timeoutMs = 70_000): Promise<Task> {
  const deadline = Date.now() + timeoutMs;
  let previous = "";
  while (Date.now() < deadline) {
    const r = await request<{ task: Task }>(`/api/tasks/${encodeURIComponent(id)}`);
    const task = r.task;
    if (previous !== task.status) { out(`  ${task.id}: ${task.status}`); previous = task.status; }
    if (["COMPLETED", "FAILED", "CANCELLED"].includes(task.status)) return task;
    await new Promise((done) => setTimeout(done, 1500));
  }
  throw new Error(`Task ${id} did not finish in time. View its state in Dashboard → Tasks; it may still be running.`);
}

async function sendMessage(target: string, body: string) {
  if (!target || !body.trim()) throw new Error("Usage: jarvis message <device-name-or-id> <message>");
  const all = await devices();
  const device = all.find((d) => d.id === target) || all.find((d) => d.name.toLowerCase() === target.toLowerCase());
  if (!device) throw new Error(`Unknown device '${target}'. Run jarvis devices.`);
  if (!device.online) throw new Error(`${device.name} is offline; message was not queued.`);
  const r = await request<{ task: Task }>("/api/tasks", { prompt: `Show message on ${device.name}`, deviceId: device.id,
    kind: "control", controlAction: "message.show", controlArgs: { title: "JARVIS", body: body.slice(0, 2000) } });
  out(`Queued message for ${device.name}; waiting for on-screen acknowledgment…`);
  const task = await waitTask(r.task.id);
  if (task.status !== "COMPLETED") throw new Error(task.error || `Message ${task.status.toLowerCase()}`);
  out("The agent reported that the message window appeared.");
}

async function chat(prompt: string) {
  if (!prompt.trim()) throw new Error("Usage: jarvis chat <question or instruction>");
  const s = await request<{ configured: boolean; connected: boolean; enabled: boolean }>("/api/ai/status");
  if (!s.configured) throw new Error("Central ChatGPT OAuth is not configured. An approved OpenAI hosted-app client ID must be set on the cloud Worker.");
  if (!s.enabled) throw new Error("Cloud AI is not signed in. Open JARVIS Dashboard → Settings → Connect ChatGPT.");
  const models = await request<{ models: { id: string }[] }>("/api/ai/models");
  const model = models.models[0]?.id;
  if (!model) throw new Error("The connected ChatGPT account has no available models.");
  out(`JARVIS [${model}] > Thinking…`);
  const result = await request<{ reply: string; dispatched: { taskId: string; action: string; device: string }[] }>("/api/ai/chat",
    { prompt, model, history: [], allowSensitive: false });
  out(`\nJARVIS > ${result.reply}`);
  for (const dispatched of result.dispatched) out(`  Queued ${dispatched.action} on ${dispatched.device} [${dispatched.taskId}] — check Tasks for actual outcome.`);
}

async function configure(url: string) {
  if (!url) throw new Error("Usage: jarvis config https://PROJECT.supabase.co/functions/v1/jarvis-api");
  const previous = URL_ORIGIN;
  URL_ORIGIN = url.replace(/\/$/, "");
  try { validateOrigin(); }
  catch (e) { URL_ORIGIN = previous; throw e; }
  fs.mkdirSync(MASTER_DIR, { recursive: true });
  fs.writeFileSync(CONFIG_FILE, JSON.stringify({ apiBaseUrl: URL_ORIGIN }, null, 2), { mode: 0o600 });
  out(`Master API configured: ${URL_ORIGIN}`);
}

async function doctor() {
  const h = await request<{ ok: boolean }>("/api/health", undefined, false);
  out(`Control plane: ${h.ok ? "online" : "unhealthy"} (${URL_ORIGIN})`);
  try {
    const me = await request<{ user: { username: string } }>("/api/auth/me");
    out(`Session: signed in as ${me.user.username}`);
    const ai = await request<{ configured: boolean; connected: boolean; enabled: boolean }>("/api/ai/status");
    out(`Cloud AI: ${ai.enabled ? "ready" : !ai.configured ? "OAuth client not configured" : ai.connected ? "scopes unavailable" : "sign-in needed"}`);
    const connected = await devices();
    out(`Devices: ${connected.filter((d) => d.online).length}/${connected.length} online`);
  } catch (e) { out(`Account checks: ${errorText(e)}`); }
}

async function runRea(target: string) {
  if (!target || !fs.existsSync(path.resolve(target))) throw new Error("Usage: jarvis rea <existing authorized JavaScript/Electron directory or ASAR>");
  const embedded = path.join(path.dirname(process.argv[1]), "node_modules", "rea-agents", "scripts", "rea.mjs");
  if (fs.existsSync(embedded)) {
    out("A.R.Y.A.N. / built-in REA 6.10.1 — analysing an explicitly selected local target.");
    const exit = await new Promise<number>((resolve, reject) => {
      const child = spawn(process.execPath, [embedded, "analyze-javascript-application", path.resolve(target), "--json"], { stdio: "inherit", windowsHide: false });
      child.on("error", reject); child.on("exit", (code) => resolve(code ?? 1));
    });
    if (exit !== 0) throw new Error(`Built-in REA analysis exited with ${exit}`);
    return;
  }
  out("Bundled REA is unavailable in this installation. Checking the separate REA CLI…");
  const bin = process.platform === "win32" ? "rea.cmd" : "rea";
  const exit = await new Promise<number>((resolve, reject) => {
    const process = spawn(bin, ["analyze-javascript-application", path.resolve(target), "--json"],
      { stdio: "inherit", shell: os.platform() === "win32", windowsHide: false });
    process.on("error", reject); process.on("exit", (code) => resolve(code ?? 1));
  }).catch(() => { throw new Error("REA not installed. On the master PC, install its official `rea-agents` package (Node 22.23.4+, 24.22.1+, or 26.12.1+ required)." ); });
  if (exit !== 0) throw new Error(`REA analysis exited with ${exit}; see the tool's diagnostics above.`);
}

function agentFile() {
  return path.join(path.dirname(process.argv[1]), "agent.cjs");
}

async function localIpc<T = any>(method: string, data: object = {}, timeout = 12000): Promise<T> {
  try { return await ipcCall<T>(method, data, timeout); }
  catch (e) {
    // Starting A.R.Y.A.N. from CMD also starts the local agent if startup was disabled.
    if (method === "ping" || !/not running|ENOENT|ECONNREFUSED/i.test(errorText(e))) throw e;
    const agent = agentFile();
    if (!fs.existsSync(agent)) throw new Error("The local A.R.Y.A.N. agent is not installed. Install A.R.Y.A.N.-Setup.exe first.");
    const child = spawn(process.execPath, [agent, "--background"], { detached: true, stdio: "ignore", windowsHide: true });
    child.unref();
    for (let i = 0; i < 24; i++) {
      await new Promise((r) => setTimeout(r, 500));
      try { return await ipcCall<T>(method, data, timeout); } catch { /* wait for agent startup */ }
    }
    throw new Error("Could not launch the local agent. Check its logs or reinstall.");
  }
}

async function loginCodex() {
  const agent = agentFile();
  if (!fs.existsSync(agent)) throw new Error("The local agent is not installed. Install the combined A.R.Y.A.N. package first.");
  out("Opening the official Codex sign-in for this Windows account. No token is copied to the cloud dashboard.");
  const code = await new Promise<number>((resolve, reject) => {
    const child = spawn(process.execPath, [agent, "codex-login"], { stdio: "inherit", windowsHide: false });
    child.on("error", reject); child.on("exit", (exit) => resolve(exit ?? 1));
  });
  if (code !== 0) throw new Error(`Codex login exited with ${code}. Try 'aryan ai-login' again.`);
}

type LocalView = { id: string; status: string; result?: string | null; error?: string | null; pendingInput?: { kind: string; action: string; details: string } | null; events?: unknown[] };

async function localSubmit(prompt: string) {
  if (!prompt.trim()) throw new Error("Tell A.R.Y.A.N. what to do.");
  return localIpc<{ id: string; status: string }>("local.submit", { prompt });
}

async function localRun(prompt: string) {
  const { id } = await localSubmit(prompt);
  out(`A.R.Y.A.N. / ${id}`);
  let status = "";
  while (true) {
    const task = await localIpc<LocalView>("local.status", { id });
    if (status !== task.status) { out(`  ${task.status}`); status = task.status; }
    if (task.status === "WAITING_FOR_INPUT" && task.pendingInput) {
      out(`\nApproval needed: ${task.pendingInput.action}\n${task.pendingInput.details}`);
      const reply = await promptLine(task.pendingInput.kind === "confirmation" ? "Approve? (y/N): " : "Your answer: ");
      await localIpc("local.respond", { id, approved: task.pendingInput.kind === "question" ? !!reply : /^y(es)?$/i.test(reply), text: reply });
    }
    if (["COMPLETED", "FAILED", "CANCELLED"].includes(task.status)) {
      if (task.result) out(`\nA.R.Y.A.N. > ${task.result}`);
      if (task.error) throw new Error(task.error);
      return;
    }
    await new Promise((r) => setTimeout(r, 1400));
  }
}

async function openDesktop() {
  const desktop = path.join(path.dirname(process.argv[1]), "..", "bin", "ARYAN-Desktop.exe");
  if (!fs.existsSync(desktop)) throw new Error("A.R.Y.A.N. Desktop is missing. Reinstall the combined Windows package.");
  spawn(desktop, [], { detached: true, stdio: "ignore", windowsHide: false }).unref();
  out("A.R.Y.A.N. Desktop launched.");
}

function banner() {
  out("\x1b[36m╔══════════════════════════════════════════════╗\n║                A.R.Y.A.N.                    ║\n║      ADAPTIVE REASONING · LOCAL FIRST        ║\n╚══════════════════════════════════════════════╝\x1b[0m");
  out("AI and PC control run locally; the cloud is only a relay to paired computers. Type `help`.\n");
}
function help() {
  out("Local: ai-login, local <prompt>, chat <prompt>, local-status <id>, local-respond <id> yes|no, voice on|off, desktop, rea <path>");
  out("Remote relay: config <Supabase URL>, remote-login, devices, message <device> <text>, task <id>, cloud-chat <prompt>");
  out("Remote controls: remote-ls <PC> [folder], remote-screen <PC>, remote-get <PC> <file>, remote-put <PC> <file> <folder>, remote-control <PC> <action> <json> [--confirm]");
  out("Aliases: both `jarvis` and `aryan` work in CMD. Local screen viewing always requires consent.");
}

async function dispatch(command: string, args: string[], raw: string): Promise<boolean> {
  switch (command.toLowerCase()) {
    case "ai-login": case "codex-login": await loginCodex(); break;
    case "desktop": case "gui": await openDesktop(); break;
    case "local": case "chat": {
      if (args[0] === "--stdin") {
        const chunks: Buffer[] = [];
        for await (const chunk of stdin) chunks.push(Buffer.from(chunk));
        out(JSON.stringify(await localSubmit(Buffer.concat(chunks).toString("utf8"))));
      } else await localRun(raw.slice(command.length).trim());
      break;
    }
    case "local-status": out(JSON.stringify(await localIpc("local.status", { id: args[0] ?? "" }))); break;
    case "local-respond": out(JSON.stringify(await localIpc("local.respond", { id: args[0] ?? "", approved: /^(yes|y|true|approve)$/i.test(args[1] ?? ""), text: args.slice(2).join(" ") }))); break;
    case "local-cancel": out(JSON.stringify(await localIpc("local.cancel", { id: args[0] ?? "" }))); break;
    case "local-info": out(JSON.stringify(await localIpc("status"))); break;
    case "rea-info": out(JSON.stringify(await localIpc("local.rea"))); break;
    case "local-ui": out(JSON.stringify(await localIpc("local.ui"))); break;
    case "voice": out(JSON.stringify(await localIpc("local.voice", { enabled: args[0] === "on" }))); break;
    case "remote-ls": out(JSON.stringify(await remoteControl(args[0] || "", "files.list", args[1] ? { path: args[1] } : {}), null, 2)); break;
    case "remote-screen": await remoteScreenshot(args[0] || ""); break;
    case "remote-get": await remoteDownload(args[0] || "", args[1] || ""); break;
    case "remote-put": await remoteUpload(args[0] || "", args[1] || "", args[2] || "", args.includes("--replace")); break;
    case "remote-control": {
      const action = args[1] || "";
      const text = args.slice(2).filter((arg) => arg !== "--confirm").join(" ") || "{}";
      let data: Record<string, unknown>;
      try { data = JSON.parse(text); } catch { throw new Error("Remote control arguments must be a JSON object."); }
      if (!data || Array.isArray(data) || typeof data !== "object") throw new Error("Expected a JSON object");
      if (action === "files.delete" && args.includes("--confirm")) data.confirmed = true;
      out(JSON.stringify(await remoteControl(args[0] || "", action, data, args.includes("--confirm")), null, 2));
      break;
    }
    case "config": await configure(args[0] || ""); break;
    case "login": case "remote-login": await login(args[0] === "--stdin-json"); break;
    case "logout": if (fs.existsSync(SESSION_FILE)) fs.unlinkSync(SESSION_FILE); out("Local master session removed."); break;
    case "status": case "doctor": await doctor(); break;
    case "devices": await showDevices(); break;
    case "cloud-chat": {
      if (args[0] === "--stdin") {
        const chunks: Buffer[] = [];
        for await (const chunk of stdin) chunks.push(Buffer.from(chunk));
        await chat(Buffer.concat(chunks).toString("utf8"));
      } else await chat(raw.slice(command.length).trim());
      break;
    }
    case "message": await sendMessage(args[0] || "", args.slice(1).join(" ")); break;
    case "task": if (!args[0]) throw new Error("Usage: jarvis task <task-id>"); else await waitTask(args[0]); break;
    case "rea": await runRea(args[0] || ""); break;
    case "help": case "?": help(); break;
    case "exit": case "quit": return false;
    default: if (raw.trim()) await localRun(raw); break;
  }
  return true;
}

async function main() {
  banner();
  const args = process.argv.slice(2);
  if (args.length) {
    const [command, ...rest] = args;
    await dispatch(command, rest, args.join(" "));
    return;
  }
  while (true) {
    let line: string;
    try { line = await promptLine("\x1b[36mA.R.Y.A.N. > \x1b[0m"); }
    catch { break; }
    if (!line) continue;
    const [command, ...rest] = line.split(/\s+/);
    try { if (!(await dispatch(command, rest, line))) break; }
    catch (e) { stderr.write(`\x1b[31m! ${errorText(e)}\x1b[0m\n`); }
  }
}
main().catch((e) => { stderr.write(`Error: ${errorText(e)}\n`); process.exitCode = 1; });
