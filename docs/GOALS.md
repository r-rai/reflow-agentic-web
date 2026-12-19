# Machine-Checkable Hackathon Goals — Reflow (`docs/GOALS.md`)

Write verifiable end states backed by an executable command, committed artifact, or host-verified browser screenshot — never vague process prompts. Log `/usage` (5h and weekly %) in `docs/AGENT-LOG.md` at every checkpoint (`CP0`–`CP4`).

## Checkpoint Schedule (3–5 Day Sprint; Event Deadline: 2027-01-11 16:00 UTC)
- **CP0 (Day 1 AM — 2026-12-19):** 4-stage research funnel (5 scouts + 2 blind crowd sims + contrarian pass) + real `seed/demo-data.json` + conflict table & contracts locked in `docs/SPEC.md`
- **CP1 (Day 1 PM / Day 2 AM — 2026-12-19–20):** Walking skeleton + deterministic engines + 3 live Cloudflare Pages origins (`reflow-host`, `reflow-ergonomics`, `reflow-lexicon`) + live MiniMax/Gemini ping + remote push & green CI (`verify.yml`), tagged `rc-1`
- **CP2 (Day 3 Mid-Sprint — 2026-12-21):** Parallel 3-worker polish + live Federal Register & Wiktionary cross-origin integration + `design-specialist` Pass 2 redline + independent `judge-auditor` review + `/usage` check + scope trim, tagged `rc-2`
- **CP3 (Day 4 Freeze — 2026-12-22):** `freeze` tag + fresh-clone dry run (`bash scripts/quickstart.sh` in `/tmp/fresh-check`) + `docs/DEMO-SCRIPT.md` + Take-1 backup video
- **CP4 (Day 5 Submit — 2026-12-23, well ahead of 2027-01-11 14:00 UTC target):** Final `judge-auditor` pass + deck PDF (`<= 5 MB`) + `cleanup-for-submit.sh --apply` + `VERIFY_SUBMIT=1 bash scripts/verify.sh` pass + Devpost submit

## Tier 1 — Code, Compliance & Evidence-Integrity Gate (0 Tokens)
- [ ] `bash scripts/verify.sh` exits `0` (zero secrets, zero placeholders, intact `docs/HANDOFF.md` sections, clean typecheck & build).
- [ ] `bash scripts/test-gate.sh` exits `0` after any harness/pattern update (including `otk_v1_` in `scripts/secret-patterns.txt`).
- [ ] By **CP1**: Remote branch pushed and `.github/workflows/verify.yml` passes green.
- [ ] By **CP3**: Fresh-clone dry run executes `bash scripts/quickstart.sh` verbatim in `/tmp/fresh-check` with exit `0`.
- [ ] **Evidence-Integrity:** Every metric in `README.md` or slides is backed by `docs/metrics.json` and `node scripts/app/bench-metrics.mjs --check`; any pre-recorded fallback is visibly labeled `"Recorded Run"`.
- [ ] At **CP4**: `VERIFY_SUBMIT=1 bash scripts/verify.sh` exits `0` (zero `[bracket]` tokens, images present, `## Verified Metrics` artifacts committed, `.env.example` parity checked, Apache-2.0 `LICENSE` present).

## Tier 2 — Contract, Provider Ping, Security & Backend Gate (Worker 1)
- [ ] By **CP1**: Live provider pings succeed for MiniMax (`MiniMax-M2.5`) and Gemini (`gemini-2.5-flash`) through `/api/byok/[[path]]` passthrough proxy (and invalid key returns HTTP `401`), plus live Federal Register & Wiktionary CORS checks pass.
- [ ] Core pipeline satisfies `docs/SPEC.md` §3 timeout & cost contract (`<10s` interactive HTTP with `<300ms` quiet inline status, `$5.00` spend cap).
- [ ] Missing external API key triggers deterministic seeded fallback without crashing (`fallbackUsed: true`, labeled `"Recorded Run"`).
- [ ] Security invariants verified by `npm run test:smoke`: SHA-256 Verbatim Text Lock rejects tampered legal text (`rescind` -> `expand`), fail-closed `#284` consent maps non-allow inputs to `"decline"`, `sly_data` biometric egress is `0 bytes`, and `#252` peer timeout trips cleanly at `<=10s`.
- [ ] Offline smoke tests (`npm run test:smoke`) pass with `0` failures in-process with no running server or live keys.

## Tier 3 — Deliverable, Conformance & Demo Gate (Workers 2 & 3)
- [ ] By **CP1**: All 3 hosted Cloudflare Pages HTTPS+CORS origins (`reflow-host`, `reflow-ergonomics`, `reflow-lexicon`) return HTTP `200` with `Access-Control-Allow-Origin: *` on `agent-manifest.json`, `links.json`, and `*.network.json`.
- [ ] Official `conformance/check_site.mjs` passes Stage 1 (`S1–S2`, `M1–M5`, `L1`, `N1–N12`, `F1`, `P1–P6`) across all 3 origins using explicit `data-agent-check` marks.
- [ ] Desktop (`1440x900`) and mobile (`390x844`) views render above the fold in `<3s` with `0` horizontal overflow, `0` console errors, and `0` failed `4xx/5xx` requests.
- [ ] Opening `/` reaches a live Original/Adapted Split Curtain + Comfort Dial + Reading Strain proof in `<60s` with `<300ms` quiet inline feedback and plain-language labels (zero CS jargon outside `"Technical proof"`).
- [ ] 3 host-verified screenshots copied into `docs/assets/01-hero.png`, `02-workflow.png`, `03-result.png`.

## Bounded `/goal` Recipes
- **Antigravity (`/goal`)**: Use for multi-step build + verification slices on Gemini Ultra 5x (`bash scripts/verify.sh` + `npm run test:smoke` + conformance QA).
- **Claude Code (`/goal` — use sparingly on Claude Pro; never `/loop`)**:
  ```text
  /goal VERIFY_FAST=1 bash scripts/verify.sh and npm run test:smoke both exit 0 with 0 failures.
  ```
