# Dual-Agent Handoff Log (Antigravity <-> Claude Code)

Keep this file under 60 lines (gate warns above 80 lines; never delete the required section headings). Append checkpoint usage, LLM spend, and milestone history to `docs/AGENT-LOG.md`.

## Current Milestone & Live Links
- **Checkpoint / Phase:** CP3-ready (Local P0 + P1 Polish Complete — awaiting user go-ahead for final GitHub push, live deploy, live screenshot refresh & `<2 min` YouTube video)
- **Last Gate (`VERIFY_SUBMIT=1 bash scripts/verify.sh`):** PASS 4/4 (10/10 smoke, `metrics.json --check`, 3 polished screenshots) · **Tag:** `rc-1` (remote still on `442e05c`; polish edits local only)
- **Active Work Order (`docs/plans/`):** none
- **Live / Demo Target:**
  - Local: `http://127.0.0.1:5173` (host) · `:5174` (ergonomics) · `:5175` (lexicon) via `npm run dev:local`
  - Remote (last push `rc-1`): `https://reflow-host-a25.pages.dev` · `https://reflow-ergonomics-9gm.pages.dev` · `https://reflow-lexicon-d6r.pages.dev`
  - Repo: `https://github.com/r-rai/reflow-agentic-web` (official Apache-2.0 `LICENSE`)
- **Sponsor / Model API Ping:** MiniMax `MiniMax-M2.5` multi-step tool loop PASS (`HTTP 200`, `website_inspect_dom_metrics`, `<think>` stripped, `~$0.001`); Gemini preset updated to `gemini-3.1-flash-lite` (key unset).

## Active 3-Worker Swarm Locks (Prefer Antigravity `/swarm` with `workspace: "share"`)
- **Worker 1 (`lib/`, `functions/`, `origins/`, `backend/`, `api/`, `server/`, `app/api/`, root manifests, `.env.example`):** [Idle]
- **Worker 2 (`frontend/` incl. `frontend/package.json` + lockfile + `frontend/public/`, `src/`, `components/`):** [Idle]
- **Worker 3 (`seed/`, `tests/`, `scripts/app/`, `scripts/quickstart.sh`, non-gate workflows, `docs/assets/`, `docs/metrics.json`, `README.md`):** [Idle]

## Requests (Cross-Lock Edits — Owner Applies & Deletes Line)
- None. Format: `[from Worker N] -> [Owner]: add env var / route field / README attribution ...`

## Recent Decisions & Changed Files
- [CP2-polish] Fixed both P0s (`Side by side` default hero eliminating curtain clipping; verbatim official Apache-2.0 `LICENSE`) and all 9 P1s (APCA contrast ramp `88.3–100.9 Lc` light / `104.7 Lc` HC, `Aa` gallery swatches + GP `Top pick` badge, `rollbackToStep()` restoring `dialValue` + `manualMinTarget`, `seed/demo-data.json` `broker-dealer` + full glosses + `14 CFR part 71` + `(i.e.,`, `vite.config.ts` `allowedSubPath` parity, peer HTML `10s` timeout/`res.ok`/`<think>` strip/synced `bodyLc`, exact `README.md`/`DEMO-SCRIPT.md`/`DEVPOST-SUBMISSION.md` metrics & truthful peer wording).
- [CP2-contracts] Extended `lib/contracts.ts`: `MutationRevision.{dialValue, manualMinTarget}`, `GalleryCandidate.isTopPick?`.
- [CP2-stage1] Official `check_site.mjs --local-site --scripted-only` passed 3/3 local origins (`5173`, `5174`, `5175`).
