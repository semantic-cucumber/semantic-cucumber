import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const manifest = JSON.parse(readFileSync(join(__dirname, '../package.json'), 'utf8')) as {
  peerDependencies?: Record<string, string>;
  peerDependenciesMeta?: Record<string, { optional?: boolean }>;
};

describe('what the package asks of the project installing it', () => {
  // The package imports values from system at run time: an optional peer would load, then fail on the first import.
  it('requires the system package, whose values it imports at run time', () => {
    expect(manifest.peerDependencies).toHaveProperty(['@semantic-cucumber/system']);
    expect(manifest.peerDependenciesMeta?.['@semantic-cucumber/system']?.optional).not.toBe(true);
  });
});
