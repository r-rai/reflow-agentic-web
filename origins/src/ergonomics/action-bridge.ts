import { getPeerPalette } from "./palettes";

const ALLOWED = new Set(["https://reflow-host-a25.pages.dev"]);

window.addEventListener("message", (event) => {
  if (!ALLOWED.has(event.origin)) return;
  const msg = (event.data || {}) as {
    type?: unknown;
    polarity?: unknown;
    requestId?: unknown;
  };
  if (msg.type === "reflow:compute_apca_palette") {
    const result = getPeerPalette(msg.polarity);
    (event.source as Window | null)?.postMessage(
      { type: "reflow:bridge_result", requestId: msg.requestId, ok: true, result },
      event.origin
    );
  }
});
