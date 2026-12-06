import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { verifyToken } from '../../apps/demo-shop/shared/src/tokens';
import { customerToken } from '../../apps/demo-shop/tutorials/migrate-first-scenario/start/test/integration/support/tokens';
import { tokenFor } from '../../apps/demo-shop/tutorials/start-from-scratch/start/semantics/tokens';
import { defaultBaseUrl } from '../../packages/cucumber/src/authoring/templates/templates';
import { appManifest, appOf, sharedModulesImportedBy, storefrontPageForReaders, withLibraryVersion } from './tutorial-files';

const ORDERS_SOURCES = path.resolve(import.meta.dirname, '../../apps/demo-shop/orders/src');
const BENCH = path.resolve(import.meta.dirname, '../../apps/demo-shop');

const portOf = (address: string): string => new URL(address).port;

describe('the repositories of the tutorials', () => {
  it('gives the front tutorial a shop page of its own, without what only the bench needs', () => {
    const page = storefrontPageForReaders(fs.readFileSync(path.join(BENCH, 'storefront/vanilla/index.html'), 'utf8'));

    expect(page).toContain('<title>Storefront</title>');
    expect(page).toContain('<link rel="stylesheet" href="/assets/remote-theme.css" />');
    expect(page).not.toMatch(/demo-shop|028|otherHost/);
  });

  it('ships every module of shared/src the orders service imports, and only those', () => {
    const sources = fs.readdirSync(ORDERS_SOURCES).map((file) => fs.readFileSync(path.join(ORDERS_SOURCES, file), 'utf8'));

    expect(sharedModulesImportedBy(sources)).toEqual(['broker.ts', 'database-engine.ts', 'json-http-server.ts', 'required-env.ts', 'tokens.ts']);
  });

  it('builds the service image from its runtime dependencies alone', () => {
    const manifest = appManifest({ dependencies: { mysql2: '^3' }, devDependencies: { '@cucumber/cucumber': '11.3.0' } });

    expect(manifest).toEqual({ name: 'orders', private: true, type: 'module', dependencies: { mysql2: '^3' } });
  });

  it('pins the library packages of a solution to the exported version, leaving the other ranges alone', () => {
    const manifest = withLibraryVersion(
      { devDependencies: { '@semantic-cucumber/cucumber': '*', '@semantic-cucumber/system': 'file:../system.tgz', tsx: '^4' } },
      '0.1.0-alpha.1',
    );

    expect(manifest.devDependencies).toEqual({ '@semantic-cucumber/cucumber': '0.1.0-alpha.1', '@semantic-cucumber/system': '0.1.0-alpha.1', tsx: '^4' });
  });

  it.each([
    ['the new project', tokenFor],
    ['the existing suite', customerToken],
  ])("signs, in %s, a customer's token the shop accepts", (_project, sign) => {
    expect(verifyToken(sign('alice@shop.test'), 'demo-shop-secret')).toEqual({ kind: 'customer', sub: 'alice@shop.test' });
  });

  it.each([
    ['start-from-scratch', 'orders'],
    ['migrate-first-scenario', 'orders'],
    ['test-a-front', 'storefront'],
  ] as const)('ships to the tutorial %s the application it tests, %s', (tutorial, app) => {
    expect(appOf(tutorial)).toBe(app);
  });

  // The reader answers init's question about the address with Enter: the shop must answer where init proposes.
  it.each(['start', 'solution'])("serves, on the %s of the front tutorial, the storefront at the port init proposes for a front", (branch) => {
    const manifest = JSON.parse(fs.readFileSync(path.join(BENCH, `tutorials/test-a-front/${branch}/package.json`), 'utf8')) as { scripts: { start: string } };

    expect(manifest.scripts.start).toBe(`vite app/vanilla --port ${portOf(defaultBaseUrl('front'))}`);
  });

  it("reaches the storefront, in the front tutorial's solution, at the address init writes", () => {
    const init = fs.readFileSync(path.join(BENCH, 'get-started-front/test/integration/semantics/init.ts'), 'utf8');

    expect(init).toContain(`front({ baseUrl: process.env['APP_BASE_URL'] ?? '${defaultBaseUrl('front')}'`);
  });
});
