// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import type { PolarityMode } from "../lib/contracts";
import { calcAPCA, resolveClampedPalette } from "../lib/engines/apca";
import { getPeerPalette, PEER_PALETTES } from "../origins/src/ergonomics/palettes";

const ROOT = path.resolve(import.meta.dirname, "..");

function readGenerated(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

function extractTagContent(html: string, tag: "style" | "script"): string {
  const match = html.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
  if (!match) {
    throw new Error(`Missing <${tag}> tag in generated HTML`);
  }
  return match[1].trim();
}

function mountGeneratedHtml(html: string): void {
  const parser = new DOMParser();
  const parsed = parser.parseFromString(html, "text/html");
  document.head.innerHTML = parsed.head.innerHTML;
  document.body.innerHTML = parsed.body.innerHTML;
  const scriptContent = extractTagContent(html, "script");
  // Execute the bundled IIFE script against the jsdom window/document
  window.eval(scriptContent);
}

describe("Generated peer origins", () => {
  it("computes ergonomics peer palettes directly from lib/engines/apca.ts", () => {
    const modes: PolarityMode[] = ["light", "sepia", "high-contrast"];
    for (const mode of modes) {
      const expected = resolveClampedPalette(mode);
      const actual = PEER_PALETTES[mode];

      expect(actual).toEqual({
        bgHex: expected.bgHex,
        textHex: expected.textHex,
        mutedHex: expected.mutedHex,
        bodyLc: expected.bodyLc,
        mutedLc: expected.mutedLc,
      });
      expect(actual.bodyLc).toBe(Math.abs(calcAPCA(actual.textHex, actual.bgHex)));
      expect(actual.mutedLc).toBe(Math.abs(calcAPCA(actual.mutedHex, actual.bgHex)));
      expect(actual.bodyLc).toBeGreaterThanOrEqual(75);
      expect(actual.mutedLc).toBeGreaterThanOrEqual(60);
      expect(getPeerPalette(mode)).toEqual(actual);
    }

    expect(getPeerPalette("unknown")).toEqual(PEER_PALETTES.light);
    expect(getPeerPalette(undefined)).toEqual(PEER_PALETTES.light);
  });

  it("renders identical shared CSS (including pre wrapping) and required DOM markers on both peers", () => {
    const ergHtml = readGenerated("origins/ergonomics/index.html");
    const lexHtml = readGenerated("origins/lexicon/index.html");

    const ergCss = extractTagContent(ergHtml, "style");
    const lexCss = extractTagContent(lexHtml, "style");
    expect(ergCss).toBe(lexCss);
    expect(ergCss).toContain("white-space: pre-wrap;");

    for (const html of [ergHtml, lexHtml]) {
      const doc = new DOMParser().parseFromString(html, "text/html");
      for (const id of ["api-key", "save-key", "prompt", "send-btn", "status", "output"]) {
        expect(doc.getElementById(id), `missing #${id}`).not.toBeNull();
      }
      for (const check of ["key", "key-save", "input", "send"]) {
        expect(
          doc.querySelector(`[data-agent-check="${check}"]`),
          `missing data-agent-check="${check}"`
        ).not.toBeNull();
      }
    }
  });

  it("runs generated ergonomics peer no-key fallback with APCA bodyLc and mutedLc", async () => {
    localStorage.clear();
    mountGeneratedHtml(readGenerated("origins/ergonomics/index.html"));

    const promptEl = document.getElementById("prompt") as HTMLTextAreaElement;
    const sendBtn = document.getElementById("send-btn") as HTMLButtonElement;
    const statusEl = document.getElementById("status") as HTMLElement;
    const outEl = document.getElementById("output") as HTMLElement;

    promptEl.value = "Compute a high-contrast palette for an elevated strain band.";
    sendBtn.click();
    await new Promise((r) => setTimeout(r, 0));

    expect(statusEl.textContent).toBe("Recorded Run (no key supplied)");
    const payload = JSON.parse(outEl.textContent || "{}");
    const expected = resolveClampedPalette("high-contrast");

    expect(payload.fallbackUsed).toBe(true);
    expect(payload.result).toEqual({
      bgHex: expected.bgHex,
      textHex: expected.textHex,
      mutedHex: expected.mutedHex,
      bodyLc: expected.bodyLc,
      mutedLc: expected.mutedLc,
    });
    expect(payload.result.bodyLc).toBe(
      Math.abs(calcAPCA(payload.result.textHex, payload.result.bgHex))
    );
    expect(payload.result.mutedLc).toBe(
      Math.abs(calcAPCA(payload.result.mutedHex, payload.result.bgHex))
    );

    const keyInput = document.getElementById("api-key") as HTMLInputElement;
    const saveBtn = document.getElementById("save-key") as HTMLButtonElement;
    keyInput.value = "otari-demo-key";
    saveBtn.click();
    expect(localStorage.getItem("reflow_ergonomics_byok")).toBe("otari-demo-key");
    expect(statusEl.textContent).toBe("Key saved locally in this browser.");
  });

  it("runs generated ergonomics action bridge with allowlist and APCA palette parity", () => {
    mountGeneratedHtml(readGenerated("origins/ergonomics/bridge/action-bridge.html"));

    const postMessage = vi.fn();
    const fakeSource = { postMessage } as unknown as MessageEventSource;

    // Disallowed origin must be ignored
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: "https://untrusted.example",
        data: { type: "reflow:compute_apca_palette", polarity: "high-contrast", requestId: "req-0" },
        source: fakeSource,
      })
    );
    expect(postMessage).not.toHaveBeenCalled();

    // Allowed host origin receives APCA-computed palettes matching lib/engines/apca.ts
    const allowedOrigin = "https://reflow-host-a25.pages.dev";
    for (const [polarity, expectedMode] of [
      ["light", "light"],
      ["sepia", "sepia"],
      ["high-contrast", "high-contrast"],
      ["invalid", "light"],
    ] as const) {
      postMessage.mockClear();
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: allowedOrigin,
          data: { type: "reflow:compute_apca_palette", polarity, requestId: `req-${polarity}` },
          source: fakeSource,
        })
      );
      expect(postMessage).toHaveBeenCalledTimes(1);
      const [response, targetOrigin] = postMessage.mock.calls[0];
      const expected = resolveClampedPalette(expectedMode);

      expect(targetOrigin).toBe(allowedOrigin);
      expect(response).toEqual({
        type: "reflow:bridge_result",
        requestId: `req-${polarity}`,
        ok: true,
        result: {
          bgHex: expected.bgHex,
          textHex: expected.textHex,
          mutedHex: expected.mutedHex,
          bodyLc: expected.bodyLc,
          mutedLc: expected.mutedLc,
        },
      });
      expect(response.result.bodyLc).toBe(
        Math.abs(calcAPCA(response.result.textHex, response.result.bgHex))
      );
      expect(response.result.mutedLc).toBe(
        Math.abs(calcAPCA(response.result.mutedHex, response.result.bgHex))
      );
    }
  });

  it("runs generated lexicon peer BYOK key save and no-key Wiktionary fallback", async () => {
    localStorage.clear();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce({
      json: async () => ({
        en: [{ definitions: [{ definition: "<b>To revoke</b> or cancel." }] }],
      }),
    } as Response);

    try {
      mountGeneratedHtml(readGenerated("origins/lexicon/index.html"));

      const promptEl = document.getElementById("prompt") as HTMLTextAreaElement;
      const sendBtn = document.getElementById("send-btn") as HTMLButtonElement;
      const statusEl = document.getElementById("status") as HTMLElement;
      const outEl = document.getElementById("output") as HTMLElement;

      promptEl.value = "Look up the Wiktionary definition for rescind.";
      sendBtn.click();
      await new Promise((r) => setTimeout(r, 0));

      expect(fetchSpy).toHaveBeenCalledWith(
        "https://en.wiktionary.org/api/rest_v1/page/definition/rescind"
      );
      expect(statusEl.textContent).toBe("Recorded Run (no key supplied)");
      const payload = JSON.parse(outEl.textContent || "{}");
      expect(payload).toEqual({
        fallbackUsed: true,
        result: {
          term: "rescind",
          definition: "To revoke or cancel.",
          sourceUrl: "https://en.wiktionary.org/wiki/rescind",
        },
      });

      const keyInput = document.getElementById("api-key") as HTMLInputElement;
      const saveBtn = document.getElementById("save-key") as HTMLButtonElement;
      keyInput.value = "otari-lex-key";
      saveBtn.click();
      expect(localStorage.getItem("reflow_lexicon_byok")).toBe("otari-lex-key");
      expect(statusEl.textContent).toBe("Key saved locally in this browser.");
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
