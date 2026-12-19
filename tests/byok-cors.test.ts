import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../functions/worker";

const HOST_ORIGIN = "https://reflow-host-a25.pages.dev";
const PREVIEW_ORIGIN = "https://a1b2c3d4.reflow-host-a25.pages.dev";
const UNTRUSTED_ORIGIN = "https://untrusted.example";

const baseEnv = {
  ASSETS: {
    fetch: vi.fn(async () => new Response("not-found", { status: 404 })),
  },
};

describe("BYOK proxy Origin allowlist enforcement", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("rejects OPTIONS preflight from untrusted origins with 403 and no ACAO header", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const preflightReq = new Request(`${HOST_ORIGIN}/api/byok/minimax/v1/models`, {
      method: "OPTIONS",
      headers: {
        Origin: UNTRUSTED_ORIGIN,
        "Access-Control-Request-Method": "POST",
      },
    });

    const preflightRes = await worker.fetch(preflightReq, baseEnv);

    expect(preflightRes.status).toBe(403);
    expect(preflightRes.headers.get("Access-Control-Allow-Origin")).toBeNull();
    expect(preflightRes.headers.get("Vary")).toBe("Origin");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("rejects POST requests from untrusted origins with 403 and zero upstream calls", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    for (const route of [
      "/api/byok/minimax/v1/chat/completions",
      "/api/byok/gemini/v1beta/openai/chat/completions",
    ]) {
      const postReq = new Request(`${HOST_ORIGIN}${route}`, {
        method: "POST",
        headers: {
          Origin: UNTRUSTED_ORIGIN,
          Authorization: "Bearer dummy-test-token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ model: "MiniMax-M2.5", messages: [] }),
      });

      const postRes = await worker.fetch(postReq, baseEnv);

      expect(postRes.status).toBe(403);
      expect(postRes.headers.get("Access-Control-Allow-Origin")).toBeNull();
      expect(postRes.headers.get("Vary")).toBe("Origin");
    }

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("rejects Origin: null (sandboxed iframes) with 403 and zero upstream calls", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const req = new Request(`${HOST_ORIGIN}/api/byok/minimax/v1/chat/completions`, {
      method: "POST",
      headers: {
        Origin: "null",
        Authorization: "Bearer dummy-test-token",
      },
      body: JSON.stringify({ model: "MiniMax-M2.5", messages: [] }),
    });

    const res = await worker.fetch(req, baseEnv);

    expect(res.status).toBe(403);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("allows OPTIONS and POST from https://reflow-host-a25.pages.dev with echoed Origin and Vary: Origin", async () => {
    const fetchSpy = vi.fn<typeof fetch>(async () =>
      new Response(JSON.stringify({ id: "cmpl-1", choices: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchSpy);

    const preflightReq = new Request(`${HOST_ORIGIN}/api/byok/minimax/v1/models`, {
      method: "OPTIONS",
      headers: {
        Origin: HOST_ORIGIN,
        "Access-Control-Request-Method": "POST",
      },
    });
    const preflightRes = await worker.fetch(preflightReq, baseEnv);

    expect(preflightRes.status).toBe(204);
    expect(preflightRes.headers.get("Access-Control-Allow-Origin")).toBe(HOST_ORIGIN);
    expect(preflightRes.headers.get("Vary")).toBe("Origin");

    const postReq = new Request(`${HOST_ORIGIN}/api/byok/minimax/v1/chat/completions`, {
      method: "POST",
      headers: {
        Origin: HOST_ORIGIN,
        Authorization: "Bearer dummy-test-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ model: "MiniMax-M2.5", messages: [] }),
    });
    const postRes = await worker.fetch(postReq, baseEnv);

    expect(postRes.status).toBe(200);
    expect(postRes.headers.get("Access-Control-Allow-Origin")).toBe(HOST_ORIGIN);
    expect(postRes.headers.get("Vary")).toBe("Origin");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0][0]).toBe("https://api.minimax.io/v1/chat/completions");
  });

  it("allows same-origin Cloudflare Pages preview subdomains without wildcard CORS", async () => {
    const fetchSpy = vi.fn(async () =>
      new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchSpy);

    const req = new Request(`${PREVIEW_ORIGIN}/api/byok/minimax/v1/models`, {
      method: "GET",
      headers: {
        Origin: PREVIEW_ORIGIN,
        Authorization: "Bearer dummy-test-token",
      },
    });

    const res = await worker.fetch(req, baseEnv);

    expect(res.status).toBe(200);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe(PREVIEW_ORIGIN);
    expect(res.headers.get("Vary")).toBe("Origin");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("allows same-origin requests without an Origin header and omits wildcard CORS headers", async () => {
    const fetchSpy = vi.fn(async () =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchSpy);

    const missingAuthReq = new Request(`${HOST_ORIGIN}/api/byok/minimax/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "MiniMax-M2.5", messages: [] }),
    });
    const missingAuthRes = await worker.fetch(missingAuthReq, baseEnv);
    expect(missingAuthRes.status).toBe(401);
    expect(missingAuthRes.headers.get("Access-Control-Allow-Origin")).toBeNull();

    const authedReq = new Request(`${HOST_ORIGIN}/api/byok/gemini/v1beta/openai/models`, {
      method: "GET",
      headers: { Authorization: "Bearer dummy-test-token" },
    });
    const authedRes = await worker.fetch(authedReq, baseEnv);
    expect(authedRes.status).toBe(200);
    expect(authedRes.headers.get("Access-Control-Allow-Origin")).toBeNull();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("uses scoped CORS headers (never *) on BYOK internal error responses", async () => {
    const fetchSpy = vi.fn(async () => {
      throw new Error("network down");
    });
    vi.stubGlobal("fetch", fetchSpy);

    const missingAuth = await worker.fetch(
      new Request(`${HOST_ORIGIN}/api/byok/minimax/v1/models`, {
        method: "GET",
        headers: { Origin: HOST_ORIGIN },
      }),
      baseEnv
    );
    expect(missingAuth.status).toBe(401);
    expect(missingAuth.headers.get("Access-Control-Allow-Origin")).toBe(HOST_ORIGIN);
    expect(missingAuth.headers.get("Vary")).toBe("Origin");

    const unknownRoute = await worker.fetch(
      new Request(`${HOST_ORIGIN}/api/byok/unknown/v1/models`, {
        method: "GET",
        headers: { Origin: HOST_ORIGIN, Authorization: "Bearer dummy-test-token" },
      }),
      baseEnv
    );
    expect(unknownRoute.status).toBe(404);
    expect(unknownRoute.headers.get("Access-Control-Allow-Origin")).toBe(HOST_ORIGIN);

    const disallowedSubpath = await worker.fetch(
      new Request(`${HOST_ORIGIN}/api/byok/minimax/v1/files`, {
        method: "GET",
        headers: { Origin: HOST_ORIGIN, Authorization: "Bearer dummy-test-token" },
      }),
      baseEnv
    );
    expect(disallowedSubpath.status).toBe(403);
    expect(disallowedSubpath.headers.get("Access-Control-Allow-Origin")).toBe(HOST_ORIGIN);

    const upstreamErr = await worker.fetch(
      new Request(`${HOST_ORIGIN}/api/byok/minimax/v1/models`, {
        method: "GET",
        headers: { Origin: HOST_ORIGIN, Authorization: "Bearer dummy-test-token" },
      }),
      baseEnv
    );
    expect(upstreamErr.status).toBe(504);
    expect(upstreamErr.headers.get("Access-Control-Allow-Origin")).toBe(HOST_ORIGIN);
  });

  it("supports optional configured origins via env.BYOK_ALLOWED_ORIGINS while still rejecting null", async () => {
    const envWithLocalhost = {
      ...baseEnv,
      BYOK_ALLOWED_ORIGINS: "http://localhost:5173, null",
    };

    const allowedRes = await worker.fetch(
      new Request(`${HOST_ORIGIN}/api/byok/minimax/v1/models`, {
        method: "OPTIONS",
        headers: { Origin: "http://localhost:5173" },
      }),
      envWithLocalhost
    );
    expect(allowedRes.status).toBe(204);
    expect(allowedRes.headers.get("Access-Control-Allow-Origin")).toBe("http://localhost:5173");
    expect(allowedRes.headers.get("Vary")).toBe("Origin");

    const nullRes = await worker.fetch(
      new Request(`${HOST_ORIGIN}/api/byok/minimax/v1/models`, {
        method: "OPTIONS",
        headers: { Origin: "null" },
      }),
      envWithLocalhost
    );
    expect(nullRes.status).toBe(403);
    expect(nullRes.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("preserves wildcard CORS on /api/health and /api/fedreg-body", async () => {
    const healthRes = await worker.fetch(
      new Request(`${HOST_ORIGIN}/api/health`, {
        headers: { Origin: UNTRUSTED_ORIGIN },
      }),
      baseEnv
    );
    expect(healthRes.status).toBe(200);
    expect(healthRes.headers.get("Access-Control-Allow-Origin")).toBe("*");

    const fedregPreflight = await worker.fetch(
      new Request(`${HOST_ORIGIN}/api/fedreg-body?doc=2026-25756`, {
        method: "OPTIONS",
        headers: { Origin: UNTRUSTED_ORIGIN },
      }),
      baseEnv
    );
    expect(fedregPreflight.status).toBe(204);
    expect(fedregPreflight.headers.get("Access-Control-Allow-Origin")).toBe("*");
  });
});
