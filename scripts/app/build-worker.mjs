import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

await build({
  entryPoints: [path.join(rootDir, "functions/worker.ts")],
  bundle: true,
  format: "esm",
  target: "es2022",
  outfile: path.join(rootDir, "dist/_worker.js"),
  platform: "browser",
  conditions: ["worker", "browser"],
});

console.log("Built dist/_worker.js");
