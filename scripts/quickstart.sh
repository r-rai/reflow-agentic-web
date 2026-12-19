#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

echo "==> Reflow quickstart: install -> typecheck -> build -> smoke -> metrics check"
if [ -f package-lock.json ]; then
  npm ci --no-audit --no-fund
else
  npm install --no-audit --no-fund
fi
npm run typecheck
npm run build
npm run test:smoke
node scripts/app/bench-metrics.mjs --check
echo "==> Quickstart PASSED"
