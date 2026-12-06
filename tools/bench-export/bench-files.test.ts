import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { githubWorkflow, isLeftBehind, NPMRC, PUBLISHED_PORTS, pipeline, rootManifest } from './bench-files';

const tooling = { lib: '0.1.0-alpha.1', cucumber: '11.3.0', tsx: '^4', typescript: '5.5.4', vitest: '^2', nodeTypes: '^22' };

describe('demo-shop as a repository of its own', () => {
  it("leaves behind the mutation tests of the report, which reach into the monorepo's sources", () => {
    expect(isLeftBehind('orders/test/report')).toBe(true);
    expect(isLeftBehind('storefront/test/report')).toBe(true);
    expect(isLeftBehind('orders/test/integration')).toBe(false);
    expect(isLeftBehind('orders/src/report')).toBe(false);
  });

  it('leaves behind installed dependencies, the reports of local runs and the files of the machine', () => {
    expect(isLeftBehind('node_modules')).toBe(true);
    expect(isLeftBehind('orders/reports')).toBe(true);
    expect(isLeftBehind('orders/.DS_Store')).toBe(true);
    expect(isLeftBehind('orders/semantic-cucumber.json')).toBe(false);
  });

  it('takes the lib from the registry at the version given, with what the monorepo lent it', () => {
    const manifest = rootManifest(tooling) as { workspaces: string[]; devDependencies: Record<string, string> };

    expect(manifest.workspaces).toEqual(['orders', 'inventory', 'notifications', 'get-started']);
    expect(manifest.devDependencies['@semantic-cucumber/cucumber']).toBe('0.1.0-alpha.1');
    expect(manifest.devDependencies['@semantic-cucumber/system']).toBe('0.1.0-alpha.1');
    expect(manifest.devDependencies.tsx).toBe('^4');
  });

  it('reads the registry token from the environment, never writing it', () => {
    expect(NPMRC).toContain('@semantic-cucumber:registry=https://npm.pkg.github.com');
    expect(NPMRC).toContain('_authToken=${GITHUB_PACKAGES_TOKEN}');
  });

  it("matches the steps through each service's own dry-run script, which loads tsx into Node rather than into Cucumber", () => {
    expect(pipeline()).toContain('(cd $service && npm run ti:dry)');
    for (const service of ['orders', 'inventory', 'notifications']) {
      const manifest = JSON.parse(fs.readFileSync(`apps/demo-shop/${service}/package.json`, 'utf8')) as { scripts: Record<string, string> };
      expect(manifest.scripts['ti:dry']).toContain('NODE_OPTIONS="--import tsx"');
    }
  });

  it("runs each service's suite in a job of its own, the ports it reaches on localhost forwarded to Docker", () => {
    const yaml = pipeline();

    for (const service of ['orders', 'inventory', 'notifications']) expect(yaml).toContain(`ti:${service}:`);
    for (const port of PUBLISHED_PORTS) expect(yaml).toContain(`,fork,reuseaddr TCP:docker:${port}`);
    expect(yaml).toContain('npx semantic-cucumber run --no-serve');
  });

  // The job resolves localhost to ::1 first: a relay on IPv4 alone refuses it, and Kafka's client then waits past a step's timeout.
  it('forwards each port on IPv6 as on IPv4, localhost being ::1 first in the job', () => {
    const yaml = pipeline();

    for (const port of PUBLISHED_PORTS) expect(yaml).toContain(`socat TCP6-LISTEN:${port},ipv6only=0,fork,reuseaddr TCP:docker:${port} &`);
  });

  it("runs each service's suite in a GitHub job of its own, its reports uploaded even when it fails", () => {
    const yaml = githubWorkflow();

    expect(yaml).toContain('GITHUB_PACKAGES_TOKEN: ${{ secrets.SEMANTIC_CUCUMBER_PACKAGES_TOKEN }}');
    for (const service of ['orders', 'inventory', 'notifications']) {
      expect(yaml).toContain(`  ti-${service}:\n    needs: steps-matched`);
      expect(yaml).toContain(`cd ${service} && npx semantic-cucumber run --no-serve`);
      expect(yaml).toContain(`        if: always()\n        with:\n          name: semantic-cucumber-${service}-reports\n          path: ${service}/reports/`);
    }
  });
});
