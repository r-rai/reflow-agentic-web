# Disclosures — Reflow

## 1. AI-Assisted Development
Reflow was built during the Open Agentic Web Challenge window (December 2026) with AI coding assistance:
- **Google Antigravity (Gemini):** Research scouts, architecture/spec drafting, implementation, browser visual QA, and verification automation.
- **Claude Code:** Repository harness templates, hooks, and review workflows.

All generated code, tests, and documentation were verified against deterministic gates (`tsc --noEmit`, `vite build`, `vitest`, `bench-metrics.mjs --check`, `verify.sh`, and Cognizant's official `conformance/check_site.mjs`).

## 2. Public Real-World Data Sources
Zero synthetic legal or technical documents were fabricated. All sample documents and glosses in `seed/demo-data.json` were fetched verbatim on `2026-12-19` from public, third-party APIs:
- **U.S. Federal Register API (`v1`):** SEC Proposed Rule `2026-25756` (*Short Position and Short Activity Reporting*) and FAA Proposed Rule `2026-25836` (*Amendment of Class D and E Airspace Over Wrightstown, NJ*).
- **Wikipedia & Wiktionary REST APIs:** *Pharmacokinetics* article excerpt and term definitions (`rescind`, `short selling`, `equity security`, `plenary`, `Class D airspace`, `rulemaking`, `docket`, `bioavailability`, `half-life`, `first-pass metabolism`, `clearance`).

The `tamperTestCase` in `seed/demo-data.json` intentionally replaces one legal verb (`rescind` → `expand`) inside a copy of SEC `2026-25756` purely to demonstrate the deterministic SHA-256 Verbatim Text Lock rejecting unauthorized edits; the displayed document is never altered.

## 3. Fallback Labeling (`Saved snapshot`)
When no BYOK API key is provided or a live external fetch is unavailable, Reflow loads the pre-fetched verbatim snapshots from `seed/demo-data.json` and runs all layout, contrast, clause-splitting, and SHA-256 checks deterministically in the browser. The header badge visibly labels this mode **`Saved snapshot`** and transitions to **`Live`** only after a live cross-origin peer load, Federal Register refresh, or live LLM turn succeeds.

## 4. Open-Source License & Runtime Providers
- Repository code is released under **Apache License 2.0** (`LICENSE`).
- Runtime inference uses **Bring Your Own Key (BYOK)** only. No API keys are committed in this repository or stored on any server; `/api/byok/*` strictly forwards visitor `Authorization` headers to the selected provider and returns HTTP `401` when omitted.
