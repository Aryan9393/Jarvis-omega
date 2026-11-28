# A.R.Y.A.N. 2.0.0 — Local-first Windows release

**Name:** Adaptive Reasoning, Your Automation Nexus.

The old JARVIS OMEGA cloud-dashboard workflow is no longer required for ordinary PC control. The backend
is retained exclusively as an optional, authenticated outbound relay for commands to separately paired PCs.

## Changes

- New standalone animated native WinForms desktop (`ARYAN-Desktop.exe`): cinematic neural core, live
  statuses, local chat, approval prompts, cancellation, REA launch, voice toggle, Codex sign-in and remote tools.
- Agent IPC supports local task submission, polling, local-only event/result storage, consent decisions
  and cancellation. The server does not receive local prompts or task traces.
- Local Codex uses the official CLI and private `CODEX_HOME`. Claude remains supported through the local
  vault or `ANTHROPIC_API_KEY`. AI inference needs a model service; offline Windows speech recognition does not.
- Both `aryan` and the legacy `jarvis` commands launch the local console. `aryan desktop` opens the new GUI.
- Optional remote commands work without the hosted AI: local Master sign-in authorizes named paired PCs for
  messages, file listing, chunked uploads/downloads, screenshot requests with target consent, and power actions.
- REA `rea-agents@6.10.1` is packaged with the Windows app and wired into local Codex MCP when enabled.
- “Hey Aryan” / “Hey Jarvis” activation both work; voice commands now start locally even when unpaired.
- Local Settings exposes deliberately chosen terminal and workspace permissions. Remote task permissions
  remain the intersection of the remote account policy and the target PC's local ceiling.
- Existing legacy `JARVIS-Setup.exe` and cleaner filenames are shipped as aliases for compatibility.

## Validation and limitations

- TypeScript source and Node bundles can be checked on Linux/macOS.
- Native UI compilation, Windows speech, installer behavior and REA native binary loading require Windows
  Actions and a real PC acceptance test. Do not call those validated until the Windows job succeeds.
- This is **local-first**, not a fully offline language model: Codex/Claude requests use their official
  services. The internet is unnecessary for the local UI, permissions, memory and command queue themselves.
- Screen consent, remote login and irreversible-action approval are preserved deliberately.
