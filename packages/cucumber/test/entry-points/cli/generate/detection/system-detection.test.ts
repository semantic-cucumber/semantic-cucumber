import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { installedDrivers, proposeSystems, secondProofs, storeShownBy, suggestedInfra } from '../../../../../src/entry-points/cli/generate/detection/system-detection';

interface FakePackage {
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly devDependencies?: Readonly<Record<string, string>>;
  readonly optionalDependencies?: Readonly<Record<string, string>>;
}

const projects: string[] = [];

function project(manifest: FakePackage & { name?: string }, installed: Readonly<Record<string, FakePackage>> = {}, files: Readonly<Record<string, string>> = {}): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'system-detection-'));
  projects.push(root);
  const write = (relative: string, content: string) => {
    fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
    fs.writeFileSync(path.join(root, relative), content);
  };
  write('package.json', JSON.stringify({ name: 'shop', ...manifest }));
  for (const [name, pkg] of Object.entries(installed)) write(`node_modules/${name}/package.json`, JSON.stringify({ name, ...pkg }));
  for (const [relative, content] of Object.entries(files)) write(relative, content);
  return root;
}

afterEach(() => {
  for (const root of projects.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('the drivers installed in a project', () => {
  it('finds a driver the project depends on, directly', () => {
    const root = project({ dependencies: { mysql2: '^3.0.0' } }, { mysql2: {} });

    expect(installedDrivers(root)).toEqual([{ family: 'mysql', driver: 'mysql2', through: [] }]);
  });

  it('finds a driver a dependency brings, and the packages it comes through', () => {
    const root = project(
      { dependencies: { '@acme/kit': '1.0.0' } },
      { '@acme/kit': { dependencies: { '@acme/bus': '1.0.0' } }, '@acme/bus': { dependencies: { kafkajs: '^2.0.0' } }, kafkajs: {} },
    );

    expect(installedDrivers(root)).toEqual([{ family: 'kafka', driver: 'kafkajs', through: ['@acme/kit', '@acme/bus'] }]);
  });

  it('keeps the shortest way to a driver reached twice', () => {
    const root = project(
      { dependencies: { '@acme/kit': '1.0.0', ioredis: '^5.0.0' } },
      { '@acme/kit': { dependencies: { ioredis: '^5.0.0' } }, ioredis: {} },
    );

    expect(installedDrivers(root)).toEqual([{ family: 'redis', driver: 'ioredis', through: [] }]);
  });

  it('reads development dependencies of the project, which its tests use', () => {
    const root = project({ devDependencies: { pg: '^8.0.0' } }, { pg: {} });

    expect(installedDrivers(root).map((found) => found.driver)).toEqual(['pg']);
  });

  it('ignores the development dependencies of an installed package, which are not installed with it', () => {
    const root = project({ dependencies: { '@acme/kit': '1.0.0' } }, { '@acme/kit': { devDependencies: { mongodb: '^6.0.0' } }, mongodb: {} });

    expect(installedDrivers(root)).toEqual([]);
  });

  it('ignores a driver declared but not installed', () => {
    const root = project({ dependencies: { amqplib: '^0.10.0' } });

    expect(installedDrivers(root)).toEqual([]);
  });

  it('follows the optional dependencies an installed package brings', () => {
    const root = project({ dependencies: { '@acme/kit': '1.0.0' } }, { '@acme/kit': { optionalDependencies: { amqplib: '^0.10.0' } }, amqplib: {} });

    expect(installedDrivers(root)).toEqual([{ family: 'rabbitmq', driver: 'amqplib', through: ['@acme/kit'] }]);
  });

  it('ends on packages that depend on each other', () => {
    const root = project(
      { dependencies: { a: '1.0.0' } },
      { a: { dependencies: { b: '1.0.0' } }, b: { dependencies: { a: '1.0.0', mongoose: '^8.0.0' } }, mongoose: {} },
    );

    expect(installedDrivers(root)).toEqual([{ family: 'mongo', driver: 'mongoose', through: ['a', 'b'] }]);
  });

  it('finds a package installed in a parent folder, as Node resolves it in a monorepo', () => {
    const workspace = project({ name: 'workspace' }, { redis: {} });
    const service = path.join(workspace, 'services', 'orders');
    fs.mkdirSync(service, { recursive: true });
    fs.writeFileSync(path.join(service, 'package.json'), JSON.stringify({ name: 'orders', dependencies: { redis: '^4.0.0' } }));

    expect(installedDrivers(service)).toEqual([{ family: 'redis', driver: 'redis', through: [] }]);
  });
});

describe('the proofs, beside the dependencies, that a project uses a family', () => {
  it('reads the environment variables the code reads, named after a family', () => {
    const root = project({}, {}, { 'src/config.ts': "export const brokers = process.env.KAFKA_BROKERS ?? '';\nexport const cache = process.env['REDIS_URL'];\n" });

    const proofs = secondProofs(root);

    expect(proofs.kafka).toContain('KAFKA_BROKERS');
    expect(proofs.redis).toContain('REDIS_URL');
  });

  it('counts a generic database variable for both SQL engines, since it does not say which', () => {
    const root = project({}, {}, { 'src/db.ts': 'export const host = process.env.DB_HOST;\n' });

    const proofs = secondProofs(root);

    expect(proofs.mysql).toContain('DB_HOST');
    expect(proofs.postgres).toContain('DB_HOST');
    expect(proofs.mongo ?? []).toEqual([]);
  });

  it('reads the images a docker-compose file starts', () => {
    const root = project({}, {}, { 'docker-compose.yml': 'services:\n  cache:\n    image: redis:7-alpine\n  queue:\n    image: rabbitmq:3-management\n' });

    const proofs = secondProofs(root);

    expect(proofs.redis?.some((proof) => proof.includes('docker-compose.yml'))).toBe(true);
    expect(proofs.rabbitmq?.some((proof) => proof.includes('docker-compose.yml'))).toBe(true);
    expect(proofs.kafka ?? []).toEqual([]);
  });

  it('reads a docker-compose file of a parent folder, where a monorepo keeps it', () => {
    const workspace = project({ name: 'workspace' }, {}, { 'docker-compose.yml': 'services:\n  db:\n    image: postgres:16\n' });
    const service = path.join(workspace, 'services', 'orders');
    fs.mkdirSync(service, { recursive: true });
    fs.writeFileSync(path.join(service, 'package.json'), JSON.stringify({ name: 'orders' }));

    expect(secondProofs(service).postgres?.length).toBeGreaterThan(0);
  });

  it('reads the address of a family in the configuration', () => {
    const root = project({}, {}, { 'config/default.json': '{ "mongo": { "url": "mongodb://localhost:27017/shop" } }' });

    expect(secondProofs(root).mongo?.some((proof) => proof.includes('config/default.json'))).toBe(true);
  });

  it('reads nothing in node_modules, nor in a semantics folder the library wrote', () => {
    const root = project({}, {}, {
      'node_modules/lib/index.js': 'process.env.KAFKA_BROKERS;',
      'test/integration/semantics/init.ts': "const url = process.env['REDIS_URL'] ?? 'redis://localhost:6379';",
    });

    expect(secondProofs(root)).toEqual({});
  });
});

describe('the systems proposed, on two proofs', () => {
  it('ticks a driver the project depends on, with no other proof', () => {
    const [proposal] = proposeSystems([{ family: 'mysql', driver: 'mysql2', through: [] }], {});

    expect(proposal).toEqual({ family: 'mysql', driver: 'mysql2', through: [], proofs: [], ticked: true });
  });

  it('ticks a driver a dependency brings when a second proof confirms its family', () => {
    const [proposal] = proposeSystems([{ family: 'kafka', driver: 'kafkajs', through: ['@acme/kit'] }], { kafka: ['KAFKA_BROKERS'] });

    expect(proposal).toEqual({ family: 'kafka', driver: 'kafkajs', through: ['@acme/kit'], proofs: ['KAFKA_BROKERS'], ticked: true });
  });

  it('shows unticked a driver a dependency brings that nothing else confirms', () => {
    const [proposal] = proposeSystems([{ family: 'redis', driver: 'ioredis', through: ['@acme/kit'] }], { kafka: ['KAFKA_BROKERS'] });

    expect(proposal?.ticked).toBe(false);
  });

  it('proposes nothing for a family whose driver is not installed, whatever else says it', () => {
    expect(proposeSystems([], { redis: ['docker-compose.yml: redis'] })).toEqual([]);
  });
});

describe('what the suite tests, proposed from the dependencies', () => {
  it('proposes a front-end suite when the project installs Playwright', () => {
    expect(suggestedInfra(project({ devDependencies: { '@playwright/test': '^1.48.0' } }))).toBe('front');
    expect(suggestedInfra(project({ devDependencies: { playwright: '^1.48.0' } }))).toBe('front');
  });

  it('proposes a back-end suite otherwise', () => {
    expect(suggestedInfra(project({ dependencies: { express: '^4.0.0' } }))).toBe('back');
  });
});

describe('the store a new database view takes, from the drivers installed', () => {
  it('is a document one when MongoDB is the only database driver', () => {
    expect(storeShownBy([{ family: 'mongo', driver: 'mongodb', through: [] }, { family: 'kafka', driver: 'kafkajs', through: [] }])).toBe('mongo');
  });

  it('is left to the default when an SQL driver is there too, or no database driver at all', () => {
    expect(storeShownBy([{ family: 'mongo', driver: 'mongodb', through: [] }, { family: 'postgres', driver: 'pg', through: [] }])).toBeUndefined();
    expect(storeShownBy([{ family: 'redis', driver: 'redis', through: [] }])).toBeUndefined();
  });
});
