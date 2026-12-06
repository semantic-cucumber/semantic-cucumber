import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { check } from '../../../src/model/check';

let root: string;

const FEATURE = 'Feature: Order\n\n  Scenario: Pay\n    Given an order exists\n';
const STEPS = "import { Given } from '@cucumber/cucumber';\n\nGiven('an order exists', () => {});\n";

const system = (backend: string, name: string, match: string) => `import { Operation, Systems } from '@semantic-cucumber/system';

const getToken = Operation.query({ description: 'Get a token', match: ${match} });

export const ${backend} = Systems.ExternalAPI.create({ backend: '${backend}', name: '${name}', operations: { getToken } });
`;

function project(systems: Record<string, string>): void {
  const files = { 'features/order.feature': FEATURE, 'steps/order.steps.ts': STEPS, ...systems };
  for (const [relative, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
    fs.writeFileSync(path.join(root, relative), content);
  }
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-overlaps-'));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('the routes check reads two external APIs share', () => {
  it('finds the token route a catalog and a payment provider both declare', () => {
    project({
      'semantics/systems/catalog.ts': system('catalog', 'products', "{ method: 'POST', path: '/oauth/token' }"),
      'semantics/systems/payments.ts': system('payments', 'refunds', "{ method: 'POST', path: '/oauth/token' }"),
    });

    expect(check({ root }).routeOverlaps.map(({ method, path: route, routes }) => [method, route, routes.map(({ system: key }) => key)])).toEqual([
      ['POST', '/oauth/token', ['catalog:products', 'payments:refunds']],
    ]);
  });

  it('finds nothing when each operation names the body that tells it apart', () => {
    project({
      'semantics/systems/catalog.ts': system('catalog', 'products', "{ method: 'POST', path: '/graphql', body: { contains: [{ operationName: 'Products' }] } }"),
      'semantics/systems/payments.ts': system('payments', 'refunds', "{ method: 'POST', path: '/graphql', body: { contains: [{ operationName: 'Refund' }] } }"),
    });

    expect(check({ root }).routeOverlaps).toEqual([]);
  });

  it('reads a mount point it cannot use as a problem of its own, instead of crashing on it', () => {
    project({
      'semantics/systems/catalog.ts': system('catalog', 'products', "{ method: 'POST', path: '/oauth/token' }"),
      'semantics/systems/payments.ts': system('payments', 'refunds', "{ method: 'POST', path: '/oauth/token' }"),
    });

    const result = check({ root, mountPoints: { catalog: 'http://' } });

    expect(result.mountPointProblems).toEqual([{ kind: 'neitherPathNorUrl', backend: 'catalog', at: 'http://' }]);
  });

  it('finds the mount point that names no backend an external API declares, with the backends there are', () => {
    project({ 'semantics/systems/catalog.ts': system('catalog', 'products', "{ method: 'POST', path: '/oauth/token' }") });

    expect(check({ root, mountPoints: { catlog: '/catalog' } }).unknownMountBackends).toEqual({ unknown: ['catlog'], declared: ['catalog'] });
  });

  it('accepts the prefix of an external API declared with no operation yet', () => {
    project({
      'semantics/systems/catalog.ts': "import { Systems } from '@semantic-cucumber/system';\n\nexport const catalog = Systems.ExternalAPI.create({\n  name: 'catalog',\n  operations: {},\n});\n",
    });

    expect(check({ root, mountPoints: { catalog: '/api/catalog' } }).unknownMountBackends).toEqual({ unknown: [], declared: ['catalog'] });
  });

  it('finds nothing to say of mount points that each name a declared backend at an address of its own', () => {
    project({
      'semantics/systems/catalog.ts': system('catalog', 'products', "{ method: 'POST', path: '/oauth/token' }"),
      'semantics/systems/payments.ts': system('payments', 'refunds', "{ method: 'POST', path: '/oauth/token' }"),
    });

    const result = check({ root, mountPoints: { catalog: '/catalog' } });

    expect([result.mountPointProblems, result.unknownMountBackends.unknown, result.routeOverlaps]).toEqual([[], [], []]);
  });
});
