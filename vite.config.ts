import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

function devApiProxy(): Plugin {
  return {
    name: "reflow-dev-api-proxy",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url ?? "";
        if (url.startsWith("/api/byok/")) {
          const auth = req.headers["authorization"];
          if (!auth || !String(auth).trim()) {
            res.statusCode = 401;
            res.setHeader("Content-Type", "application/json");
            res.setHeader("Access-Control-Allow-Origin", "*");
            res.end(JSON.stringify({ error: "Missing visitor API key" }));
            return;
          }
          const isMinimax = url.startsWith("/api/byok/minimax/");
          const isGemini = url.startsWith("/api/byok/gemini/");
          if (!isMinimax && !isGemini) {
            res.statusCode = 404;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ error: "Unknown BYOK route" }));
            return;
          }
          const targetBase = isMinimax
            ? "https://api.minimax.io/"
            : "https://generativelanguage.googleapis.com/";
          const subPath = url.replace(/^\/api\/byok\/(minimax|gemini)\//, "");
          const chunks: Buffer[] = [];
          for await (const chunk of req) chunks.push(chunk as Buffer);
          const body = chunks.length ? Buffer.concat(chunks) : undefined;
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 10000);
          try {
            const upstream = await fetch(targetBase + subPath, {
              method: req.method,
              headers: {
                Authorization: String(auth),
                "Content-Type": String(req.headers["content-type"] ?? "application/json"),
              },
              body: req.method === "GET" || req.method === "HEAD" ? undefined : body,
              signal: ctrl.signal,
            });
            res.statusCode = upstream.status;
            res.setHeader("Content-Type", upstream.headers.get("content-type") ?? "application/json");
            res.setHeader("Access-Control-Allow-Origin", "*");
            res.end(await upstream.text());
          } catch (err) {
            res.statusCode = 504;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ error: String(err) }));
          } finally {
            clearTimeout(timer);
          }
          return;
        }
        next();
      });
    },
  };
}

export default defineConfig({
  root: path.resolve(rootDir, "frontend"),
  publicDir: path.resolve(rootDir, "frontend/public"),
  plugins: [react(), tailwindcss(), devApiProxy()],
  resolve: {
    alias: {
      "@lib": path.resolve(rootDir, "lib"),
      "@seed": path.resolve(rootDir, "seed"),
    },
  },
  build: {
    outDir: path.resolve(rootDir, "dist"),
    emptyOutDir: true,
  },
});
