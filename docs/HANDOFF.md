# Dual-Agent Handoff Log (Antigravity <-> Claude Code)

Keep this file under 60 lines (gate warns above 80 lines; never delete the required section headings). Append checkpoint usage, LLM spend, and milestone history to `docs/AGENT-LOG.md`.

## Current Milestone & Live Links
- **Checkpoint / Phase:** CP0 — Frozen (ready to execute CP1 Walking Skeleton)
- **Last Gate (`bash scripts/verify.sh`):** Pending CP0 verification · **Tag:** none
- **Active Work Order (`docs/plans/`):** `docs/plans/cp1-walking-skeleton.md`
- **Live / Demo Target:** 3 Cloudflare Pages origins (`reflow-host`, `reflow-ergonomics`, `reflow-lexicon`) — pending CP1 deploy
- **Sponsor / Model API Ping:** MiniMax (`MiniMax-M2.5` dev) + Gemini (`gemini-2.5-flash` demo/backup) via Spec §4 `/api/byok/[[path]]` — pending CP1 ping

## Active 3-Worker Swarm Locks (Prefer Antigravity `/swarm` with `workspace: "share"`)
- **Worker 1 (`lib/`, `functions/`, `origins/`, `backend/`, `api/`, `server/`, `app/api/`, root manifests, `.env.example`):** [Idle — queued for CP1]
- **Worker 2 (`frontend/` incl. `frontend/package.json` + lockfile + `frontend/public/`, `src/`, `components/`):** [Idle — queued for CP1]
- **Worker 3 (`seed/`, `tests/`, `scripts/app/`, `scripts/quickstart.sh`, non-gate workflows, `docs/assets/`, `docs/metrics.json`, `README.md`):** [Idle — queued for CP1]

## Requests (Cross-Lock Edits — Owner Applies & Deletes Line)
- None. Format: `[from Worker N] -> [Owner]: add env var / route field / README attribution ...`

## Recent Decisions & Changed Files
- [CP0] Selected **Merge A — Reflow** (Spec §7 living self-redesigning reading surface: SIGIR '16/'20 pointer kinematics + WCAG 3.0 APCA/Fitts + SIGGRAPH '20 Sequential Gallery, guarded by SHA-256 Verbatim Text Lock, fail-closed `#284` consent, `<10s` `#252` timeout, `0 bytes` biometric `sly_data`).
- [CP0] Audited all 191 live entries in `docs/agentic_websites.md` + `conformance/criteria.mjs` (28 checks) + 3 published judges (Babak Hodjat, Ramesh Raskar, Risto Miikkulainen).
- [CP0] Materialized `docs/SPEC.md`, `docs/GOALS.md`, `docs/plans/cp1-walking-skeleton.md`, `seed/demo-data.json` (real SEC `2026-25756`, FAA `2026-25836`, Wikipedia `Pharmacokinetics` + Wiktionary/Wikipedia glosses + tamper test), `CLAUDE.md`, and `otk_v1_` in `scripts/secret-patterns.txt`.
