import { afterEach, describe, expect, it, vi } from "vitest";
import worker, {
  buildFedRegMetaUrl,
  extractCitations,
  extractParagraphsFromHtml,
  extractParagraphsFromStream,
  FEDREG_CACHE_CONTROL,
  FEDREG_META_FIELDS,
  MAX_HTML_BYTES,
} from "../functions/worker";

// Baseline regex implementation from pre-optimization functions/worker.ts for equivalence checks.
function baselineStripHtmlParagraphs(rawHtml: string): string[] {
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

function buildSyntheticFedRegHtml(targetBytes: number): string {
  const preamble = [
    `<header><p>This header paragraph exceeds one hundred sixty characters and must be skipped entirely even though it references 17 CFR 240.10b-5 and 15 U.S.C. 78j(b) in federal register navigation metadata.</p></header>`,
    `<nav><p>Navigation summary block with over one hundred sixty characters describing Securities and Exchange Commission rulemaking procedures under 5 U.S.C. 553 for public comment submissions.</p></nav>`,
    `<style>.fr-body { font-family: Georgia, serif; } /* <p>ignored style</p> */</style>`,
    `<script>const marker = "<p>ignored script paragraph with enough characters to exceed one hundred sixty characters if scripts were not skipped properly by the parser</p>";</script>`,
    `<p>Short caption.</p>`,
    `<p class="fr-para">The Securities and Exchange Commission (&ldquo;Commission&rdquo;)<sup>1</sup> is adopting amendments to <em>17 CFR 240.15c3-1</em> and 15 U.S.C. 78o(c)(3) governing net capital requirements, liquidity risk management, and daily reserve computations for carrying broker-dealers&nbsp;operating in national securities markets.</p>`,
    `<p data-sec="2">Pursuant to 17 CFR 240.15c3-3(e) and 17 CFR 240.17a-5, each registered broker-dealer shall maintain &lsquo;customer reserve&rsquo; accounts with qualified banks, verify &quot;control locations&quot; daily, and submit electronic attestation filings under 15 U.S.C. 78q(a) within fifteen business days.<sup>2</sup></p>`,
    `<p>Commenters noted that clearing agencies subject to 17 CFR 240.17Ad-22(e)(6) face intraday margin calls during periods of elevated Treasury market volatility &amp; requested phased compliance dates&#x27; alignment across Treasury&#x27;s clearing mandates and 12 U.S.C. 5464(b) risk standards.\u200b</p>`,
    `<p>In evaluating economic effects under 15 U.S.C. 78c(f), the Commission analyzed trade reporting datasets covering 17 CFR 242.600 through 17 CFR 242.614, estimating that automated settlement workflows reduce operational reconciliation delays while preserving investor protection safeguards across institutional and retail accounts.</p>`,
    `<p>Finally, agencies coordinating under 44 U.S.C. 3501–3521 estimated annual paperwork burdens for covered intermediaries, concluding that standardized machine-readable disclosures under 17 CFR 232.405 improve supervisory transparency without imposing disproportionate compliance costs on smaller registrants.<sup>3</sup></p>`,
    `<footer><p>Footer notice exceeding one hundred sixty characters with archival publication details and Office of the Federal Register distribution notices under 44 U.S.C. 1505.</p></footer>`,
  ].join("\n");

  const filler =
    `<p>Supplemental regulatory appendix section detailing historical rulemaking commentary, cost-benefit sensitivity tables, and technical filing specifications under 17 CFR 240.17a-4(b) for electronic recordkeeping systems maintained by registered market participants.</p>\n`;

  const chunks = [preamble, "\n"];
  let currentBytes = Buffer.byteLength(preamble, "utf8") + 1;
  const fillerBytes = Buffer.byteLength(filler, "utf8");
  while (currentBytes < targetBytes) {
    chunks.push(filler);
    currentBytes += fillerBytes;
  }
  return chunks.join("");
}

function streamFromChunks(
  chunks: Uint8Array[],
  hooks?: {
    onReadChunk?: (chunkIndex: number, byteLength: number) => void;
    onCancel?: () => void;
  }
): ReadableStream<Uint8Array> {
  let index = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (index >= chunks.length) {
        controller.close();
        return;
      }
      const chunk = chunks[index];
      hooks?.onReadChunk?.(index, chunk.byteLength);
      index++;
      controller.enqueue(chunk);
    },
    cancel() {
      hooks?.onCancel?.();
    },
  });
}

function splitBytes(buf: Uint8Array, chunkSize: number): Uint8Array[] {
  const out: Uint8Array[] = [];
  for (let offset = 0; offset < buf.byteLength; offset += chunkSize) {
    out.push(buf.subarray(offset, Math.min(offset + chunkSize, buf.byteLength)));
  }
  return out;
}

const dummyEnv = {
  ASSETS: {
    fetch: async () => new Response("Not Found", { status: 404 }),
  },
};

afterEach(() => {
  vi.restoreAllMocks();
  delete (globalThis as Record<string, unknown>).caches;
});

describe("Federal Register streaming HTML extractor", () => {
  it.each([
    { label: "100 KB", size: 100 * 1024, chunkSize: 16 * 1024 },
    { label: "500 KB", size: 500 * 1024, chunkSize: 16 * 1024 },
    { label: "2 MB", size: 2 * 1024 * 1024, chunkSize: 16 * 1024 },
  ])(
    "matches baseline stripHtmlParagraphs and citations identically on $label HTML",
    async ({ size, chunkSize }) => {
      const html = buildSyntheticFedRegHtml(size);
      const expected = baselineStripHtmlParagraphs(html);
      expect(expected).toHaveLength(5);

      const bytes = new TextEncoder().encode(html);
      const streamed = await extractParagraphsFromStream(
        streamFromChunks(splitBytes(bytes, chunkSize))
      );

      expect(streamed).toEqual(expected);
      expect(streamed.map(extractCitations)).toEqual(expected.map(extractCitations));
    }
  );

  it("handles tags and multi-byte UTF-8 characters split across chunk boundaries", async () => {
    // 7-byte chunks split <p>, <sup>, </p>, <script>, and multi-byte UTF-8 (§, –, “, ”) across boundaries.
    const html = buildSyntheticFedRegHtml(16 * 1024);
    const expected = baselineStripHtmlParagraphs(html);
    const bytes = new TextEncoder().encode(html);
    const streamed = await extractParagraphsFromStream(streamFromChunks(splitBytes(bytes, 7)));

    expect(streamed).toEqual(expected);
    expect(streamed.map(extractCitations)).toEqual(expected.map(extractCitations));
  });

  it("cancels the stream immediately after collecting 5 qualifying paragraphs", async () => {
    const html = buildSyntheticFedRegHtml(2 * 1024 * 1024);
    const bytes = new TextEncoder().encode(html);
    const chunks = splitBytes(bytes, 4096);

    let bytesRead = 0;
    let chunksRead = 0;
    let cancelled = false;

    const stream = streamFromChunks(chunks, {
      onReadChunk(_idx, len) {
        chunksRead++;
        bytesRead += len;
      },
      onCancel() {
        cancelled = true;
      },
    });

    const paragraphs = await extractParagraphsFromStream(stream);
    expect(paragraphs).toHaveLength(5);
    expect(cancelled).toBe(true);
    expect(bytesRead).toBeLessThanOrEqual(MAX_HTML_BYTES);
    expect(chunksRead).toBeLessThan(chunks.length);
  });

  it("stops reading and cancels the stream at the 64 KB cap when fewer than 5 paragraphs exist", async () => {
    // Generate 256 KB of short non-qualifying paragraphs (< 160 chars) so the cap must trigger.
    const shortLine = `<p>Brief procedural footnote referencing 17 CFR 240.10b-5.</p>\n`;
    const bigHtml = shortLine.repeat(5000); // > 256 KB
    const bytes = new TextEncoder().encode(bigHtml);
    const chunks = splitBytes(bytes, 8192);

    let bytesRead = 0;
    let cancelled = false;

    const stream = streamFromChunks(chunks, {
      onReadChunk(_idx, len) {
        bytesRead += len;
      },
      onCancel() {
        cancelled = true;
      },
    });

    const paragraphs = await extractParagraphsFromStream(stream);
    expect(paragraphs).toEqual([]);
    expect(cancelled).toBe(true);
    expect(bytesRead).toBeLessThanOrEqual(MAX_HTML_BYTES);
  });

  it("extracts bounded prefix via extractParagraphsFromHtml fallback", () => {
    const html = buildSyntheticFedRegHtml(200 * 1024);
    expect(extractParagraphsFromHtml(html)).toEqual(baselineStripHtmlParagraphs(html));
  });
});

describe("Federal Register worker endpoint, API projection, and edge cache", () => {
  it("builds metadata URL with all 7 required fields[] query parameters", () => {
    const metaUrl = new URL(buildFedRegMetaUrl("2026-25756"));
    expect(metaUrl.origin + metaUrl.pathname).toBe(
      "https://www.federalregister.gov/api/v1/documents/2026-25756.json"
    );
    expect(metaUrl.searchParams.getAll("fields[]")).toEqual([...FEDREG_META_FIELDS]);
    expect(FEDREG_META_FIELDS).toHaveLength(7);
  });

  it("sends fields[] metadata query, returns Cache-Control on 200, and serves repeat calls from caches.default", async () => {
    const html = buildSyntheticFedRegHtml(128 * 1024);
    const expectedParas = baselineStripHtmlParagraphs(html);
    const fetchedUrls: string[] = [];

    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      fetchedUrls.push(url);
      if (url.includes("/api/v1/documents/")) {
        return new Response(
          JSON.stringify({
            document_number: "2026-25756",
            title: "Clearing Agency Liquidity Risk Amendments",
            agencies: [{ name: "Securities and Exchange Commission" }],
            publication_date: "2026-12-01",
            comments_close_on: "2027-01-30",
            html_url: "https://www.federalregister.gov/documents/2026/12/01/2026-25756/rule",
            body_html_url: "https://www.federalregister.gov/documents/full_text/html/2026/12/01/2026-25756.html",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      const bytes = new TextEncoder().encode(html);
      return new Response(streamFromChunks(splitBytes(bytes, 4096)), {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const store = new Map<string, Response>();
    const mockDefaultCache = {
      match: vi.fn(async (req: RequestInfo | URL) => {
        const key = req instanceof Request ? req.url : String(req);
        const hit = store.get(key);
        return hit ? hit.clone() : undefined;
      }),
      put: vi.fn(async (req: RequestInfo | URL, res: Response) => {
        const key = req instanceof Request ? req.url : String(req);
        store.set(key, res.clone());
      }),
    };
    vi.stubGlobal("caches", { default: mockDefaultCache });

    // First call: cache miss -> upstream metadata (with fields[]) + streamed HTML body
    const res1 = await worker.fetch(
      new Request("https://reflow-host.pages.dev/api/fedreg-body?doc=2026-25756"),
      dummyEnv
    );
    expect(res1.status).toBe(200);
    expect(res1.headers.get("Cache-Control")).toBe(FEDREG_CACHE_CONTROL);
    expect(res1.headers.get("Access-Control-Allow-Origin")).toBe("*");

    const payload1 = (await res1.json()) as {
      id: string;
      source: string;
      documentNumber: string;
      title: string;
      agencyOrDomain: string;
      publishedDate: string;
      commentCloseDate: string | null;
      sourceUrl: string;
      paragraphs: Array<{ id: string; text: string; citations: string[] }>;
    };
    expect(payload1.id).toBe("fedreg-2026-25756");
    expect(payload1.source).toBe("federal-register");
    expect(payload1.documentNumber).toBe("2026-25756");
    expect(payload1.agencyOrDomain).toBe("Securities and Exchange Commission");
    expect(payload1.paragraphs.map((p) => p.text)).toEqual(expectedParas);
    expect(payload1.paragraphs[0].id).toBe("fr-2026-25756-p1");

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const metaParsed = new URL(fetchedUrls[0]);
    expect(metaParsed.searchParams.getAll("fields[]")).toEqual([...FEDREG_META_FIELDS]);
    expect(mockDefaultCache.put).toHaveBeenCalledTimes(1);

    // Second call (with extra ignored query param): canonical key hits edge cache, zero upstream fetches
    const res2 = await worker.fetch(
      new Request("https://reflow-host.pages.dev/api/fedreg-body?doc=2026-25756&refresh=1"),
      dummyEnv
    );
    expect(res2.status).toBe(200);
    expect(res2.headers.get("Cache-Control")).toBe(FEDREG_CACHE_CONTROL);
    expect(await res2.json()).toEqual(payload1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("falls back cleanly when bodyRes.body is unavailable", async () => {
    const html = buildSyntheticFedRegHtml(32 * 1024);
    const expectedParas = baselineStripHtmlParagraphs(html);

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        if (url.includes("/api/v1/documents/")) {
          return new Response(
            JSON.stringify({
              document_number: "2026-25836",
              title: "Treasury Market Resilience Rule",
              agencies: [{ name: "Department of the Treasury" }],
              publication_date: "2026-12-05",
              comments_close_on: null,
              html_url: "https://www.federalregister.gov/documents/2026/12/05/2026-25836/rule",
              body_html_url: "https://www.federalregister.gov/documents/full_text/html/2026/12/05/2026-25836.html",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        // Simulate a test runtime Response without a ReadableStream body
        return {
          ok: true,
          status: 200,
          body: null,
          text: async () => html,
        } as unknown as Response;
      })
    );

    const res = await worker.fetch(
      new Request("https://reflow-host.pages.dev/api/fedreg-body?doc=2026-25836"),
      dummyEnv
    );
    expect(res.status).toBe(200);
    const payload = (await res.json()) as { paragraphs: Array<{ text: string }> };
    expect(payload.paragraphs.map((p) => p.text)).toEqual(expectedParas);
  });

  it("does not cache non-200 error responses or /api/byok/* proxy responses", async () => {
    const putSpy = vi.fn(async () => {});
    const matchSpy = vi.fn(async () => undefined);
    vi.stubGlobal("caches", { default: { match: matchSpy, put: putSpy } });

    // 400 invalid doc number
    const badDocRes = await worker.fetch(
      new Request("https://reflow-host.pages.dev/api/fedreg-body?doc=invalid"),
      dummyEnv
    );
    expect(badDocRes.status).toBe(400);
    expect(badDocRes.headers.get("Cache-Control")).toBeNull();

    // Upstream 404 from Federal Register
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("Not Found", { status: 404 }))
    );
    const notFoundRes = await worker.fetch(
      new Request("https://reflow-host.pages.dev/api/fedreg-body?doc=2026-99999"),
      dummyEnv
    );
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.headers.get("Cache-Control")).toBeNull();

    // Upstream network failure -> 502
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("connection reset");
      })
    );
    const errRes = await worker.fetch(
      new Request("https://reflow-host.pages.dev/api/fedreg-body?doc=2026-25756"),
      dummyEnv
    );
    expect(errRes.status).toBe(502);
    expect(errRes.headers.get("Cache-Control")).toBeNull();

    // /api/byok/* 401 without Authorization
    const byokUnauth = await worker.fetch(
      new Request("https://reflow-host.pages.dev/api/byok/minimax/v1/models"),
      dummyEnv
    );
    expect(byokUnauth.status).toBe(401);
    expect(byokUnauth.headers.get("Cache-Control")).toBeNull();

    // /api/byok/* 200 with Authorization must also never be cached
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ data: [] }), { status: 200 }))
    );
    const byokOk = await worker.fetch(
      new Request("https://reflow-host.pages.dev/api/byok/minimax/v1/models", {
        headers: { Authorization: "Bearer synthetic-byok-session" },
      }),
      dummyEnv
    );
    expect(byokOk.status).toBe(200);
    expect(byokOk.headers.get("Cache-Control")).toBeNull();

    expect(putSpy).not.toHaveBeenCalled();
  });
});
