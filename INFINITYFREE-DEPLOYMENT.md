# JARVIS OMEGA — InfinityFree frontend

InfinityFree only hosts the compiled **static browser application**. Keep the authenticated API, task storage, device long polling, and AI orchestration on the existing Cloudflare Worker or another supported server.

## Build the `htdocs` ZIP

On Linux with Node.js and `zip` installed:

```bash
npm ci
JARVIS_PUBLIC_API_URL=https://YOUR-PROJECT.supabase.co/functions/v1/jarvis-api npm run package:infinityfree
```

This creates `dist/JARVIS-Omega-InfinityFree-htdocs.zip` with `index.html`, `config.js`, built assets, and `.htaccess` at the **archive root**. `config.js` holds only the public Supabase Edge Function URL, **never a database key or service-role secret**. You can also run the command without `JARVIS_PUBLIC_API_URL` and edit `config.js` on InfinityFree after receiving your project URL. Until then the UI explicitly reports that the backend is unconfigured.

## Deploy

1. In the InfinityFree control panel, create or identify your HTTPS website and note its **exact origin** (for example `https://example.infinityfreeapp.com`). Check its SSL certificate is active.
2. Open that site's `htdocs` directory in the file manager or FTP. Upload the extracted ZIP contents **directly into `htdocs`**, not into a nested folder. Include the hidden `.htaccess` file.
3. Set `htdocs/config.js` to `{ apiBaseUrl: "https://YOUR-PROJECT.supabase.co/functions/v1/jarvis-api" }` inside `window.JARVIS_CONFIG`. Configure the Supabase Edge Function secret `JARVIS_ALLOWED_ORIGINS` with your exact InfinityFree HTTPS origin. **Do not use `*` for the allowed origin.**
4. Open the new frontend URL, sign in, and test Devices and Tasks. Device agents must use the Supabase Edge Function base URL, not InfinityFree. Accounts and devices stored previously in Cloudflare D1 do not migrate automatically; follow `supabase/README.md` first.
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

### Limitations

InfinityFree is **not** a backend host for long-running device sockets, local AI processes, or streaming executables. Compiling the frontend does not authorize ChatGPT access: the Supabase Edge Function still needs an approved `OPENAI_OAUTH_CLIENT_ID` and a matching registered callback at `https://YOUR-PROJECT.supabase.co/functions/v1/jarvis-api/api/ai/connect/callback`.
