// Starts all 3 Reflow Open Agentic Web origins locally with full CORS headers:
//   - Host (Vite + dev API proxy): http://127.0.0.1:5173
//   - Ergonomics peer (static):    http://127.0.0.1:5174
//   - Lexicon peer (static):       http://127.0.0.1:5175
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildOrigins } from "./build-origins.mjs";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
};

function startStaticOrigin(name, dir, port) {
  const absDir = path.resolve(rootDir, dir);
  const server = http.createServer((req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("X-Content-Type-Options", "nosniff");

    if (req.method === "OPTIONS") {
      res.statusCode = 204;
      res.end();
      return;
    }

    const reqUrl = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);
    let relPath = decodeURIComponent(reqUrl.pathname);
    if (relPath === "/" || relPath === "") relPath = "/index.html";
    const resolved = path.resolve(absDir, "." + relPath);

    if (!resolved.startsWith(absDir) || !fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
      res.statusCode = 404;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify({ error: `Not found on ${name}: ${relPath}` }));
      return;
    }

    const ext = path.extname(resolved).toLowerCase();
    res.statusCode = 200;
    res.setHeader("Content-Type", MIME_TYPES[ext] ?? "application/octet-stream");
    fs.createReadStream(resolved).pipe(res);
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
}

await buildOrigins();

const ergServer = await startStaticOrigin("reflow-ergonomics", "origins/ergonomics", 5174);
const lexServer = await startStaticOrigin("reflow-lexicon", "origins/lexicon", 5175);

console.log("Reflow local 3-origin environment ready:");
console.log("  Host:       http://127.0.0.1:5173");
console.log("  Ergonomics: http://127.0.0.1:5174");
console.log("  Lexicon:    http://127.0.0.1:5175");

const viteBin = path.join(rootDir, "node_modules/.bin/vite");
const viteProc = spawn(viteBin, ["--config", "vite.config.ts"], {
  cwd: rootDir,
  stdio: "inherit",
  env: {
    ...process.env,
    VITE_ERGONOMICS_ORIGIN: "http://127.0.0.1:5174",
    VITE_LEXICON_ORIGIN: "http://127.0.0.1:5175",
  },
});

function shutdown(signal) {
  if (!viteProc.killed) viteProc.kill(signal);
  ergServer.close();
  lexServer.close();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

viteProc.on("exit", (code) => {
  ergServer.close();
  lexServer.close();
  process.exit(code ?? 0);
});
