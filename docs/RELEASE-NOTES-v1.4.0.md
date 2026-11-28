# JARVIS OMEGA v1.4.0 — migration and Master workstation milestone

## Built locally and tested

- New Supabase Edge Function adapter reusing the existing JARVIS API handler bundle with parameterized PostgreSQL queries in private `jarvis` schema. This adapter is deployed to the owner's explicitly approved Personal project, with a verified live health response.
- Supabase PostgreSQL schema deployed with 12 private RLS-enabled tables and randomly generated per-project encryption and owner-invite secrets. All pre-existing `public` application tables were preserved.
- InfinityFree static frontend runtime configuration (`config.js`) and `htdocs` ZIP packager, with `index.html`, assets, backgrounds and `.htaccess` at archive root.
- Real Master CLI using central API authentication and Windows DPAPI for the local session, with `config`, `login`, `doctor`, `devices`, `chat`, `message`, `task`, and optional `rea` command.
- Native Windows Master desktop source (WinForms, C#), a second Inno Setup installer, and cleaner updates to remove both apps with optional data retention.
- UI navigation for Cloud AI, Files, Remote Desktop, JARVIS FORGE, REA developer tools and Ctrl+K command palette. Device and task actions use real API routes, not fake responses.
- Diagnostics screen checks API reachability, account session, hosted AI status, device relay, recent tasks, and offers a real agent-acknowledged Windows message test.
- Replaced missing dashboard background image references with included SVG assets.

## Still blocked or unverified

- The owner's Personal Supabase project now has JARVIS's isolated backend deployed. The successful health check does **not** establish that device HMAC sync, messaging, screen capture or all SQL compatibility queries are working yet; those require an enrolled Windows PC and a logged-in user.
- The new C# desktop app and Master installer must be built and smoke-tested on GitHub Actions Windows runners; the Linux environment cannot compile or visually run them.
- Central hosted ChatGPT OAuth still requires an actual approved hosted-app client ID, registered Supabase callback URI, and the real InfinityFree origin to allow credentialed CORS. No OAuth ID, token, or secret has been fabricated.
- No old Cloudflare D1 users/devices/sessions have been migrated, to avoid copying sensitive credentials into an unrelated or unapproved project.
- Personalized device-specific installers, live screen streaming (beyond consented capture), serious mode, premium neural TTS, full file indexing, REA MCP automation, and finished creation pipeline remain future milestones.

## Verification commands

```bash
npm ci
npm run typecheck
node --test tests/unit/*.test.mjs
npm run build:master
npm run build:supabase
npm run package:infinityfree
```

To run agent end-to-end tests, first start a local control-plane test database and API as in `.github/workflows/build.yml`. To validate Supabase, deploy to a **dedicated test project** and re-run the tests pointing at the function base URL. Do not use production agent data in a development test without authorization.
