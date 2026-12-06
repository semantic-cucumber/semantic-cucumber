#!/usr/bin/env bash
# Runs the orders suite of demo-shop with the service instrumented by @semantic-cucumber/otel, so its report carries
# sequence diagrams. The launcher of the report tests does it for any service of the bench (087 · 3).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"
npx tsx tools/report-mutations/traced-run.ts apps/demo-shop/orders --stack mysql,kafka
