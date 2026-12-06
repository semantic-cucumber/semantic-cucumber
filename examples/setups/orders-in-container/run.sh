#!/usr/bin/env bash
# Packs the library as a user receives it, starts orders and its dependencies, then plays the suite inside the
# `tests` container. The compose is left down whatever the outcome.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../../.." && pwd)"
compose=(docker compose -f "$root/apps/demo-shop/docker-compose.yml" -f "$here/docker-compose.tests.yml")

rm -rf "$here/packs" && mkdir -p "$here/packs"
for package in system cucumber; do
  archive=$(cd "$root/packages/$package" && npm pack --silent --pack-destination "$here/packs")
  mv "$here/packs/$archive" "$here/packs/$package.tgz"
done

# Docker Desktop may not mount a folder under ~/Documents (macOS privacy): the reports are copied out instead.
finish() {
  rm -rf "$here/reports" && docker cp orders-tests:/app/demo-shop/orders/reports "$here/reports" || true
  docker rm -f orders-tests > /dev/null 2>&1 || true
  "${compose[@]}" --profile "*" down --volumes
}
trap finish EXIT
"${compose[@]}" up -d --build --wait orders
"${compose[@]}" --profile tests run --build --name orders-tests tests
