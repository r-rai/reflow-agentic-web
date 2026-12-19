// Shared Spec §4 BYOK passthrough proxy handler using standard Web Fetch APIs.
// Used by both Cloudflare Pages Worker (functions/worker.ts) and Vite dev middleware (vite.config.ts).
// - Forwards visitor's Authorization header untouched; NEVER substitutes a server key.
// - Missing or blank Authorization returns HTTP 401 immediately.
// - Enforces provider routing and LLM inference subpath allowlist.

export const BYOK_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
};

const BYOK_ALLOWED_SUBPATH_RE = /^(v1|v1beta\/openai)\/(chat\/completions|models)$/;
const BYOK_TIMEOUT_MS = 10000;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...BYOK_CORS_HEADERS,
    },
  });
}

export async function handleByokProxy(
  request: Request,
  url: URL = new URL(request.url),
  fetchImpl: typeof fetch = fetch
): Promise<Response> {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: BYOK_CORS_HEADERS });
  }

  const auth = request.headers.get("Authorization")?.trim();
  if (!auth) {
    return jsonResponse(
      { error: "Missing Authorization header. This Spec §4 proxy never supplies a server key." },
      401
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
  const allowedSubPath = BYOK_ALLOWED_SUBPATH_RE.test(subPath);
  if (!allowedSubPath) {
    return jsonResponse({ error: `Disallowed proxy path: ${subPath}` }, 403);
  }

  const targetUrl = upstreamBase + subPath + url.search;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), BYOK_TIMEOUT_MS);
  try {
    const upstreamRes = await fetchImpl(targetUrl, {
      method: request.method,
      headers: {
        Authorization: auth,
        "Content-Type": request.headers.get("Content-Type") ?? "application/json",
      },
      body: request.method === "GET" || request.method === "HEAD" ? undefined : await request.text(),
      signal: ctrl.signal,
    });

    const text = await upstreamRes.text();
    return new Response(text, {
      status: upstreamRes.status,
      headers: {
        "Content-Type": upstreamRes.headers.get("Content-Type") ?? "application/json",
        ...BYOK_CORS_HEADERS,
      },
    });
  } catch (err) {
    return jsonResponse({ error: `Upstream timeout or error: ${String(err)}` }, 504);
  } finally {
    clearTimeout(timer);
  }
}
