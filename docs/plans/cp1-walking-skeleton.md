# Work Order: CP1 Walking Skeleton, 3-Origin Deploy & Provider Pings

- **Status:** `active`
- **Checkpoint:** CP1
- **Owner:** Antigravity
- **Plan File:** `docs/plans/cp1-walking-skeleton.md`

## 1. Goal
Build the working **Reflow** walking skeleton across 3 independent Cloudflare Pages HTTPS+CORS origins (`reflow-host`, `reflow-ergonomics`, `reflow-lexicon`), freeze `lib/contracts.ts`, implement the deterministic core engines and security invariants (SHA-256 Verbatim Text Lock, fail-closed `#284` consent, `<10s` `#252` timeout breaker, `0 bytes` biometric `sly_data`), wire live MiniMax & Gemini pings through a strict Spec §4 passthrough BYOK proxy, pass offline smoke tests + Stage-1 `conformance/check_site.mjs`, push to remote GitHub with green CI, and tag `rc-1`.

## 2. SPEC §1 Compliance Check
- **Rubric Criteria Targeted:** Technological Implementation (25%), Design (25%), Potential Impact (25%), Quality of the Idea (25%) — plus Stage-1 Pass/Fail conformance (`S1–S2`, `M1–M5`, `L1`, `N1–N12`, `F1`, `P1–P6`).
- **Rules / Conflict Check:**
  - `data-agent-check="key|key-save|input|send"` markers visible on `/` (never rely on `demo`/`no key` button labels for the automated checker).
  - `/api/byok/[[path]]` forwards visitor `Authorization` header verbatim and returns HTTP `401` on invalid keys (never substitutes a server key).
  - Consent cards fail closed: any non-explicit-allow action resolves to exact `"decline"` with `data-d="decline"` preserved (`#284`).
  - Public `agent-manifest.json`, `links.json`, and `*.network.json` served over HTTPS with `Access-Control-Allow-Origin: *` on all 3 origins.
  - Apache-2.0 `LICENSE` committed in repo root.

## 3. Product LLM Spend Cap
| Provider / Model | Cap (USD) | Reset Window | Owner Approval |
| :--- | :--- | :--- | :--- |
| MiniMax / `MiniMax-M2.5` (dev & testing) | `$2.00` | Sprint (CP1–CP4) | User (2026-12-19) |
| Google Gemini / `gemini-2.5-flash` (demo & backup) | `$3.00` | Sprint (CP1–CP4) | User (2026-12-19) |

## 4. Ordered Steps & Exit Gates
1. **Worker 1 — Contracts, Deterministic Engines, Functions & Origins 2/3 (`lib/`, `functions/`, `origins/`, root configs, `.env.example`):**
   - Scaffold root `package.json`, `tsconfig.json`, `vitest.config.ts`, `.env.example`, and frozen `lib/contracts.ts`.
   - Implement deterministic pure-TS engines: `lib/engines/apca.ts`, `lib/engines/kinematics.ts`, `lib/engines/sequential-gallery.ts`, `lib/engines/verbatim-guard.ts` (SHA-256 normalized token digest lock), and `lib/engines/clause-parser.ts`.
   - Implement MVP 0.3 browser runtime helpers (`lib/runtime/`) with fail-closed `#284` consent gate, `10000ms` `#252` peer timeout breaker, and deny-by-default `sly_data` filter (`0 bytes` biometric egress).
   - Implement Cloudflare Pages Functions: `functions/api/byok/[[path]].ts` (strict passthrough proxy for MiniMax/Gemini) and `functions/api/fedreg-body.ts` (sanitized Federal Register body fetcher with `ACAO: *`).
   - Build static Origins 2 & 3 packages: `origins/ergonomics/` and `origins/lexicon/` with `agent-manifest.json`, `*.network.json`, `links.json`, `bridge/action-bridge.html`, and `_headers` (`Access-Control-Allow-Origin: *`).
   - Exit gate: `npx tsc --noEmit` exits `0` and all JSON manifests parse cleanly.
2. **Worker 2 — Host Editorial UI & Origin 1 Bundle (`frontend/`):**
   - Scaffold `frontend/` (Vite 6 + React 19 + Tailwind CSS v4) in the archival broadsheet drafting-paper aesthetic (`#F9F7F2`, `#181A1F`, `#1D4ED8`, sentence case, 4px grid, zero neon/pill-walls).
   - Add Origin 1 public OAW artifacts under `frontend/public/` (`agent-manifest.json`, `reflow_host.network.json`, `links.json`, `bridge/action-bridge.html`, `_headers`).
   - Render instant zero-key live document (`seed/demo-data.json` fallback -> `"Recorded Run"` status line, live Federal Register fetch -> `Live`), draggable **Original / Adapted Split Curtain**, **Comfort Dial + 3×3 Preview Strip**, reversible **Undo Step** scrubber, **Reading Strain** preset trigger, **Verify Text Lock** tamper demo button, cross-origin **Consent Card** (`data-d="decline"`), collapsible `"Technical proof"` drawer, and collapsible **AI Model Settings** panel with `data-agent-check="key|key-save|input|send"` markers.
   - Exit gate: `npm run build` exits `0` and renders at `1440×900` and `390×844` with zero horizontal overflow.
3. **Worker 3 — Smoke Suite, Quickstart, Benchmarks & License (`seed/`, `tests/`, `scripts/app/`, `scripts/quickstart.sh`, `LICENSE`):**
   - Add offline Vitest suite `tests/smoke.test.ts` testing APCA math, Sequential Gallery convergence, SHA-256 Verbatim Text Lock rejecting `tamperTestCase`, fail-closed `#284` consent, `sly_data` zero-leak filter, `#252` timeout breaker, and MVP 0.3 manifest schema parity across all 3 origins.
   - Write `scripts/quickstart.sh`, `scripts/app/bench-metrics.mjs` (`--check` mode updating/verifying `docs/metrics.json`), `scripts/app/verify-conformance.mjs`, and Apache-2.0 `LICENSE`.
   - Exit gate: `npm run test:smoke` and `node scripts/app/bench-metrics.mjs --check` exit `0` offline with no keys or running server.
4. **Live Provider Ping, 3-Origin Cloudflare Pages Deploy & CI:**
   - Ping MiniMax (`MiniMax-M2.5`) and Gemini (`gemini-2.5-flash`) through `/api/byok/[[path]]` (verify valid key succeeds and fake key returns HTTP `401`) and log spend in `docs/AGENT-LOG.md`.
   - Verify live Federal Register & Wiktionary CORS fetch returns `200` + `ACAO: *`.
   - Deploy all 3 origins (`reflow-host`, `reflow-ergonomics`, `reflow-lexicon`) to Cloudflare Pages, run official `conformance/check_site.mjs` against all 3 URLs, push to GitHub remote with green `.github/workflows/verify.yml`, and tag `rc-1`.
   - Exit gate: `bash scripts/verify.sh` exits `0`, live origins return HTTP `200` + `ACAO: *`, and `rc-1` is tagged.

## 5. Cut Lines (If Time Runs Low)
- Drop the 3×3 live micro-preview grid polish or extra Wikipedia document presets before sacrificing: (1) 3-origin HTTPS+CORS deployment, (2) Stage-1 `check_site.mjs` pass, (3) SHA-256 Verbatim Text Lock tamper rejection, or (4) draggable Original/Adapted Split Curtain + Comfort Dial.

## 6. Report-Back Block
- **Commits made:** [pending CP1]
- **Gate (`bash scripts/verify.sh`) result:** [pending CP1]
- **Items done / deferred:** [pending CP1]
- **Out-of-lock files touched:** [None]
- **Checkpoint `/usage` snapshot:** [pending CP1]
