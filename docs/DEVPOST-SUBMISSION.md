# Devpost Submission Copy — Reflow

**Live Demo:** https://reflow-host-a25.pages.dev · **Ergonomics Peer:** https://reflow-ergonomics-9gm.pages.dev · **Lexicon Peer:** https://reflow-lexicon-d6r.pages.dev · **GitHub (Apache-2.0):** https://github.com/r-rai/reflow-agentic-web · **Demo Video (2 min):** Add YouTube URL before final submission

## Elevator Pitch
Reflow is a living reading surface for the Open Agentic Web that reshapes dense public regulations around your reading strain — keeping sensitive signals strictly on device (`0 bytes` leaked) and refusing any altered word via a cryptographic verbatim lock.

## Inspiration (The Problem)
Public regulations like U.S. Federal Register proposed rules are published as walls of nested 100-word clauses, tight leading, and tiny interactive links. Readers dealing with hand tremor, low vision, or reading fatigue shouldn't have to upload disability or behavioral data to a remote server — or trust a chatbot that might paraphrase or alter legal text. Section 7 of the Open Agentic Web MVP specification imagined websites that *"auto redesign a web page as it is being used."* **Reflow** brings that vision to life without a chatbox as the primary interface.

## What It Does
- **Side-by-Side Hero & Split Curtain:** Opens instantly on real SEC proposed rule `2026-25756` (no login, no key required) with aligned **Original vs. Adapted** verbatim clauses and cited Wiktionary/Wikipedia margin definitions, plus a **Split curtain** toggle for direct scrubbing.
- **Comfort Dial & Living `Aa` Preview Strip:** Tune spacing, type size, contrast (`88–105 Lc`), and tap targets with one slider or a 9-tile interactive preference strip driven by client-side preferential Bayesian optimization (`Top pick` highlights the GP-ranked candidate).
- **3 Independent Cross-Origin Specialists:** Clicking **Connect peers** opens a fail-closed Consent Card showing the exact anonymized payload before verifying and loading `reflow-ergonomics` and `reflow-lexicon` from separate Cloudflare Pages HTTPS+CORS origins.
- **Verbatim Text Lock & Privacy Proof:** Click **Verify text lock** to watch a single-word legal substitution (`rescind` → `expand`) get deterministically blocked, and inspect **Technical proof** to verify `0 bytes` of on-device pointer/zoom telemetry leave the tab.

## How It Aligns With the Judging Criteria

### Technological Implementation
Reflow conforms to Open Agentic Web MVP Profile 0.3 across **3 independent Cloudflare Pages origins** (`agent-manifest.json`, `*.network.json`, `links.json`, CORS `*`, `bridge/action-bridge.html`). It passes Cognizant's official Stage-1 conformance checker (`check_site.mjs`) locally across all 3 origins and pairs a deterministic FIPS 180-4 SHA-256 Verbatim Text Lock, a fail-closed consent gate addressing upstream issue `#284`, a `10s` peer timeout breaker addressing `#252`, and a strict BYOK passthrough proxy (`/api/byok/*` returning `401` without visitor credentials). Live multi-step tool calling was verified end-to-end with MiniMax `MiniMax-M2.5`, alongside configured presets for Mozilla Otari, OpenRouter, OpenAI, and Gemini `gemini-3.1-flash-lite`.

### Design
Built like an archival broadsheet (`#F9F7F2` paper, `#181A1F` ink, `#1D4ED8` cobalt accent, sentence case, strict 4px grid) with zero dark-mode clichés or status-pill walls. Primary labels stay plain-language, tucking academic citations, raw SHA-256 digests, and protocol details into a collapsible **Technical proof** drawer. Verified across desktop (`1440×900`) and mobile (`390×844`) with zero console errors, zero failed requests, and zero horizontal overflow.

### Potential Impact
Anyone navigating dense government rules, clinical notices, or technical documentation gets instant, private readability gains — raising APCA contrast from `85.8` to `97.1` (light) / `104.7` (high-contrast), expanding interactive targets from `18px` to `58px` (lowering Fitts difficulty from `3.84` to `2.36` bits), and shortening average block length from `28.9` to `24.7` words (3-document average) — with `100%` verbatim wording preserved and `0 bytes` of biometric telemetry transmitted.

### Quality of the Idea
Instead of building another chat auditor, trust scanner, or procurement demo, Reflow implements the Open Agentic Web specification's overlooked non-chatbot thesis: independent cross-origin agents that physically co-author the page you are reading while treating your browser as a private trust boundary.

## Challenges We Ran Into & What We Learned
- **Stage-1 `AgentMatch` verification:** Running the official `check_site.mjs` checker caught that our initial browser loop paraphrased the published `surface_director` instructions; loading the exact published `instructions` string verbatim immediately unlocked full Stage-1 compliance across all 3 origins.
- **Provider CORS & reasoning tags:** MiniMax and Gemini OpenAI-compatible endpoints restrict direct browser CORS and MiniMax emits `<think>` blocks; solving this with a strict Spec §4 passthrough Worker proxy and client-side `<think>` stripping kept visitor keys strictly user-owned and output crisp.
- **Curtain readability:** Initial full-document overlay clipping created blank voids; focusing the draggable curtain per paragraph with unclipped margin definitions and a **Side by side** toggle made both desktop and mobile legible.

## What's Next
- Expand live source presets beyond Federal Register proposed rules and Wikipedia (e.g., FDA DailyMed drug labels and municipal notices).
- Add real-user pointer-trace replay imports and publish reusable Web Component packages for the ergonomics and lexicon peers.
- Submit Reflow to the `cognizant-ai-labs/agentic-web` community directory (`docs/agentic_websites.md`).
