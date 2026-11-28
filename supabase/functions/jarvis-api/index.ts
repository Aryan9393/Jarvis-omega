/** Supabase Edge Function adapter for the existing authenticated JARVIS control plane.
 * Deployment: Supabase Functions URL + /api/... ; frontend and agents use that entire base URL.
 */
import app from "./app.js";
import { createDb } from "./db.ts";

type EdgeRuntimeType = { waitUntil(promise: Promise<unknown>): void };
declare const EdgeRuntime: EdgeRuntimeType | undefined;

const DB_URL = Deno.env.get("SUPABASE_DB_URL") ?? "";
const database = createDb(DB_URL);
const mount = "/functions/v1/jarvis-api";
const OWNER_FRONTEND_ORIGIN = "https://jarvisomega.site.je";

Deno.serve(async (incoming: Request) => {
  const url = new URL(incoming.url);
  // The managed Supabase gateway may forward either the full public function
  // URL or the route suffix. Normalize both without changing the signed /api/*
  // route that existing Windows agents authenticate against.
  const suffix = url.pathname === mount || url.pathname === "/" ? "/api/health" :
    url.pathname.startsWith(mount + "/api/") ? url.pathname.slice(mount.length) :
    url.pathname.startsWith("/jarvis-api/api/") ? url.pathname.slice("/jarvis-api".length) :
    url.pathname.startsWith("/api/") ? url.pathname : null;
  if (!suffix) {
    return new Response(JSON.stringify({ error: "Not found", code: "not_found" }), { status: 404,
      headers: { "content-type": "application/json" } });
  }
  url.pathname = suffix;
  // Restore route path before request signing is validated: agent HMAC signs only /api/*.
  const headers = new Headers(incoming.headers);
  headers.set("x-jarvis-api-prefix", mount);
  const request = new Request(url.href, { method: incoming.method, headers,
    body: incoming.method === "GET" || incoming.method === "HEAD" ? null : incoming.body });
  // Bootstrap the first owner with a private one-time invite. After an account
  // exists registration closes unless the administrator explicitly enables it.
  // In particular, do not publish an unprotected first-user registration window.
  let bootstrap: { users: number | string; master_key: string; signup_invite: string } | null;
  try {
    bootstrap = await database.prepare(`SELECT
      (SELECT COUNT(*) FROM jarvis.users) AS users,
      (SELECT secret_value FROM jarvis.app_secrets WHERE secret_name = 'master_key') AS master_key,
      (SELECT secret_value FROM jarvis.app_secrets WHERE secret_name = 'signup_invite') AS signup_invite`).first<{
        users: number | string; master_key: string; signup_invite: string;
      }>();
  } catch (e) {
    console.error("JARVIS database initialization failed", e);
    return new Response(JSON.stringify({ error: "JARVIS database unavailable", code: "database_unavailable" }), {
      status: 503, headers: { "content-type": "application/json" },
    });
  }
  if (!bootstrap?.master_key || !bootstrap.signup_invite) {
    return new Response(JSON.stringify({ error: "JARVIS private schema is not initialized", code: "database_not_initialized" }), {
      status: 503, headers: { "content-type": "application/json" },
    });
  }
  // Browser requests and OAuth cookies are scoped to the owner's verified
  // InfinityFree origin. Environment overrides support a future hostname move.
  const allowed = Deno.env.get("JARVIS_ALLOWED_ORIGINS") ?? OWNER_FRONTEND_ORIGIN;
  const env = {
    DB: database,
    MASTER_KEY: Deno.env.get("JARVIS_MASTER_KEY") ?? bootstrap.master_key,
    ALLOWED_ORIGINS: allowed,
    ALLOW_REGISTRATION: Deno.env.get("JARVIS_ALLOW_REGISTRATION") ?? (Number(bootstrap.users) === 0 ? "true" : "false"),
    REGISTRATION_INVITE_CODE: Deno.env.get("JARVIS_REGISTRATION_INVITE_CODE") ?? bootstrap.signup_invite,
    LONG_POLL_MS: Deno.env.get("JARVIS_LONG_POLL_MS") ?? "20000",
    FRONTEND_ORIGIN: Deno.env.get("JARVIS_FRONTEND_ORIGIN") ?? OWNER_FRONTEND_ORIGIN,
    CRON_SECRET: Deno.env.get("JARVIS_CRON_SECRET"),
    OPENAI_OAUTH_CLIENT_ID: Deno.env.get("OPENAI_OAUTH_CLIENT_ID"),
    OPENAI_OAUTH_CLIENT_SECRET: Deno.env.get("OPENAI_OAUTH_CLIENT_SECRET"),
    OPENAI_OAUTH_REDIRECT_URI: Deno.env.get("OPENAI_OAUTH_REDIRECT_URI"),
    LATEST_AGENT_VERSION: Deno.env.get("LATEST_AGENT_VERSION"),
    LATEST_AGENT_URL: Deno.env.get("LATEST_AGENT_URL"),
    LATEST_AGENT_SHA256: Deno.env.get("LATEST_AGENT_SHA256"),
  };
  const ctx = { waitUntil: (promise: Promise<unknown>) => {
    if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(promise);
    else promise.catch((e) => console.error("Background operation failed", e));
  } };
  try { return await app.fetch(request, env as any, ctx as any); }
  catch (e) {
    console.error("JARVIS Supabase adapter error", e);
    return new Response(JSON.stringify({ error: "Backend unavailable", code: "supabase_unavailable" }), {
      status: 503, headers: { "content-type": "application/json" },
    });
  }
});
