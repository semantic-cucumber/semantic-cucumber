/** The services of the bench, each a project of the application, each its own job of the pipeline. */
export const SERVICES = ['orders', 'inventory', 'notifications'] as const;

/** The workspaces of the exported repository: the services, and the get started that follows the README. */
const WORKSPACES = [...SERVICES, 'get-started'];

/** What never leaves the monorepo: installed dependencies, the reports of local runs, the machine's files. */
const LEFT_BEHIND_NAMES = new Set(['node_modules', 'reports', '.DS_Store']);

/** The mutation tests of the report import the monorepo's sources: exported, they break the typecheck of the bench. */
const MONOREPO_ONLY = /^[^/]+\/test\/report$/;

/** Whether a path of the bench, relative to it, stays in the monorepo. */
export function isLeftBehind(relativePath: string): boolean {
  return LEFT_BEHIND_NAMES.has(relativePath.split('/').pop() ?? '') || MONOREPO_ONLY.test(relativePath);
}

/** The ports the suites reach on localhost, published by the bench's compose file. */
export const PUBLISHED_PORTS = [3001, 3002, 3003, 3307, 5433, 5673, 6380, 9091, 9095] as const;

/** What the suites took from the monorepo's root: the lib from the registry, Cucumber and the tools that run TypeScript. */
export interface Tooling {
  readonly lib: string;
  readonly cucumber: string;
  readonly tsx: string;
  readonly typescript: string;
  readonly vitest: string;
  readonly nodeTypes: string;
}

/** The root manifest of the bench as a repository of its own: the monorepo's workspaces, its tooling made explicit. */
export function rootManifest(tooling: Tooling): Record<string, unknown> {
  return {
    name: 'demo-shop',
    private: true,
    description: 'The multi-service bench of semantic-cucumber: three services of an order flow and their semantic integration tests.',
    workspaces: WORKSPACES,
    scripts: { typecheck: 'npm run typecheck --workspaces --if-present' },
    devDependencies: {
      '@cucumber/cucumber': tooling.cucumber,
      '@semantic-cucumber/cucumber': tooling.lib,
      '@semantic-cucumber/system': tooling.lib,
      '@types/node': tooling.nodeTypes,
      tsx: tooling.tsx,
      typescript: tooling.typescript,
      vitest: tooling.vitest,
    },
  };
}

/** Where the lib comes from: GitHub's registry, with a token read from the environment, never written down. */
export const NPMRC = `@semantic-cucumber:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=\${GITHUB_PACKAGES_TOKEN}
`;

/** No lock is exported: writing one needs the registry's token; an untracked one would mark every CI run's tree modified. */
export const GITIGNORE = `node_modules/
reports/
package-lock.json
`;

/**
 * The pipeline: the steps matched without engines, then each service's suite against its engines in
 * Docker. Docker runs in a service of its own, so what the suites reach on localhost is forwarded to it.
 */
export function pipeline(): string {
  const forwards = PUBLISHED_PORTS.map((port) => `socat TCP6-LISTEN:${port},ipv6only=0,fork,reuseaddr TCP:docker:${port} &`).join(' ');
  const suite = (service: string): string => `
ti:${service}:
  extends: .suite
  script:
    - cd ${service} && npx semantic-cucumber run --no-serve
  artifacts:
    when: always
    paths: [${service}/reports/]
`;
  return `# Written by tools/bench-export (semantic-cucumber, docs/evolutions/080). The lib comes from GitHub's npm
# registry: set GITHUB_PACKAGES_TOKEN (a GitHub token with read:packages) as a masked variable of the group.
image: node:22-bookworm

stages: [check, test]

default:
  before_script:
    - npm install --no-audit --no-fund

steps-matched:
  stage: check
  script:
    - npm run typecheck
    - for service in ${SERVICES.join(' ')}; do (cd $service && npm run ti:dry) || exit 1; done

.suite:
  stage: test
  services:
    - name: docker:27-dind
      alias: docker
  variables:
    DOCKER_HOST: tcp://docker:2375
    DOCKER_TLS_CERTDIR: ""
    BROWSER: none
  before_script:
    - apt-get update -qq && apt-get install -y -qq socat > /dev/null
    - curl -fsSL https://download.docker.com/linux/static/stable/x86_64/docker-27.5.1.tgz | tar -xz -C /usr/local/bin --strip-components=1 docker/docker
    - mkdir -p /usr/local/lib/docker/cli-plugins && curl -fsSL -o /usr/local/lib/docker/cli-plugins/docker-compose https://github.com/docker/compose/releases/download/v2.32.4/docker-compose-linux-x86_64 && chmod +x /usr/local/lib/docker/cli-plugins/docker-compose
    - ${forwards}
    - npm install --no-audit --no-fund
${SERVICES.map(suite).join('')}`;
}


/** Where the bench's GitHub workflow lives: the tests' own, the guide writes the results workflow beside it. */
export const GITHUB_WORKFLOW_FILE = '.github/workflows/ti.yml';

/**
 * The same pipeline on GitHub Actions: the runners have Docker, so the stacks publish on localhost without the
 * relays GitLab's service container needs. One job per service, each uploading its reports, failed runs too.
 */
export function githubWorkflow(): string {
  const setup = `      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm install --no-audit --no-fund
`;
  const suite = (service: string): string => `
  ti-${service}:
    needs: steps-matched
    runs-on: ubuntu-latest
    steps:
${setup}      - run: cd ${service} && npx semantic-cucumber run --no-serve
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: semantic-cucumber-${service}-reports
          path: ${service}/reports/
`;
  return `# Written by tools/bench-export (semantic-cucumber, docs/evolutions/149). The lib comes from GitHub's npm registry:
# set the SEMANTIC_CUCUMBER_PACKAGES_TOKEN secret (a classic GitHub token with read:packages).
name: Integration tests
on:
  push:
  workflow_dispatch:
env:
  GITHUB_PACKAGES_TOKEN: \${{ secrets.SEMANTIC_CUCUMBER_PACKAGES_TOKEN }}
  BROWSER: none
jobs:
  steps-matched:
    runs-on: ubuntu-latest
    steps:
${setup}      - run: npm run typecheck
      - run: for service in ${SERVICES.join(' ')}; do (cd $service && npm run ti:dry) || exit 1; done
${SERVICES.map(suite).join('')}`;
}
