# Deployment

## Current production

- **Worker** `jarvis-omega-control` on account `2c17abdb176c596c4aa18380995c8e55`, URL
  `https://jarvis-omega-control.jarvis-omega-2c17ab.workers.dev`, cron `* * * * *`, D1 `jarvis-omega`
  (`ed2f5f85-3987-404a-8da4-7527f83e7833`). The `MASTER_KEY` secret (which encrypts device keys at rest) was
  generated inside Cloudflare and has never been stored anywhere else.
- **Dashboard** built by GitHub Actions to the `dashboard` branch. The Worker deployment embeds the dashboard
  assets and serves them with correct HTML/JS/CSS content types at the same origin as the API. `DASHBOARD_ORIGIN`
  remains available as a fallback if a Worker was built without embedded assets.
- **Installer** built on `windows-latest` by the `windows` job, then smoke-tested: silent install, startup task
  registered, agent running, uninstall removes everything.

## Automatic Worker deploys (optional)

The `worker` job deploys the control plane on every push to `main` once a token exists:

1. Cloudflare dashboard → My Profile → API Tokens → Create Token → *Edit Cloudflare Workers* template, and add
   **Account · D1 · Edit**. Limit it to your account.
2. GitHub repo → Settings → Secrets and variables → Actions → New secret `CLOUDFLARE_API_TOKEN`.

Without the token, deploy by hand: `cd apps/cloud-control-plane && npx wrangler deploy`.

## Free-tier budget

Workers Free allows 100k requests/day and 10 ms CPU per request; D1 Free allows 100k rows written/day.
- Each PC holds a 20-second long-poll, which comes to about 4,300 requests/day per PC. That's comfortably 15–20 PCs.
- Password hashing (PBKDF2-SHA256, 100k iterations) is the only CPU-heavy operation. If sign-ins fail with error
  1102 (CPU exceeded), either move to Workers Paid ($5/mo, recommended) or set the `PBKDF2_ITER` var lower.
  Accounts store their own iteration count, so existing users keep working.

## Hosting the dashboard elsewhere (e.g. InfinityFree)

`VITE_API_URL=https://<worker-url> npm -w @jarvis/web-dashboard run build`, upload `apps/web-dashboard/dist/`
(includes `.htaccess`), and add your site's origin to `ALLOWED_ORIGINS` in `wrangler.toml`.

## Closing sign-ups

Set `ALLOW_REGISTRATION = "false"`, or keep it open but require an invite: `wrangler secret put REGISTRATION_INVITE_CODE`.
# Hosted ChatGPT / cloud Codex-model connection

The dashboard's **Cloud AI** page is independent of `codex login` on individual Windows agents. The AI runs via the OpenAI Responses API on the Cloudflare Worker and queues authorized commands to paired PCs. An agent's local `codex not_logged_in` indicator does **not** block Cloud AI or direct control commands.

To enable **Sign in with ChatGPT** for this **remotely hosted** dashboard:

1. Obtain an **approved, issued** OpenAI OAuth client ID for the hosted application (typically `oaiapp_...`) with **ChatGPT plan usage** approved. This is *not* a local Codex device login or the open-source `dynamic_agent_client` flow. See [OpenAI Sign in with ChatGPT](https://developers.openai.com/siwc/) and [request a client ID](https://developers.openai.com/siwc/request-client-id).
2. Register the exact redirect URI: `https://jarvis-omega-control.jarvis-omega-2c17ab.workers.dev/api/ai/connect/callback`.
3. Run the new D1 migration `0002_cloud_ai.sql` (with the existing migrations), then set Worker variable `OPENAI_OAUTH_CLIENT_ID` to the issued ID. The optional `OPENAI_OAUTH_REDIRECT_URI` must exactly equal the registered URL. If your approved client is confidential, supply `OPENAI_OAUTH_CLIENT_SECRET` as a **Cloudflare Worker secret**, never as a dashboard variable, in source or in chat. The existing Worker `MASTER_KEY` secret encrypts OAuth access/refresh tokens at rest.
4. Deploy the Worker and dashboard from the same commit. Open **Settings → Continue with ChatGPT** and approve the plan-usage scopes (`resource.invoke`, `chatgpt.tokens.use.direct`, and identity scopes). If the granted scopes omit plan usage, the UI reports connected but AI disabled; reauthorize with the approved client.
5. Go to **Cloud AI** and choose a model returned by the user's OAuth model catalog. Queries run with `store: false` and `stream: true`; ChatGPT-plan limitations apply. The cloud Worker queues model-requested actions to account-owned, online devices, and the existing agents enforce their local permissions.

Do not use the user's ChatGPT browser cookies, Codex desktop credentials, or the `dynamic_agent_client` loopback OAuth client in this hosted Worker.

For the **sensitive controls** switch, the dashboard requires the user to opt in explicitly for terminal, file content/change, screen and power operations; the PC's local security ceiling is still authoritative. A queued command is not a success confirmation. Check Tasks for completion.

