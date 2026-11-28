import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
await build({
  entryPoints: [path.join(root, "apps/cloud-control-plane/src/index.ts")],
  bundle: true, format: "esm", platform: "neutral", target: "es2022", minify: true,
  outfile: path.join(root, "supabase/functions/jarvis-api/app.js"),
  plugins: [{ name: "supabase-api-no-static", setup(b) {
    b.onResolve({ filter: /\/static$/ }, () => ({ path: "static", namespace: "jarvis-stub" }));
    b.onLoad({ filter: /.*/, namespace: "jarvis-stub" }, () => ({ contents: "export const ASSETS = {};", loader: "js" }));
  } }],
});
console.log("Supabase Edge Function application bundle → supabase/functions/jarvis-api/app.js");
