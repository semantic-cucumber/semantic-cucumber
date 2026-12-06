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
    const driver = { stub: async () => {}, everything: async () => [] };
    publicEntry.useDrivers({ http: driver });
    process.stdout.write(String(internalEntry.optionalHttpDriver() === driver));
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
});
