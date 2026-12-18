---
name: frontend-engineer
description: Swarm Worker 2 skill for building the host-native interactive vertical slice UI, <300ms quiet status feedback, hands-on Before/After proof, <60s judge onboarding, and zero-jargon drawers.
---

# Frontend Vertical-Slice Engineer (Swarm Worker 2)

**Write Scope:** `frontend/` (including `frontend/package.json` + lockfile), `src/`, `components/`, `app/` (except `app/api/`). Put frontend helpers in `src/lib/` or `frontend/lib/`, never root `lib/`. Stage only owned paths (`git add frontend/ ...`) unless running in isolated `workspace: "share"`.

## Steps
1. Read `docs/SPEC.md` (especially §2 `UI Direction & Jargon Ban` and `<60s` onboarding path), `docs/GOALS.md`, `docs/HANDOFF.md`, and `seed/demo-data.json`.
2. Build the primary end-to-end user journey strictly against the locked contracts in `docs/SPEC.md` §4 (wire a typed API client with clean seeded fallback until Worker 1's route is live, then connect live immediately).
3. **Host-Width First & `<60s` Onboarding:**
   - If the app embeds in a narrow host surface (e.g., Jira issue panel `~340px`, VS Code sidebar), design the compact single-column layout first so the verdict sits cleanly above the fold without horizontal scroll.
   - For standalone `web-live-url`, place a clean **`Demo Mode`** button in the top bar that pre-loads realistic domain data with zero login wall. When running unconfigured in a judge's fresh environment, render a **1-click sample template / copyable quick-setup card** alongside `"Recorded Run"` exploration so judges succeed live in under 60 seconds.
4. **Judge-Winning UX & Quiet `<300ms` Feedback (Zero Pill Walls):**
   - Show **1 calm inline loading line or live text stream** within `300ms` *only while fetching*, collapsing into 1 compact source badge (`Live` or `"Recorded Run"`) once ready—never render permanent numbered stage-pill strips (`1..5`) or `>2` header badges.
   - Pair a **visceral `"Before -> After"` hero visual** (split diff, pleated comparison, interactive chart) with **1 hands-on interactive control** (live what-if simulator, inline tweaker, or 1-click threshold test)—never build a passive read-only report viewer.
   - Keep primary headings in **plain user domain language** (sentence case); tuck academic paper names, raw SHA-256 digests, and formal tags into a collapsible `"Technical proof"` `<details>` drawer.
5. Ensure zero placeholder strings (`"asdf"`, `"foo"`, `"test123"`, `Lorem ipsum`, `John Doe`, `user@example.com`) exist anywhere in JSX/HTML.
6. Run `VERIFY_FAST=1 bash ./scripts/verify.sh`, then verify the live route renders cleanly with zero console/network errors before handing off to `/design-specialist` Pass 2.
- **Native Execution:** Antigravity runs as Worker 2 via `/swarm` (`workspace: "share"`) and delegates visual checks to `browser` (`Model: "flash"`); Claude Code runs in `.claude/worktrees/*` and verifies via Playwright / headless browser CLI.
