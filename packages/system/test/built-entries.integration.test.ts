import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');

function sharesTheRegistry(publicEntry: string, internalEntry: string, format: 'esm' | 'cjs'): string {
  const load = (file: string): string =>
    format === 'esm' ? `await import(${JSON.stringify(pathToFileURL(path.join(dist, file)).href)})` : `require(${JSON.stringify(path.join(dist, file))})`;
  const script = `
    const publicEntry = ${load(publicEntry)};
    const internalEntry = ${load(internalEntry)};
    publicEntry.back().withExternalApis({ mockUrl: 'http://localhost:1' }).activate();
    const driver = internalEntry.optionalHttpDriver();
    process.stdout.write(String(driver !== undefined));
  `;
  const run = spawnSync(process.execPath, [...(format === 'esm' ? ['--input-type=module'] : []), '-e', script], { encoding: 'utf8' });
  return run.stdout + run.stderr;
}

function readsAcrossFormats(): string {
  const script = `
    const esm = await import(${JSON.stringify(pathToFileURL(path.join(dist, 'internal.js')).href)});
    const { createRequire } = await import('node:module');
    const cjs = createRequire(${JSON.stringify(pathToFileURL(path.join(dist, 'internal.js')).href)})(${JSON.stringify(path.join(dist, 'internal.cjs'))});
    esm.useMountPoints({ payments: 'http://localhost:9999' });
    process.stdout.write(cjs.declaredMountPoints().payments ?? 'unseen');
  `;
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' });
  return run.stdout + run.stderr;
}

function buildsAnEngine(format: 'esm' | 'cjs'): string {
  const load = (file: string): string =>
    format === 'esm' ? `await import(${JSON.stringify(pathToFileURL(path.join(dist, file)).href)})` : `require(${JSON.stringify(path.join(dist, file))})`;
  const script = `
    const { Adapters } = ${load(format === 'esm' ? 'adapters.js' : 'adapters.cjs')};
    process.stdout.write(typeof Adapters.sqlEngine + ' ' + typeof Adapters.contracts.sql);
  `;
  const run = spawnSync(process.execPath, [...(format === 'esm' ? ['--input-type=module'] : []), '-e', script], { encoding: 'utf8' });
  return run.stdout + run.stderr;
}

function buildsTheDefaultClient(format: 'esm' | 'cjs'): string {
  const load =
    format === 'esm' ? `await import(${JSON.stringify(pathToFileURL(path.join(dist, 'index.js')).href)})` : `require(${JSON.stringify(path.join(dist, 'index.cjs'))})`;
  const script = `
    const { front } = ${load};
    process.stdout.write(front({ baseUrl: 'http://localhost:1' }).client.constructor.name);
  `;
  const run = spawnSync(process.execPath, [...(format === 'esm' ? ['--input-type=module'] : []), '-e', script], { encoding: 'utf8' });
  return run.stdout + run.stderr;
}

// The project sets the run's drivers through the public entry, the library reads them through `internal`: two copies
// of a module would be two registries blind to each other, a driver set by one never seen by the other.
describe('the public and internal entries, as built', () => {
  beforeAll(() => {
    if (!fs.existsSync(path.join(dist, 'internal.cjs'))) throw new Error('dist/ absent: build the package before this test.');
  });

  it('share one registry in ESM', () => {
    expect(sharesTheRegistry('index.js', 'internal.js', 'esm')).toBe('true');
  });

  it('share one registry in CommonJS', () => {
    expect(sharesTheRegistry('index.cjs', 'internal.cjs', 'cjs')).toBe('true');
  });

  it.each(['esm', 'cjs'] as const)('give what builds an engine from the adapters entry, in %s', (format) => {
    expect(buildsAnEngine(format)).toBe('function function');
  });

  // front() loads the Playwright package in CommonJS, which reads this package in that format, whatever the project's.
  it('read the mount points declared in one format from the other', () => {
    expect(readsAcrossFormats()).toBe('http://localhost:9999');
  });

  it.each(['esm', 'cjs'] as const)('load the Playwright client front() builds, in %s', (format) => {
    expect(buildsTheDefaultClient(format)).toBe('PlaywrightBrowserClient');
  });
});
