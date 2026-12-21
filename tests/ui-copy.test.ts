import { describe, expect, it } from "vitest";
import { DEFAULT_SLY_DATA } from "../lib/engines/kinematics";
import {
  PROVIDER_PRESETS,
  REFLOW_SITE_ACTIONS,
  runAgentTurn,
} from "../lib/runtime/agent-loop";
import {
  ASSISTANT_COPY,
  PROVIDER_LABELS,
  SITE_ACTION_LABELS,
  SOURCE_STATUS_LABELS,
  buildIrreversibleActionConsent,
  buildPeerConnectionConsent,
  formatPeerStatus,
  formatToolTraceEntry,
  getPeerDisplayName,
  getProviderLabel,
  getSiteActionLabel,
  type ConsentPromptRequest,
} from "../lib/ui-copy";

describe("Plain-language UI copy registry", () => {
  it("covers every REFLOW_SITE_ACTIONS entry without website_* prefixes or raw JSON", () => {
    for (const action of REFLOW_SITE_ACTIONS) {
      expect(SITE_ACTION_LABELS[action.name]).toBeDefined();
      const label = getSiteActionLabel(action.name);
      expect(label.trim().length).toBeGreaterThan(0);
      expect(label).not.toMatch(/website_/i);
      expect(label).not.toMatch(/[{}]/);
    }
    expect(getSiteActionLabel("peer_reflow_ergonomics")).toBe("Layout and contrast helper");
    expect(getSiteActionLabel("peer_reflow_lexicon")).toBe("Glossary helper");
    expect(getSiteActionLabel("website_custom_action")).toBe("Custom action");
  });

  it("covers every PROVIDER_PRESETS entry with clean brand names and no transport jargon", () => {
    for (const preset of PROVIDER_PRESETS) {
      expect(PROVIDER_LABELS[preset.id]).toBeDefined();
      const label = getProviderLabel(preset.id);
      expect(preset.label).toBe(label);
      expect(label.trim().length).toBeGreaterThan(0);
      expect(label).not.toMatch(/CORS|BYOK|proxy/i);
    }
  });

  it("maps source status modes to Saved snapshot and Live", () => {
    expect(SOURCE_STATUS_LABELS.snapshot).toBe("Saved snapshot");
    expect(SOURCE_STATUS_LABELS.live).toBe("Live");
  });

  it("keeps assistant drawer copy free of internal persona IDs and jargon", () => {
    const visibleStrings = [
      ASSISTANT_COPY.personaName,
      ASSISTANT_COPY.drawerHeading,
      ASSISTANT_COPY.readyStatus,
      ASSISTANT_COPY.runningStatus,
      ASSISTANT_COPY.inputPlaceholder,
      ASSISTANT_COPY.fallbackStatus,
      ASSISTANT_COPY.offlineFallbackReply,
      ASSISTANT_COPY.keySavedLocally("otari"),
      ASSISTANT_COPY.completedStatus(120),
    ];

    for (const text of visibleStrings) {
      expect(text).not.toMatch(/surface_director|website_|BYOK|CORS|Recorded Run/i);
    }
    expect(ASSISTANT_COPY.personaName).toBe("Reading assistant");
    expect(ASSISTANT_COPY.offlineFallbackReply).toContain("Saved snapshot");
  });

  it("maps peer origins and statuses to friendly service names and plain privacy text", () => {
    expect(getPeerDisplayName("https://reflow-ergonomics-9gm.pages.dev")).toBe(
      "Layout and contrast helper"
    );
    expect(getPeerDisplayName("https://reflow-lexicon-d6r.pages.dev")).toBe("Glossary helper");
    expect(getPeerDisplayName("https://unknown.example.com")).toBe("External reading helper");

    const loaded = formatPeerStatus("loaded", 0);
    expect(loaded).toBe("Connected, no private data shared");
    expect(loaded).not.toMatch(/0B leaked|\.pages\.dev/i);

    for (const status of ["loaded", "declined", "blocked", "timeout", "error"] as const) {
      const formatted = formatPeerStatus(status, 0);
      expect(formatted).toContain("no private data shared");
      expect(formatted).not.toMatch(/0B leaked/i);
    }
  });

  it("formats tool traces with plain-language action names", () => {
    const trace = formatToolTraceEntry("website_set_typography_tokens", "succeeded");
    expect(trace).toBe("Adjust reading comfort: done");
    expect(trace).not.toContain("website_");
  });

  it("builds plain-language consent payloads with raw details tucked in technicalDetails", () => {
    const exportConsent = buildIrreversibleActionConsent(
      "website_export_verified_brief",
      "https://reflow-host.pages.dev",
      { format: "markdown" }
    );
    expect(exportConsent.title).toBe("Export verified reading brief");
    expect(exportConsent.title).not.toMatch(/website_/i);
    expect(exportConsent.destinationLabel).not.toContain(".pages.dev");
    expect(exportConsent.summary).toContain("Markdown");
    expect(exportConsent.summary).not.toMatch(/[{}]|website_|Arguments:/i);
    expect(exportConsent.technicalDetails?.actionName).toBe("website_export_verified_brief");
    expect(exportConsent.technicalDetails?.originUrl).toBe("https://reflow-host.pages.dev");
    expect(exportConsent.technicalDetails?.argumentsJson).toContain('"format": "markdown"');

    const peerConsent = buildPeerConnectionConsent({
      peerOrigins: [
        "https://reflow-ergonomics-9gm.pages.dev",
        "https://reflow-lexicon-d6r.pages.dev",
      ],
      actionName: "connect_peers",
      outboundPayload: { strainBand: "low", targetMinHitPx: 44 },
    });
    expect(peerConsent.title).toBe("Connect reading helpers");
    expect(peerConsent.destinationLabel).toBe("Layout and contrast helper, Glossary helper");
    expect(peerConsent.destinationLabel).not.toContain(".pages.dev");
    expect(peerConsent.summary).not.toMatch(/[{}]|website_/i);
    expect(peerConsent.technicalDetails?.originUrl).toContain("reflow-ergonomics-9gm.pages.dev");
    expect(peerConsent.technicalDetails?.argumentsJson).toContain('"strainBand": "low"');
  });

  it("returns Saved snapshot offline fallback and structured consent requests from runAgentTurn", async () => {
    const offline = await runAgentTurn({
      userMessage: "Check contrast",
      apiKey: "",
      baseUrl: "https://api.otari.ai/api/v1",
      model: "alibaba/qwen3.8-flash",
      slyData: DEFAULT_SLY_DATA,
      documentSummary: "SEC 2026-25756",
      ergonomicsOrigin: "https://reflow-ergonomics-9gm.pages.dev",
      lexiconOrigin: "https://reflow-lexicon-d6r.pages.dev",
      executeAction: async () => ({ ok: true, result: {} }),
      requestConsent: async () => "decline",
    });
    expect(offline.fallbackUsed).toBe(true);
    expect(offline.reply).toContain("Saved snapshot");
    expect(offline.reply).not.toContain("Recorded Run");

    const capturedConsents: ConsentPromptRequest[] = [];
    const statuses: string[] = [];
    let callCount = 0;

    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/reflow_host.network.json")) {
        return new Response(JSON.stringify({ tools: [] }), { status: 200 });
      }
      callCount += 1;
      if (callCount === 1) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  role: "assistant",
                  content: null,
                  tool_calls: [
                    {
                      id: "call_export",
                      type: "function",
                      function: {
                        name: "website_export_verified_brief",
                        arguments: JSON.stringify({ format: "json" }),
                      },
                    },
                    {
                      id: "call_peer",
                      type: "function",
                      function: {
                        name: "peer_reflow_ergonomics",
                        arguments: JSON.stringify({ request: "Check contrast" }),
                      },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { role: "assistant", content: "All set." } }],
        }),
        { status: 200 }
      );
    };

    await runAgentTurn({
      userMessage: "Export JSON brief and ask ergonomics peer",
      apiKey: "otk_v1_unit_test_dummy_key",
      baseUrl: "https://api.otari.ai/api/v1",
      model: "alibaba/qwen3.8-flash",
      slyData: DEFAULT_SLY_DATA,
      documentSummary: "SEC 2026-25756",
      ergonomicsOrigin: "https://reflow-ergonomics-9gm.pages.dev",
      lexiconOrigin: "https://reflow-lexicon-d6r.pages.dev",
      executeAction: async () => ({ ok: true, result: { exported: true } }),
      requestConsent: async (req) => {
        capturedConsents.push(req);
        return "decline";
      },
      onStatus: (s) => statuses.push(s),
      fetchImpl: mockFetch,
    });

    expect(capturedConsents).toHaveLength(2);

    const [exportReq, peerReq] = capturedConsents;
    expect(exportReq.title).toBe("Export verified reading brief");
    expect(exportReq.summary).toContain("JSON");
    expect(exportReq.summary).not.toMatch(/[{}]|website_/i);
    expect(exportReq.technicalDetails?.actionName).toBe("website_export_verified_brief");
    expect(exportReq.technicalDetails?.argumentsJson).toContain('"format": "json"');

    expect(peerReq.title).toBe("Connect to Layout and contrast helper");
    expect(peerReq.destinationLabel).toBe("Layout and contrast helper");
    expect(peerReq.summary).not.toMatch(/[{}]|pages\.dev/i);
    expect(peerReq.technicalDetails?.originUrl).toBe("https://reflow-ergonomics-9gm.pages.dev");
    expect(peerReq.technicalDetails?.actionName).toBe("peer_reflow_ergonomics");

    for (const status of statuses) {
      expect(status).not.toMatch(/website_|pages\.dev/i);
    }
  });
});
