// Cloudflare Pages Worker (_worker.js) for reflow-host.
// Implements:
//   1. Strict Spec §4 BYOK passthrough proxy (/api/byok/minimax/*, /api/byok/gemini/*)
//      - Forwards visitor's Authorization header untouched; NEVER substitutes a server key.
//      - Missing Authorization returns HTTP 401 immediately.
//   2. Live Federal Register body fetcher (/api/fedreg-body?doc=YYYY-NNNNN) with ACAO: *
//   3. Static asset serving via env.ASSETS.fetch(request)

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
}

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS,
    },
  });
}

function stripHtmlParagraphs(rawHtml: string): string[] {
  const withoutScripts = rawHtml.replace(
    /<(script|style|sup|nav|footer|header)[^>]*>[\s\S]*?<\/\1>/gi,
    " ",
  );
  const paras: string[] = [];
  const re = /<p[^>]*>([\s\S]*?)<\/p>/gi;
  for (let m = re.exec(withoutScripts); m !== null; m = re.exec(withoutScripts)) {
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

async function handleByokProxy(request: Request, url: URL): Promise<Response> {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const auth = request.headers.get("Authorization")?.trim();
  if (!auth) {
    return jsonResponse(
      { error: "Missing Authorization header. This Spec §4 proxy never supplies a server key." },
      401,
    );
  }

  let upstreamBase = "";
  let subPath = "";
  if (url.pathname.startsWith("/api/byok/minimax/")) {
    upstreamBase = "https://api.minimax.io/";
    subPath = url.pathname.slice("/api/byok/minimax/".length);
  } else if (url.pathname.startsWith("/api/byok/gemini/")) {
    upstreamBase = "https://generativelanguage.googleapis.com/";
    subPath = url.pathname.slice("/api/byok/gemini/".length);
  } else {
    return jsonResponse({ error: "Unknown BYOK proxy provider route." }, 404);
  }

  // Only allow safe LLM inference subpaths.
  const allowedSubPath = /^(v1|v1beta\/openai)\/(chat\/completions|models)$/.test(subPath);
  if (!allowedSubPath) {
    return jsonResponse({ error: `Disallowed proxy path: ${subPath}` }, 403);
  }

  const targetUrl = upstreamBase + subPath + url.search;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const upstreamRes = await fetch(targetUrl, {
      method: request.method,
      headers: {
        Authorization: auth,
        "Content-Type": request.headers.get("Content-Type") ?? "application/json",
      },
      body:
        request.method === "GET" || request.method === "HEAD" ? undefined : await request.text(),
      signal: ctrl.signal,
    });

    const text = await upstreamRes.text();
    return new Response(text, {
      status: upstreamRes.status,
      headers: {
        "Content-Type": upstreamRes.headers.get("Content-Type") ?? "application/json",
        ...CORS_HEADERS,
      },
    });
  } catch (err) {
    return jsonResponse({ error: `Upstream timeout or error: ${String(err)}` }, 504);
  } finally {
    clearTimeout(timer);
  }
}

async function handleFedRegBody(url: URL): Promise<Response> {
  const docNum = (url.searchParams.get("doc") ?? "2026-25756").trim();
  if (!/^\d{4}-\d{5,6}$/.test(docNum)) {
    return jsonResponse({ error: "Invalid Federal Register document number format." }, 400);
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const metaRes = await fetch(
      `https://www.federalregister.gov/api/v1/documents/${encodeURIComponent(docNum)}.json`,
      { signal: ctrl.signal },
    );
    if (!metaRes.ok) {
      return jsonResponse(
        { error: `Federal Register metadata HTTP ${metaRes.status}` },
        metaRes.status,
      );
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

    return jsonResponse({
      id: `fedreg-${meta.document_number}`,
      source: "federal-register",
      documentNumber: meta.document_number,
      title: meta.title,
      agencyOrDomain: (meta.agencies ?? []).map((a) => a.name).join(", "),
      publishedDate: meta.publication_date,
      commentCloseDate: meta.comments_close_on ?? null,
      sourceUrl: meta.html_url,
      paragraphs,
    });
  } catch (err) {
    return jsonResponse({ error: `Federal Register fetch failed: ${String(err)}` }, 502);
  } finally {
    clearTimeout(timer);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/byok/")) {
      return handleByokProxy(request, url);
    }
    if (url.pathname === "/api/fedreg-body") {
      if (request.method === "OPTIONS")
        return new Response(null, { status: 204, headers: CORS_HEADERS });
      return handleFedRegBody(url);
    }
    if (url.pathname === "/api/health") {
      return jsonResponse({ status: "ok", service: "reflow-host", spec: "MVP 0.3" });
    }
    return env.ASSETS.fetch(request);
  },
};
