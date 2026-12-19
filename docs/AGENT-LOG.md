# Agent Usage, Spend & Milestone Log

Append-only history for checkpoint `/usage` quota snapshots, product LLM spend, and milestone reviews. Keep `docs/HANDOFF.md` as the compact rolling baton (<60 lines) and record durable logs here.

## Checkpoint Quota Log (`/usage` — 5h & Weekly)

Log Claude Pro `/usage` (5h session % and weekly %) and Antigravity quota notes at every checkpoint (`CP0`–`CP4`) so high-intensity sprints have early cap warnings.

| Checkpoint | Timestamp | Claude 5h % | Claude Weekly % | Model / Mode | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| CP0 | — | — | — | `opus` / `sonnet` | Initial kickoff & SPEC review |
| CP0-freeze | 2026-12-19 | — | — | Antigravity (`Neon` + 5 scouts + 2 crowd sims + contrarian) | Froze **Reflow** (Merge A) spec, 3-origin architecture, real `seed/demo-data.json`, and `cp1-walking-skeleton.md` |
| CP1 | 2026-12-19 | — | — | Antigravity (`Neon` + Cloudflare MCP + `gh`) | Built full skeleton, deployed 3 live `*.pages.dev` origins, verified proxy/CORS/smoke, pushed `r-rai/reflow-agentic-web`, tagged `rc-1` |
| CP3-freeze | 2026-12-19 | — | — | Antigravity (Cloudflare MCP + `browser` `flash` + `gh`) | Deployed `953f5fb` across all 3 Cloudflare Pages origins, passed official Stage-1 `check_site.mjs` `3/3` on live HTTPS, refreshed live screenshots, prepped `freeze` |

## Product LLM Spend Ledger

Track all product/pipeline LLM calls against the cap approved in `docs/SPEC.md` §3 and active `docs/plans/*.md` work orders.

| Timestamp | Provider / Model | Work Order / Stage | Requests / Tokens | Est. Cost (USD) | Cap Remaining |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 2026-12-19 | None (zero product LLM calls) | CP0 | 0 / 0 | `$0.00` | `$5.00` |
| 2026-12-19 | MiniMax / `MiniMax-M2.5` (via `/api/byok/minimax/v1`) | CP1 live ping | 1 / 0 (HTTP 429 code 2056 quota limit) | `$0.00` | `$5.00` |
| 2026-12-19 | MiniMax / `MiniMax-M2.5` (via local `/api/byok/minimax/v1`) | CP2 ping + tool loop | 3 / 1,104 (889 tool loop + 215 OK) | `<$0.01` | `$4.99` |
| 2026-12-19 | MiniMax / `MiniMax-M2.5` (via live Worker `reflow-host-a25.pages.dev/api/byok/minimax/v1`) | CP3 live Worker ping | 1 / 214 (HTTP 200, 2721ms, 204 prompt + 10 completion) | `<$0.01` | `$4.98` |

## Milestone & Review History

- **[CP0]:** Repository initialized from `hackathon-agent-kit`.
- **[CP0-freeze]:** Audited Devpost rules, MVP Profile 0.3, `conformance/criteria.mjs`, and 191 live submissions. Froze **Reflow** (`docs/SPEC.md`, `docs/GOALS.md`, `docs/plans/cp1-walking-skeleton.md`), fetched real verbatim seed records (`seed/demo-data.json`), updated `CLAUDE.md` and `scripts/secret-patterns.txt` (`otk_v1_`).
- **[CP1]:** Built `lib/contracts.ts`, 5 pure-TS deterministic engines (`apca`, `kinematics`, `sequential-gallery`, `verbatim-guard`, `clause-parser`), MVP 0.3 runtime (`#284` fail-closed consent, `#252` `<10s` timeout breaker, OpenAI-compat agent loop), Cloudflare Pages Worker (`_worker.js`), editorial React 19 UI, Origins 2 & 3 static bundles, `tests/smoke.test.ts` (9/9 PASS), `docs/metrics.json` (`100%` verbatim, `0 B` biometric leak), and deployed 3 live GitHub-connected Cloudflare Pages origins (`reflow-host-a25.pages.dev`, `reflow-ergonomics-9gm.pages.dev`, `reflow-lexicon-d6r.pages.dev`). MiniMax proxy verified end-to-end (upstream `429` Token Plan quota limit `2056`). Fixed `scripts/test-gate.sh` sandbox check for `scripts/quickstart.sh`.
- **[CP2 local conformance + live MiniMax + pre-submit `judge-auditor`]:** MiniMax `MiniMax-M2.5` multi-step tool calling passed (`HTTP 200`, `website_inspect_dom_metrics`, `<think>` stripped); Gemini preset updated to `gemini-3.1-flash-lite`; official `conformance/check_site.mjs --local-site --scripted-only` returned **`Result: PASS` on all 3 local origins (`5173`, `5174`, `5175`)**; `VERIFY_SUBMIT=1 bash scripts/verify.sh` passed (`10/10` smoke tests, 3 screenshots in `docs/assets/`); read-only `judge-auditor`: **7.75/10** weighted (Tech 7.5, Design 6.5, Impact 8.0, Idea 9.0) — 2 P0 (Split Curtain hero clipping, garbled `LICENSE`) + 9 P1 findings before final push.
- **[CP2 P0+P1 local polish]:** Replaced `LICENSE` with verbatim Apache-2.0, defaulted hero to `Side by side` (zero clipping), cleaned `seed/demo-data.json` (11/11 complete glosses, `broker-dealer`, `14 CFR part 71`, `(i.e.,`), widened APCA ramp (`88.3–100.9 Lc` light / `104.7 Lc` HC), added live `Aa` gallery swatches + GP `Top pick` badge, fixed `rollbackToStep()`, added dev proxy `allowedSubPath` allowlist + peer HTML `10s` timeouts/`res.ok`/`<think>` stripping, regenerated `docs/metrics.json`, synced `README.md`/`DEMO-SCRIPT.md`/`DEVPOST-SUBMISSION.md`, and re-captured all 3 host-verified screenshots (`01-hero.png`, `02-workflow.png`, `03-result.png`). `VERIFY_SUBMIT=1 bash scripts/verify.sh` PASS (10/10 smoke).
- **[CP3 freeze & live HTTPS verification]:** Pushed `953f5fb` (GitHub Actions CI `50478837853` SUCCESS), deployed all 3 Cloudflare Pages projects (`reflow-host-a25.pages.dev`, `reflow-ergonomics-9gm.pages.dev`, `reflow-lexicon-d6r.pages.dev`), verified live `verify-conformance.mjs` (all 9 CORS manifest/links/network + `/api/byok/*` `401` + `/api/fedreg-body` `200`), verified live Cloudflare Worker MiniMax ping (`HTTP 200`, `2721ms`, `214` tokens, `<think>` stripped), passed official Cognizant Stage-1 `conformance/check_site.mjs --scripted-only` **3/3 live HTTPS origins** (`PASS`), refreshed all 3 `1440x900` screenshots in `docs/assets/` from live `https://reflow-host-a25.pages.dev`, removed `templates/` via `cleanup-for-submit.sh --apply`, and validated `VERIFY_SUBMIT=1` + clean `/tmp/fresh-check` quickstart before tagging `freeze`.
