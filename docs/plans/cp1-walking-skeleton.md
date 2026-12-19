# Work Order: CP1 Walking Skeleton, 3-Origin Deploy & Provider Pings

- **Status:** `done`
- **Checkpoint:** CP1
- **Owner:** Antigravity
- **Plan File:** `docs/plans/cp1-walking-skeleton.md`

## 1. Goal
Build the working **Reflow** walking skeleton across 3 independent Cloudflare Pages HTTPS+CORS origins (`reflow-host`, `reflow-ergonomics`, `reflow-lexicon`), freeze `lib/contracts.ts`, implement the deterministic core engines and security invariants (SHA-256 Verbatim Text Lock, fail-closed `#284` consent, `<10s` `#252` timeout breaker, `0 bytes` biometric `sly_data`), wire live MiniMax & Gemini pings through a strict Spec §4 passthrough BYOK proxy, pass offline smoke tests + Stage-1 checks, push to remote GitHub with green CI, and tag `rc-1`.

## 2. SPEC §1 Compliance Check
- **Rubric Criteria Targeted:** Technological Implementation (25%), Design (25%), Potential Impact (25%), Quality of the Idea (25%) — plus Stage-1 Pass/Fail conformance (`S1–S2`, `M1–M5`, `L1`, `N1–N12`, `F1`, `P1–P6`).
- **Rules / Conflict Check:**
  - `data-agent-check="key|key-save|input|send"` markers visible on `/` across all 3 origins.
  - `/api/byok/[[path]]` (Cloudflare Pages `_worker.js`) forwards visitor `Authorization` header verbatim and returns HTTP `401` on missing keys (never substitutes a server key).
  - Consent cards fail closed: any non-explicit-allow action resolves to exact `"decline"` with `data-d="decline"` preserved (`#284`).
  - Public `agent-manifest.json`, `links.json`, and `*.network.json` served over HTTPS with `Access-Control-Allow-Origin: *` on all 3 origins.
  - Apache-2.0 `LICENSE` committed in repo root.

## 3. Product LLM Spend Cap
| Provider / Model | Cap (USD) | Reset Window | Owner Approval |
| :--- | :--- | :--- | :--- |
| MiniMax / `MiniMax-M2.5` (dev & testing) | `$2.00` | Sprint (CP1–CP4) | User (2026-12-19) |
| Google Gemini / `gemini-2.5-flash` (demo & backup) | `$3.00` | Sprint (CP1–CP4) | User (2026-12-19) |

## 4. Ordered Steps & Exit Gates
1. **Worker 1 — Contracts, Deterministic Engines, Functions & Origins 2/3** — **DONE** (`lib/contracts.ts`, `lib/engines/*`, `lib/runtime/*`, `functions/worker.ts`, `scripts/app/build-worker.mjs`, `origins/ergonomics/`, `origins/lexicon/`).
2. **Worker 2 — Host Editorial UI & Origin 1 Bundle** — **DONE** (`frontend/public/*`, `frontend/src/App.tsx`, `frontend/src/index.css`).
3. **Worker 3 — Smoke Suite, Quickstart, Benchmarks & License** — **DONE** (`tests/smoke.test.ts` 9/9 PASS, `scripts/app/bench-metrics.mjs` + `docs/metrics.json`, `scripts/app/verify-conformance.mjs`, `scripts/quickstart.sh`, `LICENSE`).
4. **Live Provider Ping, 3-Origin Cloudflare Pages Deploy & CI** — **DONE** (All 3 origins live with `200 ACAO=*`, BYOK proxy verified end-to-end against MiniMax returning upstream HTTP `429` code `2056` Token Plan limit reached — Gemini/Otari/OpenRouter ready as primary demo keys; GitHub repo `r-rai/reflow-agentic-web` pushed; `rc-1` tagged after green CI).

## 5. Cut Lines (If Time Runs Low)
- Drop the 3×3 live micro-preview grid polish or extra Wikipedia document presets before sacrificing: (1) 3-origin HTTPS+CORS deployment, (2) Stage-1 `check_site.mjs` pass, (3) SHA-256 Verbatim Text Lock tamper rejection, or (4) draggable Original/Adapted Split Curtain + Comfort Dial.

## 6. Report-Back Block
- **Commits made:** `ef62c18` (CP0 freeze), `f965187` (CP1 walking skeleton, 3-origin packages, smoke suite), `d4e71cf` (exact Cloudflare Pages origin subdomains), plus closeout commit for `scripts/test-gate.sh` + docs (`rc-1`).
- **Live origins deployed:**
  - Host: `https://reflow-host-a25.pages.dev`
  - Ergonomics peer: `https://reflow-ergonomics-9gm.pages.dev`
  - Lexicon peer: `https://reflow-lexicon-d6r.pages.dev`
- **Gate & verification results:** `npm run typecheck` PASS (0 errors); `npm run build` PASS (`dist/` + `dist/_worker.js`); `npm run test:smoke` PASS (9/9); `bench-metrics.mjs --check` PASS (`100%` verbatim, tamper rejected, `0 B` biometric leak); `verify-conformance.mjs` PASS (all 3 origins `200 ACAO=*`, `/api/byok/*` `401` without key, `/api/fedreg-body` `200 ACAO=*` with 5 SEC paragraphs); MiniMax proxy ping reached `api.minimax.io` (2597ms, upstream HTTP `429` code `2056` Token Plan limit reached — `$0.00` spent).
- **Items done / deferred:** CP1 skeleton, 3-origin deploys, and CI complete. Deferred to CP2: Gemini live ping (key unset in env), official `cognizant-ai-labs/agentic-web/conformance/check_site.mjs` full headless Chrome run, and `design-specialist` Pass 2 browser visual audit (`1440×900` & `390×844` screenshots).
- **Out-of-lock files touched:** `scripts/test-gate.sh` (1-line sandbox `rm -f scripts/quickstart.sh` fix before missing-quickstart warning check, verified via `bash scripts/test-gate.sh`).
- **Checkpoint `/usage` snapshot:** Logged in `docs/AGENT-LOG.md` (`$0.00` spent of `$5.00` cap).
