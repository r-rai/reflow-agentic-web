# Reflow

A living reading surface for the Open Agentic Web that reshapes dense public regulations and technical pages around your reading strain — keeping biometric signals strictly on device (`0 bytes` leaked) and refusing any altered word via a SHA-256 Verbatim Text Lock.

**Live Demo:** https://reflow-host-a25.pages.dev · **One-Click Exploration:** opens directly on live SEC proposed rule `2026-25756` (no sign-up) · **Independent Peers:** [Ergonomics](https://reflow-ergonomics-9gm.pages.dev) · [Lexicon](https://reflow-lexicon-d6r.pages.dev) · **Source:** https://github.com/r-rai/reflow-agentic-web

![Reflow side-by-side desktop hero comparing raw dense Federal Register prose against adapted verbatim clauses and unclipped margin definitions](docs/assets/01-hero.png)

## The Problem
Dense U.S. Federal Register proposed rules and technical references pack 80–120 word nested clauses, low contrast, and tiny interactive targets onto hostile layouts. Citizens and professionals with motor, visual, or cognitive strain are forced either to leak sensitive disability telemetry to third-party services or trust a black-box chatbot that can paraphrase or silently alter legal wording.

## What It Does
1. **Instant Before / After Hook (`0:00–0:10`):** Opens directly on real SEC proposed rule `2026-25756` with a draggable **Original / Adapted Split Curtain** and an aligned **Side by side** toggle, paired with unclipped Wiktionary/Wikipedia margin definitions.
2. **Adaptive Comfort Dial & 3-Origin Peer Verification (`0:10–0:50`):** Drag the **Comfort Dial**, tap a **3×3 `Aa` preview tile** (GP-ranked with a `Top pick` indicator), or pick a **Reading strain** preset to evolve typography, APCA contrast (`88–105 Lc`), and tap targets live while an explicit fail-closed **Consent Card** verifies and loads two independent Cloudflare Pages peer agent networks (`reflow-ergonomics`, `reflow-lexicon`).
3. **Verifiable Safety & Integrity (`0:50–2:00`):** Click **Verify text lock** to watch a real 1-word legal tamper (`rescind` → `expand`) get deterministically rejected, open **Technical proof** for the `0 bytes` biometric `sly_data` boundary audit and fail-closed `#284` consent test, or expand **AI model settings** to run BYOK agent turns with MiniMax, Gemini, Otari, OpenRouter, or OpenAI.

![Reflow workflow showing Steady-hand assist, Comfort Dial with Aa swatches and Top pick badge, loaded cross-origin peers with 0B leaked, and summary metrics](docs/assets/02-workflow.png)

![Reflow verification showing tampered edit rejected by the SHA-256 Verbatim Text Lock and Technical proof boundary drawer](docs/assets/03-result.png)

## How It Works
```mermaid
flowchart LR
  IN["Live Federal Register / Seeded Rule"] --> HOST["Origin 1: reflow-host\n(Split Curtain + Verbatim Lock)"]
  SLY[("Private On-Device sly_data\njitter / overshoot / zoom")] --> HOST
  HOST -- "Consent Card (0B biometric)" --> ERG["Origin 2: reflow-ergonomics\n(APCA / Fitts + Gallery)"]
  HOST -- "Consent Card (0B biometric)" --> LEX["Origin 3: reflow-lexicon\n(Wiktionary + Clauses)"]
  HOST --> BYOK["BYOK Router (Otari / OpenRouter / OpenAI\nor /api/byok Passthrough Proxy)"]
  HOST --> FB[("Deterministic Recorded Run\nFallback (No Key Required)")]
```

**Research & anti-wrapper technical depth (MVP Profile 0.3, Spec §7 realization):**
- **Core Deterministic Engine (`lib/engines/kinematics.ts`, `lib/engines/apca.ts`):** Pointer-kinematics cognitive friction field modeled on Arapakis & Leiva (*ACM SIGIR 2016/2020*), paired with WCAG 3.0 APCA perceptual luminance contrast clamping (`|Lc| >= 75` body, `>= 60` muted) and Fitts's Law hit-target sizing (`>= 44px`).
- **Signature Interactive Lens (`lib/engines/sequential-gallery.ts`):** Sequential Gallery preferential Bayesian optimization modeled on Koyama, Sato & Goto (*ACM SIGGRAPH 2020/2017*), projecting an 8D typographic/layout phenotype onto the 1D **Comfort Dial** and 3×3 preview strip via an RBF-kernel Bradley-Terry surrogate.
- **Security & Protocol Invariants:**
  - **SHA-256 Verbatim Text Lock (`lib/engines/verbatim-guard.ts`, `lib/engines/clause-parser.ts`):** FIPS 180-4 SHA-256 digest over canonical tokens verifies every clause breakdown before render and fails closed on any added, dropped, or altered word/number/citation.
  - **Fail-Closed Consent Gate (`lib/runtime/consent.ts`):** Fixes upstream `cognizant-ai-labs/agentic-web` issue `#284` — only exact literal `"allow"` grants cross-origin contact; `"no"`, `"cancel"`, `"deny"`, `Escape`, or empty values resolve to `"decline"`.
  - **Peer Timeout Breaker (`lib/runtime/peer-loader.ts`):** Fixes upstream issue `#252` with a hard `10000ms` `AbortController` circuit breaker and deterministic fallback.
  - **Spec §4 Strict BYOK Passthrough Proxy (`functions/worker.ts`):** Forwards visitor `Authorization` headers untouched to MiniMax or Gemini, returns HTTP `401` immediately when missing, and never substitutes server credentials.

## Verified Metrics
All values below are measured deterministically on 3 real third-party documents we did not author (SEC `2026-25756`, FAA `2026-25836`, Wikipedia `Pharmacokinetics`).

| Metric | Value | Artifact Path | Regenerator Command |
| :--- | :--- | :--- | :--- |
| Real documents / paragraphs evaluated | `3` / `10` | `docs/metrics.json` | `node scripts/app/bench-metrics.mjs --check` |
| SHA-256 verbatim token preservation | `100%` | `docs/metrics.json` | `node scripts/app/bench-metrics.mjs --check` |
| Tampered legal edit (`rescind` → `expand`) rejected | `true` | `docs/metrics.json` | `node scripts/app/bench-metrics.mjs --check` |
| Biometric `sly_data` bytes leaked to peers | `0 bytes` | `docs/metrics.json` | `node scripts/app/bench-metrics.mjs --check` |
| Contrast gain (APCA Lc, raw → light / high-contrast) | `85.8` → `97.1` / `104.7` | `docs/metrics.json` | `node scripts/app/bench-metrics.mjs --check` |
| Min tap height & Fitts ID (240px distance) | `18px` (`3.84` bits) → `58px` (`2.36` bits) | `docs/metrics.json` | `node scripts/app/bench-metrics.mjs --check` |
| Average words per block (3-doc avg, sentence → clause) | `28.9` → `24.7` | `docs/metrics.json` | `node scripts/app/bench-metrics.mjs --check` |
| HTTP/CORS/`401` proxy checks + Stage-1 official checker | `PASS` (3/3 live HTTPS origins on `check_site.mjs --scripted-only`; live HTTP/CORS/`401` script) | `scripts/app/verify-conformance.mjs` | `node scripts/app/verify-conformance.mjs` |

## Run It Locally
```bash
git clone https://github.com/r-rai/reflow-agentic-web.git && cd reflow-agentic-web
cp .env.example .env         # optional: add keys for live BYOK calls; works offline without keys
bash scripts/quickstart.sh   # install, typecheck, build, smoke tests (10/10), and metrics --check
npm run dev:local            # starts all 3 origins locally (5173 host, 5174 ergonomics, 5175 lexicon)
```

## Sponsor Technologies & Attributions
| Provider / Standard | Capability in Core Flow | Implementation Path |
| :--- | :--- | :--- |
| Open Agentic Web MVP Profile 0.3 | 3-origin `agent-manifest.json`, `.network.json`, `links.json`, CORS headers, BYOK, `sly_data` | `frontend/public/`, `origins/ergonomics/`, `origins/lexicon/` |
| Mozilla Otari | Default manifest BYOK router (`https://api.otari.ai/api/v1`) | `frontend/public/agent-manifest.json`, `lib/runtime/agent-loop.ts` |
| Cloudflare Pages & Workers | 3 HTTPS+CORS origin deployments + `/api/byok/*` passthrough proxy + `/api/fedreg-body` | `functions/worker.ts`, `scripts/app/build-worker.mjs` |

## AI Tools, Models, Datasets & Libraries Used
| Name | Category | Role |
| :--- | :--- | :--- |
| MiniMax `MiniMax-M2.5` | Runtime AI model (BYOK) | Verified multi-step tool-calling loop (`website_inspect_dom_metrics`) via `/api/byok/minimax/v1` |
| Google Gemini `gemini-3.1-flash-lite` | Runtime AI model (BYOK) | Configured demo/backup preset via `/api/byok/gemini/v1beta/openai` |
| Mozilla Otari / OpenRouter / OpenAI | Runtime AI routers (BYOK) | Direct browser-CORS OpenAI-compatible inference presets |
| U.S. Federal Register API (`v1`) | Public real-world corpus | Live open-comment proposed rules (`2026-25756`, `2026-25836`) |
| Wikipedia & Wiktionary REST APIs | Public real-world corpus | Live technical article text and cited margin definitions |
| React 19, Vite 6, Tailwind CSS v4, Vitest, esbuild, TypeScript | Open-source libraries | Frontend UI, build pipeline, Worker bundler, and offline smoke tests |
| Google Antigravity (Gemini) & Claude Code | AI coding agents | Sprint planning, implementation, visual QA, and audit automation |

**Process & Disclosures:** Built during the Open Agentic Web Challenge window using public, verbatim third-party regulatory and reference data. Pre-fetched offline fallback snapshots are visibly labeled `"Recorded Run"`. See [`docs/DISCLOSURES.md`](docs/DISCLOSURES.md) for full details.

## Team
- Ravi Rai (`r-rai`) — Creator, Architecture, Engineering & Design

## License
Licensed under the **Apache License 2.0** — see [`LICENSE`](LICENSE).
