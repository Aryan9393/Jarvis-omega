/** JARVIS Master — authenticated central-dashboard CLI, no PC-side Codex login. */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { stdin, stdout, stderr } from "node:process";
import { protectSecret, unprotectSecret } from "../../../packages/credential-vault/src/index";

const MASTER_DIR = path.join(process.env.APPDATA || path.join(os.homedir(), ".config"), "JARVIS");
const SESSION_FILE = path.join(MASTER_DIR, "master-session.dpapi");
const CONFIG_FILE = path.join(MASTER_DIR, "master-config.json");
function savedUrl(): string {
  try { return String(JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8")).apiBaseUrl || ""); }
  catch { return ""; }
}
let URL_ORIGIN = process.env.JARVIS_API_URL?.replace(/\/$/, "") || savedUrl().replace(/\/$/, "");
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
  out("Launching separately installed REA CLI on your selected path. Native REA dependencies are not bundled with managed agents.");
  const bin = process.platform === "win32" ? "rea.cmd" : "rea";
  const exit = await new Promise<number>((resolve, reject) => {
    const process = spawn(bin, ["analyze-javascript-application", path.resolve(target), "--json"],
      { stdio: "inherit", shell: os.platform() === "win32", windowsHide: false });
    process.on("error", reject); process.on("exit", (code) => resolve(code ?? 1));
  }).catch(() => { throw new Error("REA not installed. On the master PC, install its official `rea-agents` package (Node 22.23.4+, 24.22.1+, or 26.12.1+ required)." ); });
  if (exit !== 0) throw new Error(`REA analysis exited with ${exit}; see the tool's diagnostics above.`);
}

function banner() {
  out("\x1b[36m╔══════════════════════════════════════════════╗\n║                JARVIS OMEGA                  ║\n║           CENTRAL INTELLIGENCE              ║\n╚══════════════════════════════════════════════╝\x1b[0m");
  out("Chat and device controls connect to the online dashboard. Type `help` for commands.\n");
}
function help() {
  out("Commands: config <Supabase function URL>, login, logout, doctor, devices, chat <prompt>, message <device> <text>, task <id>, rea <path>, help, exit");
  out("Cloud ChatGPT sign-in happens only on your online dashboard. Screen permission is granted on the viewed PC.");
}

async function dispatch(command: string, args: string[], raw: string): Promise<boolean> {
  switch (command.toLowerCase()) {
    case "config": await configure(args[0] || ""); break;
    case "login": await login(args[0] === "--stdin-json"); break;
    case "logout": if (fs.existsSync(SESSION_FILE)) fs.unlinkSync(SESSION_FILE); out("Local master session removed."); break;
    case "status": case "doctor": await doctor(); break;
    case "devices": await showDevices(); break;
    case "chat": {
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
    default: if (raw.trim()) await chat(raw); break;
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
    try { line = await promptLine("\x1b[36mJARVIS > \x1b[0m"); }
    catch { break; }
    if (!line) continue;
    const [command, ...rest] = line.split(/\s+/);
    try { if (!(await dispatch(command, rest, line))) break; }
    catch (e) { stderr.write(`\x1b[31m! ${errorText(e)}\x1b[0m\n`); }
  }
}
main().catch((e) => { stderr.write(`Error: ${errorText(e)}\n`); process.exitCode = 1; });
