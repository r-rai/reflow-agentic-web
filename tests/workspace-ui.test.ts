// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../frontend/src/App";

// Enable React act() environment for jsdom tests
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function findButton(container: HTMLElement, textMatch: string | RegExp): HTMLButtonElement {
  const buttons = Array.from(container.querySelectorAll("button"));
  const found = buttons.find((btn) => {
    const label = btn.textContent?.trim() ?? "";
    return typeof textMatch === "string" ? label === textMatch : textMatch.test(label);
  });
  if (!found) {
    throw new Error(`Button not found matching ${String(textMatch)}`);
  }
  return found;
}

describe("Reflow focus reading workspace & verification drawer", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.restoreAllMocks();
  });

  it("opens in single-pane Focus mode with zero .rf-original-prose and supports opt-in comparison views", () => {
    act(() => {
      root.render(React.createElement(App));
    });

    // Default Focus mode
    expect(container.querySelectorAll(".rf-original-prose")).toHaveLength(0);
    expect(container.querySelectorAll(".rf-adapted-prose").length).toBeGreaterThanOrEqual(1);
    expect(container.querySelectorAll(".rf-adapted-measure").length).toBeGreaterThanOrEqual(3);
    expect(findButton(container, "Focus").getAttribute("aria-pressed")).toBe("true");

    // Opt-in Side by side
    act(() => {
      findButton(container, "Side by side").click();
    });
    expect(container.querySelectorAll(".rf-original-prose").length).toBeGreaterThanOrEqual(3);

    // Opt-in Split curtain
    act(() => {
      findButton(container, "Split curtain").click();
    });
    expect(container.querySelectorAll(".rf-original-prose")).toHaveLength(1);

    // Back to Focus
    act(() => {
      findButton(container, "Focus").click();
    });
    expect(container.querySelectorAll(".rf-original-prose")).toHaveLength(0);
  });

  it("keeps verification diagnostics and 4-card benchmark strip inside the collapsible Technical proof drawer", () => {
    act(() => {
      root.render(React.createElement(App));
    });

    const detailsList = Array.from(container.querySelectorAll("details"));
    const techProof = detailsList.find((d) =>
      d.querySelector("summary")?.textContent?.includes("Technical proof")
    );
    expect(techProof).toBeTruthy();
    expect(techProof?.open).toBe(false);

    // Connect peers, Verify text lock, and benchmark cards must live inside Technical proof, not outside
    const connectBtn = findButton(container, "Connect peers");
    const tamperBtn = findButton(container, "Verify text lock");
    expect(techProof?.contains(connectBtn)).toBe(true);
    expect(techProof?.contains(tamperBtn)).toBe(true);
    expect(techProof?.textContent).toContain("Contrast gain");
    expect(techProof?.textContent).toContain("Min tap height");
    expect(techProof?.textContent).toContain("Words per block");
    expect(techProof?.textContent).toContain("Sent to peers");

    // Outside Technical proof, the reading controls panel has no verification buttons
    const readingControlsHeading = Array.from(container.querySelectorAll("h3")).find(
      (h) => h.textContent?.trim() === "Reading controls"
    );
    expect(readingControlsHeading).toBeTruthy();
    const readingControlsCard = readingControlsHeading?.closest("div.rounded-xl");
    expect(readingControlsCard?.textContent).not.toContain("Connect peers");
    expect(readingControlsCard?.textContent).not.toContain("Verify text lock");

    // Expand Technical proof and run Verify text lock
    act(() => {
      techProof!.open = true;
      tamperBtn.click();
    });
    expect(techProof?.textContent).toContain("Tampered edit rejected");
  });

  it("toggles Margin definitions sidebar and reverts it cleanly via Undo step", () => {
    act(() => {
      root.render(React.createElement(App));
    });

    expect(container.querySelector("aside")).not.toBeNull();
    expect(findButton(container, /Margin definitions/)).toBeTruthy();

    // Hide margin definitions
    act(() => {
      findButton(container, /Margin definitions/).click();
    });
    expect(container.querySelector("aside")).toBeNull();
    expect(findButton(container, /Margin definitions/).textContent).toContain("Off");

    // Undo step restores the sidebar
    act(() => {
      findButton(container, /^Undo step/).click();
    });
    expect(container.querySelector("aside")).not.toBeNull();
    expect(findButton(container, /Margin definitions/).textContent).toContain("On");
  });

  it("switches theme polarity without changing dialValue or slyData and supports Undo step", () => {
    act(() => {
      root.render(React.createElement(App));
    });

    const slider = container.querySelector('input[type="range"][aria-label="Comfort dial"]') as HTMLInputElement;
    expect(slider.value).toBe("52");

    // Capture initial sly_data JSON from Technical proof drawer
    const techProof = Array.from(container.querySelectorAll("details")).find((d) =>
      d.querySelector("summary")?.textContent?.includes("Technical proof")
    )!;
    const initialSlyPre = techProof.querySelectorAll("pre")[0].textContent;

    // Switch to Sepia
    act(() => {
      findButton(container, "Sepia").click();
    });
    expect(document.documentElement.style.getPropertyValue("--rf-bg")).toBe("#F4ECD8");
    expect(slider.value).toBe("52");
    expect(techProof.querySelectorAll("pre")[0].textContent).toBe(initialSlyPre);

    // Switch to High contrast
    act(() => {
      findButton(container, "High contrast").click();
    });
    expect(document.documentElement.style.getPropertyValue("--rf-bg")).toBe("#101216");
    expect(slider.value).toBe("52");
    expect(techProof.querySelectorAll("pre")[0].textContent).toBe(initialSlyPre);

    // Undo step reverts back to Sepia
    act(() => {
      findButton(container, /^Undo step/).click();
    });
    expect(document.documentElement.style.getPropertyValue("--rf-bg")).toBe("#F4ECD8");
  });

  it("validates Federal Register lookup format and loads a live rule without sending slyData", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        id: "fedreg-2026-29999",
        source: "federal-register",
        documentNumber: "2026-29999",
        title: "Clean Air Emissions Reporting Standards",
        agencyOrDomain: "Environmental Protection Agency",
        publishedDate: "2026-12-18",
        commentCloseDate: "2027-02-18",
        sourceUrl: "https://www.federalregister.gov/d/2026-29999",
        paragraphs: [
          {
            id: "fr-2026-29999-p1",
            text: "The Environmental Protection Agency is establishing updated monitoring and reporting procedures under 40 CFR 98.3 for covered industrial facilities operating continuous emissions monitors across regulated jurisdictions.",
            citations: ["40 CFR 98.3"],
          },
        ],
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    act(() => {
      root.render(React.createElement(App));
    });

    const input = container.querySelector("#fedreg-lookup-input") as HTMLInputElement;
    const form = input.closest("form") as HTMLFormElement;
    const initialTitle = container.querySelector("h2")?.textContent;

    // Invalid format shows inline alert and preserves current document
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(input, "invalid-99");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("YYYY-NNNNN");
    expect(container.querySelector("h2")?.textContent).toBe(initialTitle);
    expect(fetchMock).not.toHaveBeenCalled();

    // Valid format fetches /api/fedreg-body, normalizes missing jargonTerms to [], appends & activates
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(input, "2026-29999");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0];
    expect(calledUrl).toBe("/api/fedreg-body?doc=2026-29999");
    expect(calledInit?.body).toBeUndefined();

    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.querySelector("h2")?.textContent).toBe("Clean Air Emissions Reporting Standards");
    expect(container.textContent).toContain("No margin definitions available for this document.");
    const select = container.querySelector("#doc-select") as HTMLSelectElement;
    expect(select.value).toBe("fedreg-2026-29999");
  });
});
