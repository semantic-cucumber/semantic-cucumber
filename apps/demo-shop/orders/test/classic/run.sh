#!/usr/bin/env bash
# Starts the orders stack (mysql + kafka), runs the suite against it, and always tears it down.
# Run from the workspace root.
set -euo pipefail

cd "$(dirname "$0")/../../.."

export COMPOSE_PROFILES=mysql,kafka
unset SHOP_DATABASE_URL SHOP_BROKER_URL

compose() {
  docker compose -f docker-compose.yml "$@"
}

trap 'compose down --volumes --remove-orphans >/dev/null 2>&1 || true' EXIT

compose up -d --build --wait orders
NODE_OPTIONS="--import tsx" npx cucumber-js --config orders/test/classic/cucumber.json "$@"
