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

interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void;
}

interface CloudflareCacheStorage {
  default?: Cache;
}

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
};

export const FEDREG_META_FIELDS = [
  "document_number",
  "title",
  "agencies",
  "publication_date",
  "comments_close_on",
  "html_url",
  "body_html_url",
] as const;

export const FEDREG_CACHE_CONTROL = "public, max-age=3600, s-maxage=86400";
export const MAX_HTML_BYTES = 64 * 1024;
const MAX_PARAGRAPHS = 5;
const MIN_PARAGRAPH_LENGTH = 160;

const SKIP_CLOSE_RE: Record<string, RegExp> = {
  script: /<\/script\s*>/gi,
  style: /<\/style\s*>/gi,
  sup: /<\/sup\s*>/gi,
  nav: /<\/nav\s*>/gi,
  footer: /<\/footer\s*>/gi,
  header: /<\/header\s*>/gi,
};

function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

export function buildFedRegMetaUrl(docNum: string): string {
  const metaUrl = new URL(
    `https://www.federalregister.gov/api/v1/documents/${encodeURIComponent(docNum)}.json`
  );
  for (const field of FEDREG_META_FIELDS) {
    metaUrl.searchParams.append("fields[]", field);
  }
  return metaUrl.toString();
}

function cleanParagraphText(raw: string): string {
  return raw
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#x27;|&apos;/gi, "'")
    .replace(/&ldquo;|&rdquo;/gi, '"')
    .replace(/&lsquo;|&rsquo;/gi, "'")
    .replace(/\u200b/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function readTagName(text: string, start: number, end: number): string {
  let i = start;
  while (i < end) {
    const code = text.charCodeAt(i);
    const isUpper = code >= 65 && code <= 90;
    const isLower = code >= 97 && code <= 122;
    const isDigit = code >= 48 && code <= 57;
    if (!isUpper && !isLower && !isDigit) break;
    i++;
  }
  return i > start ? text.slice(start, i).toLowerCase() : "";
}

class StreamingParagraphExtractor {
  private readonly paragraphs: string[] = [];
  private carry = "";
  private skipTag: string | null = null;
  private inParagraph = false;
  private paragraphBuf = "";

  isDone(): boolean {
    return this.paragraphs.length >= MAX_PARAGRAPHS;
  }

  getParagraphs(): string[] {
    return this.paragraphs;
  }

  push(chunk: string): void {
    if (!chunk || this.isDone()) return;

    const text = this.carry ? this.carry + chunk : chunk;
    this.carry = "";
    let pos = 0;

    while (pos < text.length && !this.isDone()) {
      if (this.skipTag !== null) {
        const closeRe = SKIP_CLOSE_RE[this.skipTag];
        closeRe.lastIndex = pos;
        const match = closeRe.exec(text);
        if (!match) {
          const keep = this.skipTag.length + 16;
          this.carry = text.length - pos > keep ? text.slice(text.length - keep) : text.slice(pos);
          return;
        }
        pos = match.index + match[0].length;
        this.skipTag = null;
        if (this.inParagraph) {
          this.paragraphBuf += " ";
        }
        continue;
      }

      const lt = text.indexOf("<", pos);
      if (lt === -1) {
        if (this.inParagraph) {
          this.paragraphBuf += text.slice(pos);
        }
        return;
      }

      if (lt > pos) {
        if (this.inParagraph) {
          this.paragraphBuf += text.slice(pos, lt);
        }
        pos = lt;
      }

      const gt = text.indexOf(">", pos + 1);
      const nextLt = text.indexOf("<", pos + 1);
      if (nextLt !== -1 && (gt === -1 || nextLt < gt)) {
        // Standalone '<' in text before the next tag
        if (this.inParagraph) {
          this.paragraphBuf += text.slice(pos, nextLt);
        }
        pos = nextLt;
        continue;
      }

      if (gt === -1) {
        // Incomplete tag split across chunk boundary
        this.carry = text.slice(pos);
        return;
      }

      const isClose = pos + 1 < gt && text.charCodeAt(pos + 1) === 47; // '/'
      const nameStart = isClose ? pos + 2 : pos + 1;
      const tagName = readTagName(text, nameStart, gt);

      if (!isClose && tagName in SKIP_CLOSE_RE) {
        this.skipTag = tagName;
        pos = gt + 1;
        continue;
      }

      if (!isClose && tagName === "p") {
        if (!this.inParagraph) {
          this.inParagraph = true;
          this.paragraphBuf = "";
        } else {
          this.paragraphBuf += " ";
        }
        pos = gt + 1;
        continue;
      }

      if (isClose && tagName === "p" && this.inParagraph) {
        const clean = cleanParagraphText(this.paragraphBuf);
        if (clean.length >= MIN_PARAGRAPH_LENGTH) {
          this.paragraphs.push(clean);
        }
        this.inParagraph = false;
        this.paragraphBuf = "";
        pos = gt + 1;
        continue;
      }

      if (this.inParagraph) {
        this.paragraphBuf += " ";
      }
      pos = gt + 1;
    }
  }
}

export function extractParagraphsFromHtml(rawHtml: string, maxBytes = MAX_HTML_BYTES): string[] {
  const extractor = new StreamingParagraphExtractor();
  const bounded = rawHtml.length > maxBytes ? rawHtml.slice(0, maxBytes) : rawHtml;
  extractor.push(bounded);
  return extractor.getParagraphs();
}

export async function extractParagraphsFromStream(
  stream: ReadableStream<Uint8Array>,
  maxBytes = MAX_HTML_BYTES
): Promise<string[]> {
  const extractor = new StreamingParagraphExtractor();
  const reader = stream.getReader();
  const decoder = new TextDecoder("utf-8");
  let bytesRead = 0;
  let streamDone = false;
  let cancelled = false;

  try {
    while (bytesRead < maxBytes && !extractor.isDone()) {
      const { done, value } = await reader.read();
      if (done) {
        streamDone = true;
        break;
      }
      if (!value || value.byteLength === 0) continue;

      const remaining = maxBytes - bytesRead;
      let chunk = value;
      if (value.byteLength > remaining) {
        chunk = value.subarray(0, remaining);
        bytesRead = maxBytes;
      } else {
        bytesRead += value.byteLength;
      }

      const reachedCap = bytesRead >= maxBytes;
      const text = decoder.decode(chunk, { stream: !reachedCap });
      extractor.push(text);

      if (extractor.isDone() || reachedCap) {
        cancelled = true;
        await reader.cancel();
        break;
      }
    }

    if (streamDone && !extractor.isDone()) {
      const tail = decoder.decode();
      if (tail) extractor.push(tail);
    }
  } finally {
    if (!streamDone && !cancelled) {
      await reader.cancel().catch(() => {});
    }
    reader.releaseLock();
  }

  return extractor.getParagraphs();
}

async function readBoundedHtmlParagraphs(bodyRes: Response): Promise<string[]> {
  if (bodyRes.body && typeof bodyRes.body.getReader === "function") {
    return extractParagraphsFromStream(bodyRes.body, MAX_HTML_BYTES);
  }
  const html = await bodyRes.text();
  return extractParagraphsFromHtml(html, MAX_HTML_BYTES);
}

export function extractCitations(text: string): string[] {
  const matches = text.match(/\b\d+\s+(?:CFR|U\.S\.C\.)\s*(?:§+\s*)?[\d.a-zA-Z()–-]+/g) ?? [];
  return [...new Set(matches.map((s) => s.replace(/[.,;:\s]+$/, "")))].slice(0, 6);
}

function getEdgeCache(): Cache | null {
  const g = globalThis as unknown as { caches?: CloudflareCacheStorage };
  const edgeCache = g.caches?.default;
  if (
    edgeCache &&
    typeof edgeCache.match === "function" &&
    typeof edgeCache.put === "function"
  ) {
    return edgeCache;
  }
  return null;
}

async function handleByokProxy(request: Request, url: URL): Promise<Response> {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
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
      body: request.method === "GET" || request.method === "HEAD" ? undefined : await request.text(),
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

async function handleFedRegBody(
  url: URL,
  method = "GET",
  ctx?: ExecutionContextLike
): Promise<Response> {
  const docNum = (url.searchParams.get("doc") ?? "2026-25756").trim();
  if (!/^\d{4}-\d{5,6}$/.test(docNum)) {
    return jsonResponse({ error: "Invalid Federal Register document number format." }, 400);
  }

  const edgeCache = method === "GET" ? getEdgeCache() : null;
  const cacheKey = edgeCache
    ? new Request(`${url.origin}/api/fedreg-body?doc=${encodeURIComponent(docNum)}`, {
        method: "GET",
      })
    : null;

  if (edgeCache && cacheKey) {
    try {
      const cached = await edgeCache.match(cacheKey);
      if (cached) {
        return cached;
      }
    } catch {
      // Ignore cache lookup failures and fall through to upstream fetch.
    }
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const metaRes = await fetch(buildFedRegMetaUrl(docNum), { signal: ctrl.signal });
    if (!metaRes.ok) {
      return jsonResponse({ error: `Federal Register metadata HTTP ${metaRes.status}` }, metaRes.status);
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
        const extracted = await readBoundedHtmlParagraphs(bodyRes);
        paragraphs = extracted.map((text, idx) => ({
          id: `fr-${docNum}-p${idx + 1}`,
          text,
          citations: extractCitations(text),
        }));
      } else if (bodyRes.body) {
        await bodyRes.body.cancel().catch(() => {});
      }
    }

    const response = jsonResponse(
      {
        id: `fedreg-${meta.document_number}`,
        source: "federal-register",
        documentNumber: meta.document_number,
        title: meta.title,
        agencyOrDomain: (meta.agencies ?? []).map((a) => a.name).join(", "),
        publishedDate: meta.publication_date,
        commentCloseDate: meta.comments_close_on ?? null,
        sourceUrl: meta.html_url,
        paragraphs,
      },
      200,
      { "Cache-Control": FEDREG_CACHE_CONTROL }
    );

    if (edgeCache && cacheKey) {
      const putPromise = edgeCache.put(cacheKey, response.clone()).catch(() => {});
      if (ctx && typeof ctx.waitUntil === "function") {
        ctx.waitUntil(putPromise);
      } else {
        await putPromise;
      }
    }

    return response;
  } catch (err) {
    return jsonResponse({ error: `Federal Register fetch failed: ${String(err)}` }, 502);
  } finally {
    clearTimeout(timer);
  }
}

export default {
  async fetch(request: Request, env: Env, ctx?: ExecutionContextLike): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/byok/")) {
      return handleByokProxy(request, url);
    }
    if (url.pathname === "/api/fedreg-body") {
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
      return handleFedRegBody(url, request.method, ctx);
    }
    if (url.pathname === "/api/health") {
      return jsonResponse({ status: "ok", service: "reflow-host", spec: "MVP 0.3" });
    }
    return env.ASSETS.fetch(request);
  },
};
