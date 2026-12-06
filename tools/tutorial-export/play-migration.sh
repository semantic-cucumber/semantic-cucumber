#!/usr/bin/env bash
# Plays the tutorial "Migrate my first scenario" on the exported repository's main, as a reader does, and keeps what
# it changed as the solution (125): the solution is what the commands write, not a copy made by hand.
#   tools/tutorial-export/play-migration.sh <exported repository> <folder of the packed @semantic-cucumber packages>
set -euo pipefail

repository=$(cd "$1" && pwd)
packs=$(cd "$2" && pwd)
root=$(cd "$(dirname "$0")/../.." && pwd)
tutorial=$root/apps/demo-shop/tutorials/migrate-first-scenario
get_started=$root/apps/demo-shop/get-started

# The files must not take the language of this machine's settings, nor land in its registry of projects.
export SEMANTIC_CUCUMBER_LOCALE=en SEMANTIC_CUCUMBER_NO_REGISTRY=1

work=$(mktemp -d)
git clone -q --branch main "$repository" "$work/shop"
cd "$work/shop"
trap 'docker compose down --volumes >/dev/null 2>&1 || true' EXIT

docker compose up -d --build --wait
npm install --no-audit --no-fund
npm run test:integration

npm install --save-dev --no-audit --no-fund "$packs"/semantic-cucumber-cucumber-*.tgz "$packs"/semantic-cucumber-system-*.tgz
npx --no-install semantic-cucumber init < /dev/null
npx --no-install semantic-cucumber migrate-expressions --yes
npx --no-install semantic-cucumber generate actor customer --kind Human
npx --no-install semantic-cucumber generate use-case --description "Place an order" --route "POST /orders" --access restricted
npx --no-install semantic-cucumber generate table orders --db shop
npx --no-install semantic-cucumber generate system catalog --family ExternalAPI
npx --no-install semantic-cucumber generate system inventory --family ExternalAPI

# What the tutorial shows from the library's README, which the get started bench follows to the letter: the use case
# generate wrote, completed with what it sends.
cp "$get_started/semantics/use-cases.ts" test/integration/semantics/
cp "$get_started"/semantics/systems/{catalog,inventory,shop.db}.ts test/integration/semantics/systems/
cp "$get_started"/steps/{ordering,reservation}.steps.ts test/integration/steps/
# What the reader writes: the customer's credentials, the scenario rewritten and tagged.
cp -R "$tutorial/written/." .

npx tsc -p tsconfig.json --noEmit
npm run test:integration:semantic
npm run test:integration

rm -rf "$tutorial/solution"
git ls-files --modified --others --exclude-standard | grep -v '^package-lock.json$' | while read -r file; do
  mkdir -p "$tutorial/solution/$(dirname "$file")"
  cp "$file" "$tutorial/solution/$file"
done
# npm wrote the archives' paths, which are this machine's: the export pins the library to its version instead.
node -e '
  const fs = require("node:fs");
  const file = process.argv[1];
  const manifest = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const name of Object.keys(manifest.devDependencies ?? {})) if (name.startsWith("@semantic-cucumber/")) manifest.devDependencies[name] = "*";
  fs.writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
' "$tutorial/solution/package.json"
echo "Solution kept in $tutorial/solution."
