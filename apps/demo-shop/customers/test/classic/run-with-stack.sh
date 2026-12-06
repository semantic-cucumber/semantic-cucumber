#!/usr/bin/env bash
# Starts the stack customers needs (mysql + kafka), plays the classic suite against it, and tears the stack down.
set -euo pipefail
cd "$(dirname "$0")/../.."

export COMPOSE_PROFILES=mysql,kafka
unset SHOP_DATABASE_URL SHOP_BROKER_URL

compose() { docker compose -f ../docker-compose.yml "$@"; }
trap 'compose down --volumes' EXIT
compose up -d --build --wait customers
NODE_OPTIONS="--import tsx" npx cucumber-js --config test/classic/cucumber.mjs --exit
