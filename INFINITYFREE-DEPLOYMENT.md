# JARVIS OMEGA — InfinityFree frontend

InfinityFree hosts the compiled **static browser application**. The user-approved Personal Supabase project (`tparztygbjsvtirithal`) hosts the new authenticated API, task storage, device long polling, and AI orchestration. The old Cloudflare Worker remains untouched pending full acceptance tests.

## Build the `htdocs` ZIP

On Linux with Node.js and `zip` installed:

```bash
npm ci
npm run package:infinityfree
```

This creates `dist/JARVIS-Omega-InfinityFree-htdocs.zip` with `index.html`, `config.js`, built assets, and `.htaccess` at the **archive root**. The public Supabase Edge Function URL is **already included**; no manual JavaScript edit is needed. `config.js` contains no database keys or service-role secrets. To target a different project in the future, set `JARVIS_PUBLIC_API_URL` before the build.

## Deploy

1. In the InfinityFree control panel, create or identify your HTTPS website and note its **exact origin** (for example `https://example.infinityfreeapp.com`). Check its SSL certificate is active.
2. Open that site's `htdocs` directory in the file manager or FTP. Upload the extracted ZIP contents **directly into `htdocs`**, not into a nested folder. Include the hidden `.htaccess` file.
3. Share the exact InfinityFree HTTPS origin with the backend administrator. Configure the Supabase Edge Function secret `JARVIS_ALLOWED_ORIGINS` with that origin and `JARVIS_FRONTEND_ORIGIN` to the same URL. Until this is known, the API permits bearer-token requests from other origins; **ChatGPT OAuth requires exact-origin credentialed CORS.**
4. Open the new frontend URL and use **Create account** with the separately issued first-owner invite; later registrations close automatically. Then test Devices and Tasks. Windows agents must use the Supabase Edge Function base URL, not InfinityFree. Previously stored Cloudflare D1 accounts/devices do not migrate automatically; follow `supabase/README.md` first.
5. Test a hard refresh and a deep link (`/#/devices`), and check browser developer tools for CORS failures. The app uses hash routes, so refreshing does not require a server-side Node application.

## What to verify

| Check | Expected |
|---|---|
| `index.html` | Returns HTML, not raw text |
| `/assets/*.js`, `/assets/*.css` | Load with correct JavaScript/CSS MIME types |
| `GET <Supabase function>/api/health` | JSON with `ok: true` |
| Dashboard login | No CORS error after `JARVIS_ALLOWED_ORIGINS` update |
| Dashboard ChatGPT | Shows *not configured* until an approved hosted-app OAuth client ID is configured |
| Dashboard messages and screenshots | Require an online, updated agent and the PC's normal permission controls |

### If the login screen says "Backend not configured"

That screen is running an **outdated frontend bundle** or was uploaded without its `config.js`. It is not a password failure. Re-upload the latest ZIP's **contents**, including its `assets/` directory and root `config.js`, directly into `htdocs`; remove only previously generated stale `assets/index-*.js` and `assets/index-*.css` files if they were left behind. Refresh with Ctrl+Shift+R and verify that `https://YOUR-INFINITYFREE-DOMAIN/config.js` shows the configured Supabase URL. The current JavaScript build also embeds the public Supabase URL as a fallback if `config.js` is missing, while leaving localhost and existing Cloudflare hosts unchanged.

### Limitations

InfinityFree is **not** a backend host for long-running device sockets, local AI processes, or streaming executables. Compiling the frontend does not authorize ChatGPT access: the Supabase Edge Function still needs an approved `OPENAI_OAUTH_CLIENT_ID` and a matching registered callback at `https://tparztygbjsvtirithal.supabase.co/functions/v1/jarvis-api/api/ai/connect/callback`.
