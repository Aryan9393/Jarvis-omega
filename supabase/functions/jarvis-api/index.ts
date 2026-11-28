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

Deno.serve(async (incoming: Request) => {
  const url = new URL(incoming.url);
  if (!url.pathname.startsWith(mount + "/api/") && url.pathname !== mount) {
    return new Response(JSON.stringify({ error: "Not found", code: "not_found" }), { status: 404,
      headers: { "content-type": "application/json" } });
  }
  url.pathname = url.pathname === mount ? "/api/health" : url.pathname.slice(mount.length);
  // Restore route path before request signing is validated: agent HMAC signs only /api/*.
  const headers = new Headers(incoming.headers);
  headers.set("x-jarvis-api-prefix", mount);
  const request = new Request(url.href, { method: incoming.method, headers,
    body: incoming.method === "GET" || incoming.method === "HEAD" ? null : incoming.body });
  const allowed = Deno.env.get("JARVIS_ALLOWED_ORIGINS") ?? "";
  const env = {
    DB: database,
    MASTER_KEY: Deno.env.get("JARVIS_MASTER_KEY") ?? "",
    ALLOWED_ORIGINS: allowed,
    ALLOW_REGISTRATION: Deno.env.get("JARVIS_ALLOW_REGISTRATION") ?? "false",
    REGISTRATION_INVITE_CODE: Deno.env.get("JARVIS_REGISTRATION_INVITE_CODE"),
    LONG_POLL_MS: Deno.env.get("JARVIS_LONG_POLL_MS") ?? "20000",
    FRONTEND_ORIGIN: Deno.env.get("JARVIS_FRONTEND_ORIGIN"),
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
