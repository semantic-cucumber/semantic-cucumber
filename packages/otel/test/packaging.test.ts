import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const manifest = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../package.json'), 'utf8')) as {
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
};

/**
 * The service under test already has its OpenTelemetry API and core. A direct dependency on them
 * makes npm pick, for the whole tree and its single lock, the version this package asks for: the
 * service's production would be upgraded by a test tool installed as a dev dependency.
 */
describe('the otel package', () => {
  it('takes the OpenTelemetry API and core from the service, as peers', () => {
    expect(Object.keys(manifest.peerDependencies ?? {})).toEqual(expect.arrayContaining(['@opentelemetry/api', '@opentelemetry/core']));
    expect(manifest.dependencies?.['@opentelemetry/api']).toBeUndefined();
    expect(manifest.dependencies?.['@opentelemetry/core']).toBeUndefined();
  });

  it('declares every OpenTelemetry package its code imports', () => {
    const sources = fs.readdirSync(path.resolve(__dirname, '../src')).map((file) => fs.readFileSync(path.resolve(__dirname, '../src', file), 'utf8'));
    const imported = new Set(sources.flatMap((source) => [...source.matchAll(/from '(@opentelemetry\/[^']+)'/g)].map((match) => match[1] ?? '')));
    const declared = new Set([...Object.keys(manifest.dependencies ?? {}), ...Object.keys(manifest.peerDependencies ?? {})]);

    expect([...imported].filter((name) => !declared.has(name))).toEqual([]);
  });
});
