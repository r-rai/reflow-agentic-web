# Agent Usage, Spend & Milestone Log

Append-only history for checkpoint `/usage` quota snapshots, product LLM spend, and milestone reviews. Keep `docs/HANDOFF.md` as the compact rolling baton (<60 lines) and record durable logs here.

## Checkpoint Quota Log (`/usage` — 5h & Weekly)

Log Claude Pro `/usage` (5h session % and weekly %) and Antigravity quota notes at every checkpoint (`CP0`–`CP4`) so high-intensity sprints have early cap warnings.

| Checkpoint | Timestamp | Claude 5h % | Claude Weekly % | Model / Mode | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| CP0 | — | — | — | `opus` / `sonnet` | Initial kickoff & SPEC review |
| CP0-freeze | 2026-12-19 | — | — | Antigravity (`Neon` + 5 scouts + 2 crowd sims + contrarian) | Froze **Reflow** (Merge A) spec, 3-origin architecture, real `seed/demo-data.json`, and `cp1-walking-skeleton.md` |
| CP1 | 2026-12-19 | — | — | Antigravity (`Neon` + Cloudflare MCP + `gh`) | Built full skeleton, deployed 3 live `*.pages.dev` origins, verified proxy/CORS/smoke, pushed `r-rai/reflow-agentic-web`, tagged `rc-1` |

## Product LLM Spend Ledger

Track all product/pipeline LLM calls against the cap approved in `docs/SPEC.md` §3 and active `docs/plans/*.md` work orders.

| Timestamp | Provider / Model | Work Order / Stage | Requests / Tokens | Est. Cost (USD) | Cap Remaining |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 2026-12-19 | None (zero product LLM calls) | CP0 | 0 / 0 | `$0.00` | `$5.00` |
| 2026-12-19 | MiniMax / `MiniMax-M2.5` (via `/api/byok/minimax/v1`) | CP1 live ping | 1 / 0 (HTTP 429 code 2056 quota limit) | `$0.00` | `$5.00` |

## Milestone & Review History

- **[CP0]:** Repository initialized from `hackathon-agent-kit`.
- **[CP0-freeze]:** Audited Devpost rules, MVP Profile 0.3, `conformance/criteria.mjs`, and 191 live submissions. Froze **Reflow** (`docs/SPEC.md`, `docs/GOALS.md`, `docs/plans/cp1-walking-skeleton.md`), fetched real verbatim seed records (`seed/demo-data.json`), updated `CLAUDE.md` and `scripts/secret-patterns.txt` (`otk_v1_`).
- **[CP1]:** Built `lib/contracts.ts`, 5 pure-TS deterministic engines (`apca`, `kinematics`, `sequential-gallery`, `verbatim-guard`, `clause-parser`), MVP 0.3 runtime (`#284` fail-closed consent, `#252` `<10s` timeout breaker, OpenAI-compat agent loop), Cloudflare Pages Worker (`_worker.js`), editorial React 19 UI, Origins 2 & 3 static bundles, `tests/smoke.test.ts` (9/9 PASS), `docs/metrics.json` (`100%` verbatim, `0 B` biometric leak), and deployed 3 live GitHub-connected Cloudflare Pages origins (`reflow-host-a25.pages.dev`, `reflow-ergonomics-9gm.pages.dev`, `reflow-lexicon-d6r.pages.dev`). MiniMax proxy verified end-to-end (upstream `429` Token Plan quota limit `2056`). Fixed `scripts/test-gate.sh` sandbox check for `scripts/quickstart.sh`.
