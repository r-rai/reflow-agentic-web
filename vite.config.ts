import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handleByokProxy } from "./lib/runtime/byok-proxy";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

function stripHtmlParagraphs(rawHtml: string): string[] {
  const withoutScripts = rawHtml.replace(
    /<(script|style|sup|nav|footer|header)[^>]*>[\s\S]*?<\/\1>/gi,
    " "
  );
  const paras: string[] = [];
  const re = /<p[^>]*>([\s\S]*?)<\/p>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(withoutScripts)) !== null) {
    const clean = m[1]
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&quot;/gi, '"')
      .replace(/&#x27;|&apos;/gi, "'")
      .replace(/&ldquo;|&rdquo;/gi, '"')
      .replace(/&lsquo;|&rsquo;/gi, "'")
      .replace(/\u200b/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (clean.length >= 160) {
      paras.push(clean);
      if (paras.length >= 5) break;
    }
  }
  return paras;
}

function extractCitations(text: string): string[] {
  const matches = text.match(/\b\d+\s+(?:CFR|U\.S\.C\.)\s*(?:§+\s*)?[\d.a-zA-Z()–-]+/g) ?? [];
  return [...new Set(matches.map((s) => s.replace(/[.,;:\s]+$/, "")))].slice(0, 6);
}

function devApiProxy(): Plugin {
  return {
    name: "reflow-dev-api-proxy",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const rawUrl = req.url ?? "";
        const parsedUrl = new URL(rawUrl, "http://127.0.0.1:5173");

        // Mirror Cloudflare Pages _headers for local Stage-1 CORS conformance checks
        if (
          parsedUrl.pathname === "/agent-manifest.json" ||
          parsedUrl.pathname === "/links.json" ||
          parsedUrl.pathname.endsWith(".network.json")
        ) {
          res.setHeader("Access-Control-Allow-Origin", "*");
          res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
          res.setHeader("Access-Control-Allow-Headers", "Content-Type");
        }

        if (parsedUrl.pathname === "/api/fedreg-body") {
          res.setHeader("Access-Control-Allow-Origin", "*");
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          if (req.method === "OPTIONS") {
            res.statusCode = 204;
            res.end();
            return;
          }
          const docNum = (parsedUrl.searchParams.get("doc") ?? "2026-25756").trim();
          if (!/^\d{4}-\d{5,6}$/.test(docNum)) {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: "Invalid Federal Register document number format." }));
            return;
          }
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 10000);
          try {
            const metaRes = await fetch(
              `https://www.federalregister.gov/api/v1/documents/${encodeURIComponent(docNum)}.json`,
              { signal: ctrl.signal }
            );
            if (!metaRes.ok) {
              res.statusCode = metaRes.status;
              res.end(JSON.stringify({ error: `Federal Register metadata HTTP ${metaRes.status}` }));
              return;
            }
            const meta = (await metaRes.json()) as {
              document_number: string;
              title: string;
              agencies?: Array<{ name: string }>;
              publication_date: string;
              comments_close_on: string | null;
              html_url: string;
              body_html_url?: string;
            };
            let paragraphs: Array<{ id: string; text: string; citations: string[] }> = [];
            if (meta.body_html_url) {
              const bodyRes = await fetch(meta.body_html_url, { signal: ctrl.signal });
              if (bodyRes.ok) {
                const html = await bodyRes.text();
                paragraphs = stripHtmlParagraphs(html).map((text, idx) => ({
                  id: `fr-${docNum}-p${idx + 1}`,
                  text,
                  citations: extractCitations(text),
                }));
              }
            }
            res.statusCode = 200;
            res.end(
              JSON.stringify({
                id: `fedreg-${meta.document_number}`,
                source: "federal-register",
                documentNumber: meta.document_number,
                title: meta.title,
                agencyOrDomain: (meta.agencies ?? []).map((a) => a.name).join(", "),
                publishedDate: meta.publication_date,
                commentCloseDate: meta.comments_close_on ?? null,
                sourceUrl: meta.html_url,
                paragraphs,
              })
            );
          } catch (err) {
            res.statusCode = 502;
            res.end(JSON.stringify({ error: `Federal Register fetch failed: ${String(err)}` }));
          } finally {
            clearTimeout(timer);
          }
          return;
        }

        if (parsedUrl.pathname.startsWith("/api/byok/")) {
          const method = req.method ?? "GET";
          const headers = new Headers();
          for (const [key, value] of Object.entries(req.headers)) {
            if (key.startsWith(":")) continue;
            if (Array.isArray(value)) {
              for (const item of value) headers.append(key, item);
            } else if (typeof value === "string") {
              headers.set(key, value);
            }
          }

          let body: string | undefined;
          if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
            const chunks: Buffer[] = [];
            for await (const chunk of req) {
              chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : (chunk as Buffer));
            }
            if (chunks.length > 0) {
              body = Buffer.concat(chunks).toString("utf8");
            }
          }

          const webRequest = new Request(parsedUrl, {
            method,
            headers,
            body,
          });
          const proxyRes = await handleByokProxy(webRequest, parsedUrl);
          res.statusCode = proxyRes.status;
          proxyRes.headers.forEach((value, key) => {
            res.setHeader(key, value);
          });
          const resBody = await proxyRes.arrayBuffer();
          res.end(resBody.byteLength > 0 ? Buffer.from(resBody) : undefined);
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
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: path.resolve(rootDir, "dist"),
    emptyOutDir: true,
  },
});
