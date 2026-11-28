import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const folder = path.join(root, "dist/master");
fs.mkdirSync(folder, { recursive: true });
await build({
  entryPoints: [path.join(root, "apps/master-cli/src/index.ts")], bundle: true, platform: "node", target: "node22", format: "cjs",
  minify: false, outfile: path.join(folder, "master.cjs"), logLevel: "warning",
});
fs.writeFileSync(path.join(folder, "jarvis.cmd"), "@echo off\r\n\"%~dp0..\\runtime\\node.exe\" \"%~dp0..\\app\\master.cjs\" %*\r\n");
fs.writeFileSync(path.join(folder, "aryan.cmd"), "@echo off\r\n\"%~dp0..\\runtime\\node.exe\" \"%~dp0..\\app\\master.cjs\" %*\r\n");
console.log("Master CLI bundle → dist/master/master.cjs");
