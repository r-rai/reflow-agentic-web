# AGENTS.md

Shared local verification, lint, and formatting commands for coding agents and contributors working in `reflow-agentic-web` (Reflow). See `CLAUDE.md` and `GEMINI.md` for full dual-agent workflow and swarm lock rules.

## Local Lint & Format Commands (Biome)
- Lint check: `npm run lint`
- Format check: `npm run format:check`
- Auto-format: `npm run format`

## Verification Gate & Tests
- Fast gate (pre-commit / Stop hooks — runs secrets, placeholders, Biome lint & format, typecheck, smoke tests): `VERIFY_FAST=1 bash scripts/verify.sh`
- Full gate (CI parity — adds production builds): `bash scripts/verify.sh`
- Harness self-test (required after editing `scripts/` or `.github/workflows/verify.yml`): `bash scripts/test-gate.sh`
- Typecheck, build & smoke tests: `npm run typecheck` · `npm run build` · `npm run test:smoke`
- Conformance & metrics: `node scripts/app/bench-metrics.mjs --check` · `node scripts/app/verify-conformance.mjs`
