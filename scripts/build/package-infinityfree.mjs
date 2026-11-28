/** Build a deployable static dashboard archive; no Worker code or secret is included. */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
// Default to the owner's verified Supabase deployment; explicit env override
// keeps test and future migrations possible without editing source files.
const api = process.env.JARVIS_PUBLIC_API_URL ?? "https://tparztygbjsvtirithal.supabase.co/functions/v1/jarvis-api";
if (api) {
  const url = new URL(api);
  if (url.protocol !== "https:" || !url.hostname || url.username || url.password || url.search || url.hash) {
    throw new Error("JARVIS_PUBLIC_API_URL must be an HTTPS function URL without credentials, query or fragment");
  }
}

const env = { ...process.env, VITE_API_URL: api.replace(/\/$/, "") };
const command = process.platform === "win32" ? "npm.cmd" : "npm";
const build = spawnSync(command, ["-w", "@jarvis/web-dashboard", "run", "build"], { cwd: root, env, stdio: "inherit" });
if (build.status !== 0) throw new Error(`Dashboard build failed (${build.status})`);

const dist = path.join(root, "apps/web-dashboard/dist");
const index = fs.readFileSync(path.join(dist, "index.html"), "utf8");
if (!/<div id="root"><\/div>/.test(index) || !/assets\//.test(index)) throw new Error("Dashboard build did not produce a Vite SPA");
if (!fs.existsSync(path.join(dist, "assets")) || !fs.readdirSync(path.join(dist, "assets")).some((f) => f.endsWith(".js"))) {
  throw new Error("Dashboard JavaScript assets are missing");
}

fs.writeFileSync(path.join(dist, ".htaccess"), `# JARVIS OMEGA - InfinityFree / Apache static SPA\nOptions -Indexes\n<IfModule mod_rewrite.c>\n  RewriteEngine On\n  RewriteCond %{REQUEST_FILENAME} !-f\n  RewriteCond %{REQUEST_FILENAME} !-d\n  RewriteRule ^ index.html [L]\n</IfModule>\n<IfModule mod_headers.c>\n  Header always set X-Content-Type-Options "nosniff"\n  Header always set Referrer-Policy "no-referrer"\n  <FilesMatch "^(index\\.html|\\.htaccess)$">\n    Header always set Cache-Control "no-cache, must-revalidate"\n  </FilesMatch>\n</IfModule>\n`);
fs.writeFileSync(path.join(dist, "config.js"), `// Public endpoint only. Edit after upload if the Supabase project changes.\nwindow.JARVIS_CONFIG = { apiBaseUrl: ${JSON.stringify(api.replace(/\/$/, ""))} };\n`);

const outfile = path.join(root, "dist", "JARVIS-Omega-InfinityFree-htdocs.zip");
fs.mkdirSync(path.dirname(outfile), { recursive: true });
// `zip` updates existing archives in place; drop only our previous generated archive
// so obsolete hashed JavaScript bundles never remain in a new release.
if (fs.existsSync(outfile)) fs.unlinkSync(outfile);
// The archive contains only files under dist, not a wrapping directory.
const entries = fs.readdirSync(dist, { withFileTypes: true }).filter((e) => e.name !== ".DS_Store").map((e) => e.name);
const zip = spawnSync("zip", ["-qr", outfile, ...entries], { cwd: dist, stdio: "inherit" });
if (zip.status !== 0) {
  if (process.platform === "win32") throw new Error("Run the InfinityFree packager from Linux or install the zip utility");
  throw new Error(`zip failed (${zip.status})`);
}
console.log(`InfinityFree static frontend: ${outfile} (${Math.round(fs.statSync(outfile).size / 1024)} KiB)`);
console.log(api ? `Supabase API base: ${api}` : "Supabase API base not yet configured. Set apiBaseUrl in htdocs/config.js before sign-in.");
