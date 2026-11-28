/** Server-side ChatGPT OAuth and Responses integration for the hosted dashboard.
 * This is deliberately independent of each Windows PC's local Codex login.
 * Do not substitute the open-source loopback/dynamic client for a hosted site's approved client ID.
 */
import type { AuthedUser } from "./auth";
import { audit, b64decode, b64url, clientIp, decryptSecret, encryptSecret, HttpError,
  now, randomBytes, rateLimit, readJson, sha256Hex, timingSafeEqual, type Env } from "./lib";
import { createTask, listDevices } from "./store";

const ISSUER = "https://auth.openai.com";
const AUTHORIZE = `${ISSUER}/api/accounts/authorize`;
const TOKEN = `${ISSUER}/api/accounts/oauth/token`;
const JWKS = `${ISSUER}/.well-known/jwks.json`;
const RESOURCE = "https://api.openai.com/v1";
const SCOPES = "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct";
const CALLBACK_PATH = "/api/ai/connect/callback";
const COOKIE_NAME = "jarvis_ai_oauth_state";
const OAUTH_TTL = 10 * 60_000;

type Connection = {
  user_id: string; client_id: string; subject: string; access_token_enc: string;
  refresh_token_enc: string | null; granted_scopes: string; expires_at: number; connected_at: number;
};

const configured = (env: Env) => !!env.OPENAI_OAUTH_CLIENT_ID?.startsWith("oaiapp_");
const scopesPermitAI = (s: string) => s.split(/\s+/).includes("chatgpt.tokens.use.direct") && s.split(/\s+/).includes("resource.invoke");
const cookie = (value: string, age: number, path = CALLBACK_PATH, crossSite = false) =>
  `${COOKIE_NAME}=${value}; Path=${path}; HttpOnly; Secure; SameSite=${crossSite ? "None" : "Lax"}; Max-Age=${age}`;
const readCookie = (req: Request) => (req.headers.get("cookie") ?? "").split(";").map((s) => s.trim())
  .find((s) => s.startsWith(COOKIE_NAME + "="))?.slice(COOKIE_NAME.length + 1) ?? "";

function settingsRedirect(req: Request, env: Env, outcome: "connected" | "error" | "denied") {
  const u = new URL(req.url);
  const target = env.FRONTEND_ORIGIN?.replace(/\/$/, "") || u.origin;
  const callbackPath = env.OPENAI_OAUTH_REDIRECT_URI ? new URL(env.OPENAI_OAUTH_REDIRECT_URI).pathname : `${req.headers.get("x-jarvis-api-prefix") ?? ""}${CALLBACK_PATH}`;
  return new Response(null, { status: 302, headers: {
    location: `${target}/#/settings?chatgpt=${outcome}`,
    "set-cookie": cookie("", 0, callbackPath, callbackPath !== CALLBACK_PATH), "cache-control": "no-store", "referrer-policy": "no-referrer",
  } });
}

async function getConnection(env: Env, userId: string) {
  return env.DB.prepare("SELECT * FROM ai_oauth_connections WHERE user_id = ?").bind(userId).first<Connection>();
}

export async function aiStatus(env: Env, user: AuthedUser) {
  const c = await getConnection(env, user.id);
  return { configured: configured(env), connected: !!c,
    enabled: !!c && scopesPermitAI(c.granted_scopes),
    clientId: configured(env) ? env.OPENAI_OAUTH_CLIENT_ID : null,
    connectedAt: c?.connected_at ?? null };
}

export async function beginChatgptConnect(req: Request, env: Env, user: AuthedUser): Promise<Response> {
  if (!configured(env)) throw new HttpError(503, "The approved Sign in with ChatGPT client ID is not configured on this Worker.", "oauth_not_configured");
  await rateLimit(env, `ai-connect:${user.id}`, 10, 3600);
  const origin = new URL(req.url).origin;
  const callback = env.OPENAI_OAUTH_REDIRECT_URI ?? `${origin}${req.headers.get("x-jarvis-api-prefix") ?? ""}${CALLBACK_PATH}`;
  if (new URL(callback).origin !== origin || !callback.endsWith(CALLBACK_PATH))
    throw new HttpError(500, "OAuth callback must be the registered URL on this Worker origin");

  const state = b64url(randomBytes(32));
  const verifier = b64url(randomBytes(48));
  const nonce = b64url(randomBytes(32));
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  await env.DB.prepare("INSERT INTO ai_oauth_transactions (state_hash,user_id,session_id,verifier_enc,nonce,redirect_uri,expires_at) VALUES (?,?,?,?,?,?,?)")
    .bind(await sha256Hex(state), user.id, user.sessionId, await encryptSecret(env, verifier), nonce, callback, now() + OAUTH_TTL).run();

  const url = new URL(AUTHORIZE);
  for (const [k, v] of Object.entries({
    client_id: env.OPENAI_OAUTH_CLIENT_ID!, redirect_uri: callback, response_type: "code", scope: SCOPES,
    resource: RESOURCE, state, nonce, code_challenge_method: "S256", code_challenge: challenge,
  })) url.searchParams.set(k, v);
  return new Response(JSON.stringify({ url: url.href }), { headers: {
    "content-type": "application/json", "cache-control": "no-store",
    "set-cookie": cookie(state, 600, new URL(callback).pathname, new URL(callback).pathname !== CALLBACK_PATH),
  } });
}

function decodeJwtPart(raw: string) {
  try { return JSON.parse(new TextDecoder().decode(b64decode(raw))); }
  catch { throw new HttpError(401, "Invalid OpenAI identity token"); }
}

async function verifyIdToken(idToken: string, clientId: string, nonce: string): Promise<string> {
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new HttpError(401, "OpenAI identity token is malformed");
  const header = decodeJwtPart(parts[0]);
  const claims = decodeJwtPart(parts[1]);
  if (header.alg !== "RS256" || typeof header.kid !== "string") throw new HttpError(401, "Unsupported OpenAI identity token signature");
  if (claims.iss !== ISSUER || !(typeof claims.aud === "string" ? claims.aud === clientId : Array.isArray(claims.aud) && claims.aud.includes(clientId)) ||
      claims.nonce !== nonce || typeof claims.sub !== "string" || !claims.sub ||
      typeof claims.exp !== "number" || claims.exp * 1000 <= now() ||
      typeof claims.iat !== "number" || claims.iat * 1000 > now() + 60_000) {
    throw new HttpError(401, "OpenAI identity token failed validation");
  }
  const r = await fetch(JWKS, { headers: { accept: "application/json" } });
  if (!r.ok) throw new HttpError(502, "Could not retrieve OpenAI signing keys");
  const jwks = await r.json() as { keys?: JsonWebKey[] };
  const jwk = jwks.keys?.find((key) => (key as any).kid === header.kid && key.kty === "RSA");
  if (!jwk) throw new HttpError(401, "OpenAI identity signing key was not found");
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64decode(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  if (!valid) throw new HttpError(401, "OpenAI identity token signature is invalid");
  return claims.sub;
}

async function exchangeToken(env: Env, fields: Record<string, string>): Promise<any> {
  const data = new URLSearchParams(fields);
  const headers = new Headers({ "content-type": "application/x-www-form-urlencoded" });
  // Support approved confidential clients using HTTP Basic; public clients need no secret.
  if (env.OPENAI_OAUTH_CLIENT_SECRET) {
    headers.set("authorization", "Basic " + btoa(`${env.OPENAI_OAUTH_CLIENT_ID}:${env.OPENAI_OAUTH_CLIENT_SECRET}`));
    data.delete("client_id");
  }
  const response = await fetch(TOKEN, { method: "POST", headers, body: data });
  if (!response.ok) throw new HttpError(502, `OpenAI OAuth token exchange failed (${response.status}). Restart sign-in.`, "oauth_exchange_failed");
  const body = await response.json() as any;
  if (!body.access_token || typeof body.expires_in !== "number") throw new HttpError(502, "OpenAI returned an incomplete token response");
  return body;
}

export async function chatgptCallback(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const state = url.searchParams.get("state") ?? "";
  const saved = readCookie(req);
  if (!state || !saved || !timingSafeEqual(state, saved)) return settingsRedirect(req, env, "error");
  const stateHash = await sha256Hex(state);
  const transaction = await env.DB.prepare("SELECT * FROM ai_oauth_transactions WHERE state_hash = ?").bind(stateHash).first<any>();
  // Consume before network I/O so a callback code cannot be replayed.
  if (transaction) await env.DB.prepare("DELETE FROM ai_oauth_transactions WHERE state_hash = ?").bind(stateHash).run();
  const expectedCallback = env.OPENAI_OAUTH_REDIRECT_URI ?? `${url.origin}${req.headers.get("x-jarvis-api-prefix") ?? ""}${CALLBACK_PATH}`;
  if (!transaction || transaction.expires_at < now() || transaction.redirect_uri !== expectedCallback) return settingsRedirect(req, env, "error");
  const session = await env.DB.prepare("SELECT 1 FROM sessions WHERE id = ? AND user_id = ? AND expires_at > ?")
    .bind(transaction.session_id, transaction.user_id, now()).first();
  if (!session) return settingsRedirect(req, env, "error");
  if (url.searchParams.has("error")) return settingsRedirect(req, env, "denied");
  const code = url.searchParams.get("code");
  if (!code || !configured(env)) return settingsRedirect(req, env, "error");
  try {
    const result = await exchangeToken(env, {
      grant_type: "authorization_code", client_id: env.OPENAI_OAUTH_CLIENT_ID!, code,
      code_verifier: await decryptSecret(env, transaction.verifier_enc),
      redirect_uri: transaction.redirect_uri, resource: RESOURCE,
    });
    const subject = await verifyIdToken(result.id_token ?? "", env.OPENAI_OAUTH_CLIENT_ID!, transaction.nonce);
    const scope = String(result.scope ?? "");
    await env.DB.prepare(`INSERT INTO ai_oauth_connections
      (user_id,client_id,subject,access_token_enc,refresh_token_enc,granted_scopes,expires_at,connected_at)
      VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET
      client_id=excluded.client_id,subject=excluded.subject,access_token_enc=excluded.access_token_enc,
      refresh_token_enc=excluded.refresh_token_enc,granted_scopes=excluded.granted_scopes,
      expires_at=excluded.expires_at,connected_at=excluded.connected_at`)
      .bind(transaction.user_id, env.OPENAI_OAUTH_CLIENT_ID!, subject, await encryptSecret(env, result.access_token),
        result.refresh_token ? await encryptSecret(env, result.refresh_token) : null,
        scope, now() + result.expires_in * 1000, now()).run();
    await audit(env, transaction.user_id, "user", "ai.chatgpt_connected", { scopesGranted: scope.split(/\s+/) });
    return settingsRedirect(req, env, "connected");
  } catch (e) {
    console.error("OpenAI callback rejected", e instanceof Error ? e.message : "unknown error");
    return settingsRedirect(req, env, "error");
  }
}

export async function disconnectChatgpt(req: Request, env: Env, user: AuthedUser) {
  await env.DB.prepare("DELETE FROM ai_oauth_connections WHERE user_id = ?").bind(user.id).run();
  await audit(env, user.id, "user", "ai.chatgpt_disconnected", {}, clientIp(req));
  return { ok: true };
}

async function bearerForAI(env: Env, user: AuthedUser): Promise<string> {
  const c = await getConnection(env, user.id);
  if (!c) throw new HttpError(409, "Connect ChatGPT under Settings to use cloud AI.", "chatgpt_not_connected");
  if (!scopesPermitAI(c.granted_scopes)) throw new HttpError(403, "ChatGPT plan usage permission was not granted. Reconnect and approve AI access.", "ai_scope_missing");
  if (c.expires_at > now() + 120_000) return decryptSecret(env, c.access_token_enc);
  if (!c.refresh_token_enc) throw new HttpError(401, "ChatGPT connection expired. Reconnect from Settings.", "ai_reauth_required");
  const result = await exchangeToken(env, { grant_type: "refresh_token", client_id: c.client_id,
    refresh_token: await decryptSecret(env, c.refresh_token_enc), resource: RESOURCE });
  const granted = String(result.scope ?? c.granted_scopes);
  if (!scopesPermitAI(granted)) throw new HttpError(403, "ChatGPT no longer grants plan usage. Reconnect from Settings.");
  await env.DB.prepare("UPDATE ai_oauth_connections SET access_token_enc=?, refresh_token_enc=?, granted_scopes=?, expires_at=? WHERE user_id=?")
    .bind(await encryptSecret(env, result.access_token),
      result.refresh_token ? await encryptSecret(env, result.refresh_token) : c.refresh_token_enc,
      granted, now() + result.expires_in * 1000, user.id).run();
  return result.access_token;
}

async function openaiRequest(token: string, path: string, init: RequestInit = {}) {
  const r = await fetch(`${RESOURCE}${path}`, { ...init, headers: {
    authorization: `Bearer ${token}`, ...init.headers,
  } });
  if (!r.ok) {
    const description = (await r.text()).slice(0, 500);
    console.warn("OpenAI API rejected request", r.status, description);
    throw new HttpError(r.status === 401 ? 401 : 502, `OpenAI request failed (${r.status}). Check your ChatGPT connection and plan eligibility.`, "openai_request_failed");
  }
  return r;
}

export async function aiModels(env: Env, user: AuthedUser) {
  const token = await bearerForAI(env, user);
  const r = await openaiRequest(token, "/models");
  const data = await r.json() as any;
  const models = (data.models ?? data.data ?? []).filter((m: any) => m.visibility === "list" || m.visibility == null)
    .map((m: any) => ({ id: String(m.slug ?? m.id), name: String(m.display_name ?? m.name ?? m.slug ?? m.id) }))
    .filter((m: any) => m.id && m.id !== "undefined");
  return { models };
}

async function completedResponse(r: Response): Promise<any> {
  // ChatGPT-plan sharing requires stream:true even when this dashboard route awaits the final event.
  if (!r.body) throw new HttpError(502, "OpenAI returned no response stream");
  const reader = r.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let completed: any = null;
  let failure: any = null;
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 2 * 1024 * 1024) throw new HttpError(502, "OpenAI response was too large");
      buffer += decoder.decode(value, { stream: true }).replace(/\r/g, "");
      let end: number;
      while ((end = buffer.indexOf("\n\n")) !== -1) {
        const event = buffer.slice(0, end).replace(/\r/g, "");
        buffer = buffer.slice(end + 2);
        const data = event.split("\n").filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).join("\n");
        if (!data || data === "[DONE]") continue;
        let parsed: any;
        try { parsed = JSON.parse(data); } catch { continue; }
        if (parsed.type === "response.completed") completed = parsed.response;
        if (parsed.type === "response.failed") failure = parsed.response?.error ?? parsed;
      }
    }
  } finally { reader.releaseLock(); }
  if (failure) throw new HttpError(502, `OpenAI inference failed: ${String(failure.message ?? failure.code ?? "unknown").slice(0, 200)}`);
  if (!completed) throw new HttpError(502, "OpenAI stream ended without a completed response");
  return completed;
}

const SAFE_ACTIONS = new Set(["system.info", "apps.list", "apps.refresh", "files.list", "files.search", "memory.list", "message.show"]);
const ALL_ACTIONS = new Set([...SAFE_ACTIONS, "memory.add", "memory.delete", "files.read", "files.delete", "files.fetch",
  "files.put", "files.fetch_chunk", "files.put_chunk", "files.put_commit", "terminal.exec", "power.shutdown",
  "power.restart", "power.sleep", "power.lock", "power.cancel", "screen.capture"]);

const TOOL = [{ type: "namespace", name: "jarvis", description: "Issue audited commands to computers paired with this JARVIS account.", tools: [{
  type: "function", name: "device_action", description: "Queue an authorized action on a connected PC. Returns a task ID; queued is not completed. Some actions require user opt-in and PC permissions.",
  parameters: { type: "object", properties: {
    device_id: { type: "string", description: "Exact ID of a listed connected device" },
    action: { type: "string", enum: [...ALL_ACTIONS] },
    args_json: { type: "string", description: "JSON object string of action arguments, e.g. '{\"title\":\"JARVIS\",\"body\":\"Hello\"}' for message.show or '{}' for none." },
  }, required: ["device_id", "action", "args_json"], additionalProperties: false },
}]}];

export async function cloudChat(req: Request, env: Env, user: AuthedUser) {
  if (user.automationPaused) throw new HttpError(423, "Automation is paused. Resume it before sending commands.");
  await rateLimit(env, `ai-chat:${user.id}`, 60, 3600);
  const body = await readJson<any>(req, 32 * 1024);
  const prompt = String(body.prompt ?? "").trim().slice(0, 6000);
  if (!prompt) throw new HttpError(400, "Enter a message for cloud AI");
  const model = String(body.model ?? "");
  if (!/^[a-zA-Z0-9_.-]{2,100}$/.test(model)) throw new HttpError(400, "Choose a model from the available ChatGPT model list");
  const token = await bearerForAI(env, user);
  const devices = await listDevices(env, user.id);
  const deviceSummary = devices.map((d) => ({ id: d.id, name: d.name, online: d.online, os: d.os }));
  const history = (Array.isArray(body.history) ? body.history.slice(-12) : [])
    .filter((h: any) => ["user", "assistant"].includes(h.role) && typeof h.content === "string")
    .map((h: any) => ({ role: h.role, content: h.content.slice(0, 3000) }));
  const input: any[] = [...history, { role: "user", content: prompt }];
  const allowSensitive = body.allowSensitive === true;
  const dispatched: { taskId: string; action: string; device: string }[] = [];
  const instructions = `You are JARVIS OMEGA's cloud-based AI, speaking with a direct, witty, professional tone. Your tools ONLY queue actions to the user's paired PCs. Never claim a queued action has finished. Keep replies concise and clear. Current devices: ${JSON.stringify(deviceSummary)}. Do not invent device IDs. Actions involving power, files with content, terminal, screen, or memory changes may require explicit user approval and local PC permissions. Do not expose secrets. Ask which PC if ambiguous.`;
  for (let step = 0; step < 2; step++) {
    const response = await openaiRequest(token, "/responses", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ model, store: false, stream: true, instructions, input, tools: TOOL }),
    });
    const result = await completedResponse(response);
    const calls = (result.output ?? []).filter((o: any) => o.type === "function_call");
    const answer = (result.output ?? []).flatMap((o: any) => o.type === "message" ? (o.content ?? []).filter((c: any) => c.type === "output_text").map((c: any) => c.text) : []).join("\n");
    if (!calls.length) return { reply: answer || "No action required.", dispatched };
    input.push(...result.output);
    for (const call of calls.slice(0, 6)) {
      let output: any;
      try {
        const args = JSON.parse(call.arguments ?? "{}");
        if (call.name !== "device_action" && call.name !== "jarvis.device_action") throw new Error("Unknown tool");
        const device = devices.find((d) => d.id === args.device_id);
        if (!device) throw new Error("Device is not paired with this account");
        if (!device.online) throw new Error("Device is offline");
        if (!ALL_ACTIONS.has(args.action)) throw new Error("Unsupported action");
        if (!allowSensitive && !SAFE_ACTIONS.has(args.action)) throw new Error("Enable sensitive controls for this chat request first");
        const actionArgs = JSON.parse(args.args_json ?? "{}");
        if (typeof actionArgs !== "object" || Array.isArray(actionArgs) || actionArgs === null || JSON.stringify(actionArgs).length > 8000)
          throw new Error("Action arguments are invalid or too large");
        const queued = await createTask(env, { userId: user.id, prompt: `Cloud AI: ${args.action}`,
          target: device.id, source: "text", kind: "control", controlAction: args.action,
          controlArgs: actionArgs, defaultDeviceId: user.settings.defaultDeviceId, ip: clientIp(req),
        });
        output = { status: "queued", taskId: queued.task.id, device: device.name };
        dispatched.push({ taskId: queued.task.id, action: args.action, device: device.name });
      } catch (e: any) { output = { error: String(e.message ?? "Unable to queue action") }; }
      input.push({ type: "function_call_output", call_id: call.call_id, output: JSON.stringify(output) });
    }
    if (step === 1) return { reply: `Queued ${dispatched.length} action(s). Review the Tasks page for their actual results.`, dispatched };
  }
  return { reply: "No response returned", dispatched };
}
