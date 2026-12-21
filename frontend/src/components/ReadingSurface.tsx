import React, { useEffect, useRef, useState } from "react";
import type {
  ClauseNode,
  DocumentParagraph,
  JargonGloss,
  PaletteTokens,
  VerbatimVerification,
} from "@lib/contracts";

export interface ClauseBreakdownItem {
  paragraph: DocumentParagraph;
  clauses: ClauseNode[];
  verification: VerbatimVerification;
}

export interface ReadingSurfaceProps {
  docId: string;
  clauseBreakdowns: ClauseBreakdownItem[];
  jargonTerms: JargonGloss[];
  clauseSplitEnabled: boolean;
  glossesVisible: boolean;
  clauseIndentPx: number;
  palette: PaletteTokens;
  onPointerReversal: (dist: number) => void;
}

const clampCurtainPct = (pct: number) => Math.max(8, Math.min(92, Math.round(pct)));

export const ReadingSurface = React.memo(function ReadingSurface({
  docId,
  clauseBreakdowns,
  jargonTerms,
  clauseSplitEnabled,
  glossesVisible,
  clauseIndentPx,
  palette,
  onPointerReversal,
}: ReadingSurfaceProps) {
  // Isolated split curtain state (0..100%), compare mode, and focused paragraph index
  const [curtainPct, setCurtainPct] = useState<number>(42);
  const [compareMode, setCompareMode] = useState<"curtain" | "side-by-side">("side-by-side");
  const [focusedParaIdx, setFocusedParaIdx] = useState<number>(0);

  const curtainRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<HTMLButtonElement | null>(null);
  const curtainLabelRef = useRef<HTMLSpanElement | null>(null);
  const draggingRef = useRef<boolean>(false);
  const curtainRectRef = useRef<DOMRect | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const liveCurtainPctRef = useRef<number>(42);
  const lastMoveRef = useRef<{ x: number; y: number; dx: number; t: number } | null>(null);

  // Reset focused paragraph when switching documents
  useEffect(() => {
    setFocusedParaIdx(0);
  }, [docId]);

  useEffect(() => {
    liveCurtainPctRef.current = curtainPct;
  }, [curtainPct]);

  // Drag listeners: zero React re-renders and zero synchronous getBoundingClientRect() per pointermove
  useEffect(() => {
    const applyCurtainDom = (pct: number) => {
      if (curtainRef.current) {
        curtainRef.current.style.setProperty("--rf-curtain-pct", `${pct}%`);
      }
      if (handleRef.current) {
        handleRef.current.setAttribute("aria-valuenow", String(pct));
      }
      if (curtainLabelRef.current) {
        curtainLabelRef.current.textContent = `Drag divider (${pct}%)`;
      }
    };

    const onMove = (e: PointerEvent) => {
      if (!draggingRef.current) return;
      let rect = curtainRectRef.current;
      if (!rect && curtainRef.current) {
        rect = curtainRef.current.getBoundingClientRect();
        curtainRectRef.current = rect;
      }
      if (!rect || rect.width <= 0) return;

      const pct = clampCurtainPct(((e.clientX - rect.left) / rect.width) * 100);
      liveCurtainPctRef.current = pct;

      if (rafIdRef.current === null) {
        rafIdRef.current = window.requestAnimationFrame(() => {
          rafIdRef.current = null;
          applyCurtainDom(liveCurtainPctRef.current);
        });
      }
    };

    const finishDrag = () => {
      if (!draggingRef.current) return;
      draggingRef.current = false;
      curtainRectRef.current = null;
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      const finalPct = liveCurtainPctRef.current;
      applyCurtainDom(finalPct);
      setCurtainPct(finalPct);
    };

    const onResize = () => {
      curtainRectRef.current = null;
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", finishDrag);
    window.addEventListener("pointercancel", finishDrag);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", finishDrag);
      window.removeEventListener("pointercancel", finishDrag);
      window.removeEventListener("resize", onResize);
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, []);

  // Passive local pointer-kinematics tracker (strictly on device in sly_data)
  const handleReadingPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingRef.current) return;
    const now = performance.now();
    const prev = lastMoveRef.current;
    if (prev && now - prev.t > 24 && now - prev.t < 200) {
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      const dist = Math.hypot(dx, dy);
      const flipped = prev.dx !== 0 && dx * prev.dx < -18;
      if (flipped && dist > 10) {
        onPointerReversal(dist);
      }
    }
    lastMoveRef.current = { x: e.clientX, y: e.clientY, dx: prev ? e.clientX - prev.x : 0, t: now };
  };

  return (
    <section aria-label="Original and adapted reading comparison" className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-[#4b5262]">
        <div className="flex flex-wrap items-center gap-1.5">
          <span ref={curtainLabelRef}>
            {compareMode === "curtain" ? `Drag divider (${curtainPct}%)` : "Aligned comparison"}
          </span>
          {compareMode === "curtain" && clauseBreakdowns.length > 1 && (
            <div
              className="ml-2 flex items-center gap-1"
              role="tablist"
              aria-label="Focus paragraph in curtain"
            >
              {clauseBreakdowns.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  role="tab"
                  aria-selected={focusedParaIdx === idx}
                  onClick={() => setFocusedParaIdx(idx)}
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition ${
                    focusedParaIdx === idx
                      ? "border-[#1d4ed8] bg-[#1d4ed8] text-white"
                      : "border-[#cfc9bc] bg-white text-[#4b5262] hover:border-[#1d4ed8]"
                  }`}
                >
                  P{idx + 1}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-[#d6d0c4] bg-white p-0.5">
          <button
            type="button"
            onClick={() => setCompareMode("curtain")}
            className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
              compareMode === "curtain"
                ? "bg-[#1d4ed8] text-white"
                : "text-[#4b5262] hover:text-[#181a1f]"
            }`}
          >
            Split curtain
          </button>
          <button
            type="button"
            onClick={() => setCompareMode("side-by-side")}
            className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
              compareMode === "side-by-side"
                ? "bg-[#1d4ed8] text-white"
                : "text-[#4b5262] hover:text-[#181a1f]"
            }`}
          >
            Side by side
          </button>
        </div>
      </div>

      <div
        onPointerMove={handleReadingPointerMove}
        className={`grid gap-4 ${glossesVisible ? "lg:grid-cols-[1fr_250px]" : ""}`}
      >
        {/* Primary Reading Surface (never slices margin definitions) */}
        <div className="min-w-0 space-y-4">
          {compareMode === "curtain" ? (
            (() => {
              const safeIdx = Math.min(focusedParaIdx, Math.max(0, clauseBreakdowns.length - 1));
              const focused = clauseBreakdowns[safeIdx];
              const rest = clauseBreakdowns
                .map((item, idx) => ({ item, idx }))
                .filter(({ idx }) => idx !== safeIdx);

              return (
                <>
                  {focused && (
                    <div
                      ref={curtainRef}
                      className="relative overflow-hidden rounded-xl border border-[#d6d0c4] bg-white shadow-xs"
                      style={
                        {
                          minHeight: "280px",
                          "--rf-curtain-pct": `${curtainPct}%`,
                        } as React.CSSProperties
                      }
                    >
                      {/* Base layer: Adapted focused paragraph */}
                      <div className="rf-adapted-prose p-5 sm:p-7">
                        <div className="mb-2 flex items-center justify-end text-[11px] font-medium text-[#4b5262]">
                          <span>Adapted layout · P{safeIdx + 1}</span>
                        </div>
                        <article className="rf-adapted-measure space-y-2">
                          {clauseSplitEnabled ? (
                            <div className="space-y-1.5">
                              {focused.clauses.map((node) => (
                                <p
                                  key={node.id}
                                  className="rf-serif m-0 rounded-md px-2 py-0.5 transition-colors"
                                  style={{
                                    marginLeft: `${node.depth * clauseIndentPx}px`,
                                    borderLeft:
                                      node.depth > 0 ? `2px solid ${palette.accentHex}33` : "none",
                                    paddingLeft: node.depth > 0 ? "12px" : "0px",
                                  }}
                                >
                                  {node.text}
                                </p>
                              ))}
                            </div>
                          ) : (
                            <p className="rf-serif m-0">{focused.paragraph.text}</p>
                          )}
                          {focused.paragraph.citations.length > 0 && (
                            <div className="flex flex-wrap gap-2 pt-1">
                              {focused.paragraph.citations.map((cite) => (
                                <span
                                  key={cite}
                                  className="inline-flex items-center rounded-md border px-2.5 text-xs font-medium"
                                  style={{
                                    minHeight: "var(--rf-target-min)",
                                    borderColor: palette.borderHex,
                                    color: palette.mutedHex,
                                  }}
                                >
                                  {cite}
                                </span>
                              ))}
                            </div>
                          )}
                        </article>
                      </div>

                      {/* Overlay layer: Original dense focused paragraph */}
                      <div
                        className="rf-original-prose pointer-events-none absolute inset-0 overflow-hidden p-5 sm:p-7"
                        style={{
                          clipPath: "inset(0 calc(100% - var(--rf-curtain-pct, 42%)) 0 0)",
                        }}
                        aria-hidden="true"
                      >
                        <div className="mb-2 text-[11px] font-medium text-[#5c5850]">
                          Original dense text · P{safeIdx + 1}
                        </div>
                        <p className="rf-serif m-0 max-w-none">{focused.paragraph.text}</p>
                      </div>

                      {/* Interactive split handle — centered cleanly inside focused paragraph */}
                      <button
                        ref={handleRef}
                        type="button"
                        aria-label="Drag to compare original and adapted text"
                        aria-valuemin={8}
                        aria-valuemax={92}
                        aria-valuenow={curtainPct}
                        role="slider"
                        onPointerDown={(e) => {
                          draggingRef.current = true;
                          curtainRectRef.current =
                            curtainRef.current?.getBoundingClientRect() ?? null;
                          const target = e.currentTarget;
                          if (typeof target.setPointerCapture === "function") {
                            try {
                              target.setPointerCapture(e.pointerId);
                            } catch {
                              // Ignore capture errors for synthetic pointer events
                            }
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "ArrowLeft") {
                            setCurtainPct((v) => {
                              const next = Math.max(8, v - 4);
                              liveCurtainPctRef.current = next;
                              return next;
                            });
                          }
                          if (e.key === "ArrowRight") {
                            setCurtainPct((v) => {
                              const next = Math.min(92, v + 4);
                              liveCurtainPctRef.current = next;
                              return next;
                            });
                          }
                        }}
                        className="absolute bottom-0 top-0 z-10 w-6 -translate-x-1/2 cursor-ew-resize focus:outline-none"
                        style={{ left: "var(--rf-curtain-pct, 42%)" }}
                      >
                        <span className="absolute bottom-0 left-1/2 top-0 w-0.5 -translate-x-1/2 bg-[#1d4ed8]" />
                        <span className="absolute left-1/2 top-1/2 flex h-9 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-md border border-[#1d4ed8] bg-white text-xs font-semibold text-[#1d4ed8] shadow-sm">
                          ⋮
                        </span>
                      </button>
                    </div>
                  )}

                  {/* Remaining paragraphs rendered cleanly in full adapted layout */}
                  {rest.length > 0 && (
                    <div className="rf-adapted-prose space-y-4 rounded-xl border border-[#dfdbd2] p-5 sm:p-7">
                      <div className="text-[11px] font-medium" style={{ color: palette.mutedHex }}>
                        Remaining paragraphs (click any paragraph to compare in the curtain above)
                      </div>
                      {rest.map(({ item: { paragraph, clauses }, idx }) => (
                        <article
                          key={paragraph.id}
                          onClick={() => setFocusedParaIdx(idx)}
                          className="rf-adapted-measure cursor-pointer space-y-1.5 rounded-lg border border-transparent p-2 -m-2 transition hover:border-[#1d4ed8]/35"
                          title={`Focus paragraph ${idx + 1} in split curtain`}
                        >
                          {clauseSplitEnabled ? (
                            <div className="space-y-1.5">
                              {clauses.map((node) => (
                                <p
                                  key={node.id}
                                  className="rf-serif m-0 rounded-md px-2 py-0.5"
                                  style={{
                                    marginLeft: `${node.depth * clauseIndentPx}px`,
                                    borderLeft:
                                      node.depth > 0 ? `2px solid ${palette.accentHex}33` : "none",
                                    paddingLeft: node.depth > 0 ? "12px" : "0px",
                                  }}
                                >
                                  {node.text}
                                </p>
                              ))}
                            </div>
                          ) : (
                            <p className="rf-serif m-0">{paragraph.text}</p>
                          )}
                          {paragraph.citations.length > 0 && (
                            <div className="flex flex-wrap gap-2 pt-1">
                              {paragraph.citations.map((cite) => (
                                <span
                                  key={cite}
                                  className="inline-flex items-center rounded-md border px-2.5 text-xs font-medium"
                                  style={{
                                    minHeight: "var(--rf-target-min)",
                                    borderColor: palette.borderHex,
                                    color: palette.mutedHex,
                                  }}
                                >
                                  {cite}
                                </span>
                              ))}
                            </div>
                          )}
                        </article>
                      ))}
                    </div>
                  )}
                </>
              );
            })()
          ) : (
            /* Side-by-side aligned paired rows (zero mid-word clipping) */
            <div className="space-y-3">
              {clauseBreakdowns.map(({ paragraph, clauses }, idx) => (
                <div
                  key={paragraph.id}
                  className="grid overflow-hidden rounded-xl border border-[#d6d0c4] bg-white md:grid-cols-2"
                >
                  <div className="rf-original-prose border-b border-[#d6d0c4] p-4 sm:p-5 md:border-b-0 md:border-r">
                    <div className="mb-1.5 text-[11px] font-medium text-[#5c5850]">
                      Original dense text · P{idx + 1}
                    </div>
                    <p className="rf-serif m-0">{paragraph.text}</p>
                  </div>
                  <div className="rf-adapted-prose p-4 sm:p-5">
                    <div
                      className="mb-1.5 text-[11px] font-medium"
                      style={{ color: palette.mutedHex }}
                    >
                      Adapted layout · P{idx + 1}
                    </div>
                    {clauseSplitEnabled ? (
                      <div className="space-y-1.5">
                        {clauses.map((node) => (
                          <p
                            key={node.id}
                            className="rf-serif m-0 rounded-md py-0.5"
                            style={{
                              marginLeft: `${Math.min(node.depth * clauseIndentPx, 40)}px`,
                              borderLeft:
                                node.depth > 0 ? `2px solid ${palette.accentHex}33` : "none",
                              paddingLeft: node.depth > 0 ? "10px" : "0px",
                            }}
                          >
                            {node.text}
                          </p>
                        ))}
                      </div>
                    ) : (
                      <p className="rf-serif m-0">{paragraph.text}</p>
                    )}
                    {paragraph.citations.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-2">
                        {paragraph.citations.map((cite) => (
                          <span
                            key={cite}
                            className="inline-flex items-center rounded-md border px-2.5 text-xs font-medium"
                            style={{
                              minHeight: "var(--rf-target-min)",
                              borderColor: palette.borderHex,
                              color: palette.mutedHex,
                            }}
                          >
                            {cite}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Dedicated unclipped Margin Definitions column */}
        {glossesVisible && (
          <aside
            className="h-fit space-y-3 rounded-xl border p-4 sm:p-5"
            style={{
              backgroundColor: palette.surfaceHex,
              borderColor: palette.borderHex,
            }}
          >
            <h3 className="text-xs font-semibold tracking-normal" style={{ color: palette.mutedHex }}>
              Margin definitions
            </h3>
            {jargonTerms.map((g) => (
              <div
                key={g.term}
                className="space-y-1 border-t pt-2.5 text-xs leading-relaxed first:border-t-0 first:pt-0"
                style={{ borderColor: palette.borderHex }}
              >
                <a
                  href={g.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center font-semibold underline underline-offset-2"
                  style={{
                    minHeight: "var(--rf-target-min)",
                    color: palette.accentHex,
                  }}
                >
                  {g.term}
                </a>
                <p className="m-0" style={{ color: palette.mutedHex }}>
                  {g.definition}
                </p>
              </div>
            ))}
          </aside>
        )}
      </div>
    </section>
  );
});
