import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const packages = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const LIBRARY_PACKAGES = ['system', 'cucumber', 'playwright', 'replay', 'otel'];

function declarationsOf(name: string): string[] {
  const dist = path.join(packages, name, 'dist');
  if (!fs.existsSync(dist)) throw new Error(`${name}/dist absent: build the package before this test.`);
  return fs
    .readdirSync(dist, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.d\.c?ts$/.test(file))
    .map((file) => path.join(name, 'dist', file));
}

// A TypeScript project on the node10 resolution ignores `exports`: a published declaration importing the internal
// entry leaves its types unresolved there, silently `any`, or an error without skipLibCheck.
describe('the internal entry of system, seen from the published declarations', () => {
  it('is imported by none of them', () => {
    const importing = LIBRARY_PACKAGES.flatMap(declarationsOf).filter((file) =>
      fs.readFileSync(path.join(packages, file), 'utf8').includes('@semantic-cucumber/system/internal'),
    );

    expect(importing).toEqual([]);
  });
});
