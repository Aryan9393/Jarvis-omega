# A.R.Y.A.N. — Adaptive Reasoning, Your Automation Nexus

> **Version 2.0.0 / local-first Windows edition.** A.R.Y.A.N. is a native, animated Windows assistant with a
> machine-local task engine, local Codex or Claude selection, offline speech recognition for **“Hey Aryan”**
> (legacy “Hey Jarvis” also works), an integrated REA 6.10.1 analysis runtime and a `aryan` / `jarvis` CMD entry point.
> The Supabase control plane is **optional** and used only for dispatching authenticated commands to other
> paired computers. The old JARVIS dashboard, agent and Master sources remain in the repository for compatibility.

### Install the new local edition

1. Download **`ARYAN-Setup.exe`** from the GitHub Actions **JARVIS-installers** artifact and run it on Windows 10/11.
   The combined installer includes the Windows agent, the animated `ARYAN-Desktop.exe`, both CMD launchers,
   Codex runtime and native REA analysis tool. It installs per-user, with no administrator elevation.
2. Choose your workspace, browser, local AI provider and **Hey Aryan** voice preference. Optionally enter a
   Supabase API URL and pairing code if you want to control *other* PCs; leave them blank for local-only use.
3. Launch **A.R.Y.A.N. Desktop**, or open a **new** Command Prompt and type `aryan` (or the compatible `jarvis`).
4. Type `aryan ai-login` once to sign into the **official Codex CLI locally** with ChatGPT. No hosted OAuth client
   ID or online dashboard login is required for on-PC Codex. The AI model itself still uses the internet.
5. Ask A.R.Y.A.N. to open apps, research, organize files, operate the scoped terminal or analyze a project with REA.
   Local jobs, traces and memory stay on this PC. Approve screen capture and irreversible operations when prompted.
6. The **Local Settings & Vault** screen lets you expand approved folders and explicitly enable full local
   terminal mode if desired. This is a broad grant; it is off by default. Remote PCs enforce their own limits.

| CMD command | Function |
|---|---|
| `aryan` / `jarvis` | Interactive, local-first AI console |
| `aryan desktop` | Launch animated native Windows desktop |
| `aryan ai-login` | Local Codex sign-in via the official ChatGPT browser flow |
| `aryan chat "open my project"` | Dispatch a request to the local agent |
| `aryan voice on` / `aryan voice off` | Toggle offline wake-word listener |
| `aryan rea C:\\Projects\\MyApp` | Analyze an authorized project using bundled REA |
| `aryan local-info` | Inspect local AI and agent readiness |
| `aryan remote-login`, `aryan devices` | Sign in to optional relay, view other paired devices |
| `aryan message PC-NAME "Hello"` | Send a visible message to an authorized remote PC |
| `aryan remote-screen PC-NAME` | Ask the target PC for screen consent and save an image locally |
| `aryan remote-ls PC-NAME [folder]` | Browse a remote PC's approved files |
| `aryan remote-get PC-NAME "C:\\path\\file.txt"` | Download an approved remote file into Documents/ARYAN/Downloads |
| `aryan remote-put PC-NAME "C:\\file.txt" "D:\\Approved"` | Upload a local file into an approved remote folder (16 MB max) |
| `aryan remote-control PC-NAME power.restart '{}' --confirm` | Request an authenticated remote restart with explicit confirmation |

Local actions are authenticated over a per-user IPC channel, and are **never uploaded to Supabase**. Screen
capture always requires on-screen permission; sensitive remote instructions require confirmation, and a
queued remote command is not reported as completed until its target executes it. No permission-bypass or
privileged background service is installed.

The standalone `ARYAN-Uninstall.exe` removes A.R.Y.A.N. and legacy JARVIS installations. It asks whether to
retain or remove local user data, memory, the password vault and logs.

### Build / verify

```bash
npm ci
npm run typecheck
npm run build:agent
npm run build:master
node tests/e2e/local-first.mjs
```

The native `.exe` and Inno Setup package require the included GitHub Actions Windows runner. Inspect the
**Build, test & ship** run and download the artifact after the Windows install/uninstall smoke tests succeed.
REA is pinned to `rea-agents@6.10.1`, matching the provided REA source archive (MIT licensed); external native
reverse-engineering engines such as Ghidra remain optional and are not silently installed.

---

## Previous J.A.R.V.I.S. OMEGA documentation (legacy hosted edition)

> **v1.4 migration in progress (2026-11-28):** The target architecture is now **Supabase Edge Functions + private PostgreSQL** for backend operations, **InfinityFree** for the static frontend, and standalone Windows Agent / Master installers. The old Cloudflare Worker is still serving the previous system while Supabase cutover is unverified. This repository includes the new backend port, native Master desktop source, working central CLI, and an InfinityFree `htdocs` packager. **Do not assume existing D1 accounts or devices automatically appear in Supabase.** See [Supabase backend](supabase/README.md) and [InfinityFree deployment](INFINITYFREE-DEPLOYMENT.md).

A personal AI system that operates your real Windows computers. You give it orders by voice or text from a 3D
command center in the browser. It plans with **OpenAI Codex** (signed in with your ChatGPT account), drives a real
browser with **Playwright**, opens apps, works with files in folders you approve, and reports back.

```
Browser (any device)                Cloudflare (free tier)                     Each Windows PC (per-user, no admin)
┌──────────────────────┐  HTTPS   ┌──────────────────────────────┐  HMAC-signed  ┌──────────────────────────────────────┐
│ 3D command center    │ ───────▶ │ Worker: auth, devices, tasks │ ◀── long-poll │ JARVIS agent (tray)                    │
│ username + password  │          │ scheduler, audit, e-stop     │   (outbound)  │  ├─ Codex CLI  (ChatGPT sign-in)       │
└──────────────────────┘          │ D1: users, devices, tasks…   │               │  ├─ Playwright MCP → Chrome/Edge       │
                                  └──────────────────────────────┘               │  ├─ jarvis MCP tools (apps/files/vault)│
                                                                                 │  ├─ SQLite memory · DPAPI vault        │
                                                                                 │  └─ offline “Hey Jarvis” voice         │
                                                                                 └──────────────────────────────────────┘
```

## Live deployment

| | |
|---|---|
| Command center + API | https://jarvis-omega-control.jarvis-omega-2c17ab.workers.dev |
| Dashboard (static mirror) | https://aryandominant-star.github.io/jarvis-omega/ |
| Windows installer | GitHub → Actions → latest “Build, test & ship” run → **JARVIS-Setup** artifact (or Releases for tagged versions) |

## Use it

1. Open the command center and **create an account** (username + password). Nothing is visible without signing in.
2. **Devices → Generate pairing code.**
3. On each PC, run **JARVIS-Setup.exe**. The wizard goes Welcome → Permissions → **Pairing** (enter the code) → Workspace
   → Browser → Voice → Cloud check → Startup → Initialization. No admin rights are needed.
4. On the last page keep **“Connect Codex now”** ticked and sign in with ChatGPT. You can also do this later from the
   tray menu → *Connect Codex*.
5. In the tray menu → **Credential Vault…**, add logins for sites JARVIS should sign in to. They're stored with DPAPI
   on that PC and are never sent to the cloud or shown to the AI.
6. Give orders: *“Jarvis, check my other PC, research the newest developments in AI, prepare a report and save it to
   my documents.”*

## Version 1.2 update

**Version 1.3** adds cloud ChatGPT/Codex-model OAuth integration to the dashboard (requires an approved hosted OAuth client), clearer cloud-vs-device AI selection, an improved command dock, and reliable two-utterance “Hey Jarvis” activation. The Windows setup enables the offline wake-word listener by default, with an on-PC toggle and English speech-pack requirement. Existing paired PCs must install the new version before the on-PC wake toggle is available.

Patch **1.2.1** also fixes raw HTML appearing in browsers when a dashboard proxy returns GitHub's `text/plain` response.
The Cloudflare build now embeds the dashboard in the Worker, with a normalized MIME-safe fallback proxy.

- Installer now offers **Codex or Claude**. Codex uses ChatGPT sign-in. For Claude, select it during setup and add
  the Anthropic API key via the local tray **Credential Vault** (`anthropic.com` as the domain, any username, key as password).
  The API key never goes to the dashboard. Change the provider later on the PC using `agent.cjs init --provider claude`
  or `--provider codex` and restart JARVIS.
- **Devices → Files** supports authenticated uploads and downloads up to **16 MiB per file** using 64 KiB chunks
  and checksums. Files remain inside folders approved on the PC. A replacement prompts for confirmation.
- **Devices → View screen** asks the person at that Windows PC for permission. Once approved, access expires
  after ten minutes, and every capture displays a visible indicator. Denial or timeout prevents viewing.
- Ordinary tasks use the existing **Routine** autonomy profile; irreversible actions and protected operations
  still require approval. Windows startup remains opt-in, shown in the installer and reversible from the tray.
- Local TTS prefers a British male voice when installed. The voice quality depends on voices installed in Windows.

### Build both Windows executables

Push this project to a GitHub repository with Actions enabled (or run the included workflow on Windows). The
`windows` job builds and tests **`JARVIS-Setup.exe`** and **`JARVIS-Uninstall.exe`** together using Inno Setup.
It uploads them as the `JARVIS-installers` artifact. A Windows runner is required; Linux tests cannot verify the
installer or create these Windows binaries. The cleaner removes only this user's JARVIS install and JARVIS data.

## What is in the box

| Path | What |
|---|---|
| `apps/cloud-control-plane` | Cloudflare Worker + D1: accounts (PBKDF2 passwords, sessions, lockout, rate limits), pairing, HMAC device auth with replay protection, task state machine, long-poll dispatch, NL device routing, approvals, emergency stop, cron workflows, audit log |
| `apps/web-dashboard` | React + Vite + Three.js / R3F. Full-screen cosmic scene: plasma core = JARVIS, planets = your PCs (live CPU/MEM arcs, beams pulse while working), bloom. Devices, tasks + approvals, workflows, memory, security log, settings, browser voice |
| `apps/windows-agent` | Supervisor (single instance, bounded crash recovery, safe mode), sync loop (backoff, sleep/resume detection, battery-aware), task engine (checkpoints, cancel, timeouts, never re-runs side effects), Codex runner, jarvis MCP server, local IPC, local vault/pairing page |
| `apps/windows-tray` | Tray icon (blue/gray/amber/busy) and the menu from the spec |
| `apps/windows-installer` | Inno Setup wizard → `JARVIS-Setup.exe`, per-user, startup task, AppUserModelID for toasts, clean uninstall |
| `packages/*` | agent-brain (Codex), permissions (local ceiling ∩ cloud), memory (SQLite), credential-vault (DPAPI), browser-controller (CDP + safe login fill), web-research (cited reports → md/html/pdf/docx), windows-automation (apps, toasts, Task Scheduler, session state), voice-engine (System.Speech), task-scheduler, device-manager, file-manager, rea-integration |
| `tests/` | Control-plane integration tests (22), agent end-to-end tests (12), Windows startup acceptance script |

## Develop

```bash
npm install
npm run dev:cloud         # Worker + local D1 on :8787 (first: cd apps/cloud-control-plane && npm run db:migrate:local)
npm run dev:web           # dashboard on :5173
node tests/integration/run.mjs
npm run build:agent && node tests/e2e/agent-e2e.mjs
```

More: [deployment](docs/deployment/README.md) · [security & permissions](docs/permissions/README.md) ·
[architecture](docs/architecture/README.md) · [troubleshooting](docs/troubleshooting/README.md)
