# JARVIS OMEGA backend — Supabase

The user-facing frontend is hosted on InfinityFree. Supabase Edge Functions run the authenticated JARVIS API, while a **private PostgreSQL schema** stores users, device credentials (encrypted at rest), command queues, audit logs and optional OAuth connections. The Windows agent uses authenticated outbound HTTPS requests to the Edge Function. A separate Node server or Cloudflare Worker is not required after migration.

## Architecture and current status

```text
InfinityFree HTTPS frontend ─┬──> Supabase Edge Function /jarvis-api/api/* ──> private jarvis.* PostgreSQL
Windows JARVIS agent ────────┘                           │
                                                    OpenAI OAuth (only with approved client ID)
```

The code under `supabase/functions/jarvis-api/` is a **port of the existing authenticated API**, not a separate imitation: `scripts/build/build-supabase-edge.mjs` bundles the existing Worker request handlers, and the Edge adapter translates D1 parameter bindings into PostgreSQL parameterized queries. This port has **not been validated against a live Supabase JARVIS project** yet. Do not switch production agents until acceptance tests pass.

The previously connected Supabase account shows no JARVIS project. Do **not** apply this schema to AFTERBELL or another unrelated project.

## Set up the designated project

1. Identify or create the dedicated JARVIS Supabase project. Select its exact **project ref**. Project creation can incur compute charges, so review them first.
2. Inspect `schema.sql`. Generate an official migration with the Supabase CLI (`supabase migration new jarvis_initial_schema`) and copy its SQL into that new migration. Run the migration **only against the dedicated project**. The tables belong to the private `jarvis` schema; the SQL revokes all access from `anon` and `authenticated` and enables RLS as additional protection. Do not expose this schema through the Data API.
3. Set these **Edge Function secrets** using the Supabase dashboard or approved CLI secret workflow (never commit them):

   - `JARVIS_MASTER_KEY`: independent random 32-byte base64 key used by AES-GCM for server-side device and OAuth credentials. To preserve existing paired devices, this must be the original MASTER_KEY from the source backend; **never copy/paste it into chat**.
   - `JARVIS_ALLOWED_ORIGINS`: exact InfinityFree HTTPS origin, comma-separated if also keeping a trusted local test origin.
   - `JARVIS_FRONTEND_ORIGIN`: exact InfinityFree HTTPS origin for OAuth return navigation.
   - `JARVIS_ALLOW_REGISTRATION`: `true` only during intentional account setup; keep `false` otherwise.
   - `JARVIS_CRON_SECRET`: a newly generated unpredictable token for the optional scheduler trigger.
   - Optional approved hosted OAuth `OPENAI_OAUTH_CLIENT_ID` (`oaiapp_...`), and confidential `OPENAI_OAUTH_CLIENT_SECRET` if required. Register exactly `https://<project-ref>.supabase.co/functions/v1/jarvis-api/api/ai/connect/callback` before enabling.
   - Optional `LATEST_AGENT_VERSION`, `LATEST_AGENT_URL`, `LATEST_AGENT_SHA256` for checksummed installer updates.

   `SUPABASE_DB_URL` is provided by Supabase to Edge Functions by default; it must **never be placed in the frontend**.

4. Build the function bundle: `npm ci && npm run build:supabase`. The generated `supabase/functions/jarvis-api/app.js` must accompany `index.ts`, `db.ts` and `sql-compat.ts`. It is ignored by Git and rebuilt for each release.
5. Deploy `jarvis-api` through Supabase CLI (verify your installed version and command flags with `supabase --help` first) or the connected Supabase plugin. `supabase/config.toml` sets `verify_jwt = false` because the application itself validates its existing opaque bearer tokens and device HMAC signatures. **All unauthenticated requests remain limited to registration, sign-in, pairing and health.**
6. Configure InfinityFree's `htdocs/config.js` with **only** the public base URL:

   `https://<project-ref>.supabase.co/functions/v1/jarvis-api`

7. Check the health response at `<base>/api/health`, then sign in, pair a test agent, send a message, approve screen access on the PC, and verify the real task result. Migrate old accounts/devices only through a separate, reviewed and authorized D1-to-Postgres data migration; this repository does **not** export existing Cloudflare secrets or user credentials.

## Cron scheduling

The Edge Function exposes `POST <base>/api/internal/cron` with the secret header `x-jarvis-cron-secret`. It rejects requests if the secret is absent or wrong. The previous Cloudflare Cron trigger is not automatically transferred. Configure the dedicated Supabase Cron scheduler (pg_cron + pg_net or your approved scheduler) to invoke the HTTPS endpoint every minute using a protected secret, not a token hard-coded in source or public SQL. If no scheduler is configured, manually created commands still work, but scheduled workflows and cleanup do not run.

## Verify before switching from Cloudflare

- Confirm all 5+ unit tests and existing agent integration tests pass against the **new** Supabase URL, including HMAC signatures and replay rejection.
- Confirm the Windows agent connects with the full function prefix (for example `.../functions/v1/jarvis-api`). Its HMAC signs only the route suffix `/api/...`; the adapter restores that path before verification.
- Verify every returned auth error and failure remains JSON and has the correct CORS headers.
- Verify account isolation, revocation, task cancellation, file transfers, and actual popup/screenshot completion from a logged-on Windows session.
- Validate OAuth explicitly on InfinityFree after an approved client ID is installed; third-party browser cookie restrictions may require a top-level OAuth initiation flow.
- Configure the new Supabase URL in installers and master CLI **only after** these checks pass.

## Not yet migrated

- Existing Cloudflare D1 data, credentials and sessions are **not automatically imported**.
- The Supabase Edge runtime and PostgreSQL adapter have not passed real project E2E tests.
- Hosted OAuth remains unconfigured without a real approved client ID.
- Supabase Cron requires separate scheduling configuration.
