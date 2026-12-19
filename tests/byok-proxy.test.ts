import { afterEach, describe, expect, it, vi } from "vitest";
import { BYOK_CORS_HEADERS, handleByokProxy } from "../lib/runtime/byok-proxy";

function expectCorsHeaders(res: Response) {
  for (const [key, value] of Object.entries(BYOK_CORS_HEADERS)) {
    expect(res.headers.get(key)).toBe(value);
  }
}

describe("Shared BYOK proxy handler", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns 204 with full CORS headers on OPTIONS preflight without calling upstream", async () => {
    const fetchSpy = vi.fn<typeof fetch>();
    const url = new URL("https://reflow-host.example/api/byok/minimax/v1/chat/completions");
    const req = new Request(url, { method: "OPTIONS" });

    const res = await handleByokProxy(req, url, fetchSpy);

    expect(res.status).toBe(204);
    expectCorsHeaders(res);
    expect(await res.text()).toBe("");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("returns 401 JSON when Authorization header is missing or blank", async () => {
    const fetchSpy = vi.fn<typeof fetch>();
    const url = new URL("https://reflow-host.example/api/byok/minimax/v1/chat/completions");

    for (const headers of [new Headers(), new Headers({ Authorization: "   " })]) {
      const req = new Request(url, {
        method: "POST",
        headers,
        body: JSON.stringify({ model: "MiniMax-M2.5", messages: [] }),
      });

      const res = await handleByokProxy(req, url, fetchSpy);

      expect(res.status).toBe(401);
      expect(res.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
      expectCorsHeaders(res);
      expect(await res.json()).toEqual({
        error: "Missing Authorization header. This Spec §4 proxy never supplies a server key.",
      });
    }

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("returns 404 JSON for unknown BYOK provider routes", async () => {
    const fetchSpy = vi.fn<typeof fetch>();
    const url = new URL("https://reflow-host.example/api/byok/unknown/v1/chat/completions");
    const req = new Request(url, {
      method: "POST",
      headers: { Authorization: "Bearer visitor-session-token" },
      body: JSON.stringify({ model: "probe", messages: [] }),
    });

    const res = await handleByokProxy(req, url, fetchSpy);

    expect(res.status).toBe(404);
    expect(res.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
    expectCorsHeaders(res);
    expect(await res.json()).toEqual({ error: "Unknown BYOK proxy provider route." });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("returns 403 JSON for disallowed subpaths", async () => {
    const fetchSpy = vi.fn<typeof fetch>();
    const disallowedUrls = [
      {
        raw: "https://reflow-host.example/api/byok/minimax/v1/files",
        subPath: "v1/files",
      },
      {
        raw: "https://reflow-host.example/api/byok/gemini/v1beta/openai/embeddings",
        subPath: "v1beta/openai/embeddings",
      },
      {
        raw: "https://reflow-host.example/api/byok/minimax/v2/chat/completions",
        subPath: "v2/chat/completions",
      },
    ];

    for (const item of disallowedUrls) {
      const url = new URL(item.raw);
      const req = new Request(url, {
        method: "POST",
        headers: { Authorization: "Bearer visitor-session-token" },
        body: "{}",
      });

      const res = await handleByokProxy(req, url, fetchSpy);

      expect(res.status).toBe(403);
      expect(res.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
      expectCorsHeaders(res);
      expect(await res.json()).toEqual({ error: `Disallowed proxy path: ${item.subPath}` });
    }

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("forwards MiniMax POST requests with trimmed Authorization, query string, headers, and body", async () => {
    const payload = JSON.stringify({ model: "MiniMax-M2.5", messages: [{ role: "user", content: "hi" }] });
    const upstreamPayload = JSON.stringify({ id: "cmpl-minimax-1", choices: [] });
    const fetchSpy = vi.fn<typeof fetch>(async () => {
      return new Response(upstreamPayload, {
        status: 200,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      });
    });

    const url = new URL("https://reflow-host.example/api/byok/minimax/v1/chat/completions?stream=false");
    const req = new Request(url, {
      method: "POST",
      headers: {
        Authorization: "  Bearer visitor-minimax-token  ",
        "Content-Type": "application/json",
      },
      body: payload,
    });

    const res = await handleByokProxy(req, url, fetchSpy);

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
    expectCorsHeaders(res);
    expect(await res.text()).toBe(upstreamPayload);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchSpy.mock.calls[0];
    expect(calledUrl).toBe("https://api.minimax.io/v1/chat/completions?stream=false");
    expect(calledInit?.method).toBe("POST");
    expect(calledInit?.headers).toEqual({
      Authorization: "Bearer visitor-minimax-token",
      "Content-Type": "application/json",
    });
    expect(calledInit?.body).toBe(payload);
    expect(calledInit?.signal).toBeInstanceOf(AbortSignal);
  });

  it("forwards Gemini GET models requests without a request body", async () => {
    const upstreamPayload = JSON.stringify({ data: [{ id: "gemini-3.1-flash-lite" }] });
    const fetchSpy = vi.fn<typeof fetch>(async () => {
      return new Response(upstreamPayload, {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const url = new URL("https://reflow-host.example/api/byok/gemini/v1beta/openai/models");
    const req = new Request(url, {
      method: "GET",
      headers: { Authorization: "Bearer visitor-gemini-token" },
    });

    const res = await handleByokProxy(req, url, fetchSpy);

    expect(res.status).toBe(200);
    expectCorsHeaders(res);
    expect(await res.text()).toBe(upstreamPayload);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchSpy.mock.calls[0];
    expect(calledUrl).toBe("https://generativelanguage.googleapis.com/v1beta/openai/models");
    expect(calledInit?.method).toBe("GET");
    expect(calledInit?.body).toBeUndefined();
  });

  it("aborts after 10,000ms timeout and returns 504 JSON with CORS headers", async () => {
    vi.useFakeTimers();

    const hangingFetch: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const err = new Error("Request timed out");
          err.name = "AbortError";
          reject(err);
        });
      });

    const url = new URL("https://reflow-host.example/api/byok/gemini/v1beta/openai/chat/completions");
    const req = new Request(url, {
      method: "POST",
      headers: { Authorization: "Bearer visitor-gemini-token" },
      body: JSON.stringify({ model: "gemini-3.1-flash-lite", messages: [] }),
    });

    const responsePromise = handleByokProxy(req, url, hangingFetch);
    await vi.advanceTimersByTimeAsync(10000);
    const res = await responsePromise;

    expect(res.status).toBe(504);
    expect(res.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
    expectCorsHeaders(res);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain("Upstream timeout or error:");
  });
});
