import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PUBLISHED } from '../release/released-manifest';
import { AXES } from './cells';
import { FRONT_VERSIONS } from './front-project';
import { OTEL_VERSIONS } from './otel-project';
import { CLIENT_VERSIONS } from './project';

const packages = path.resolve(import.meta.dirname, '../../packages');

describe('the Node versions the published packages promise', () => {
  // No more than the matrix plays: a version promised without a cell is a promise nobody kept.
  it('start at the oldest Node the matrix plays, for every published package', () => {
    const oldest = Math.min(...AXES.node);
    const engines = PUBLISHED.map((name) => {
      const manifest = JSON.parse(fs.readFileSync(path.join(packages, name, 'package.json'), 'utf8')) as { engines?: { node?: string } };
      return [name, manifest.engines?.node];
    });

    expect(engines).toEqual(PUBLISHED.map((name) => [name, `>=${oldest}`]));
  });
});

describe('the client versions system promises', () => {
  // The bottom of each range is a version the driver cells install and check: a floor nobody ran is a guess.
  it('start at the versions the lowest driver cells check', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(packages, 'system', 'package.json'), 'utf8')) as { peerDependencies: Record<string, string> };
    const floors = Object.fromEntries(Object.keys(CLIENT_VERSIONS.lowest).map((client) => [client, manifest.peerDependencies[client]]));
    const checked = Object.fromEntries(Object.entries(CLIENT_VERSIONS.lowest).map(([client, version]) => [client, `>=${version}`]));

    expect(floors).toEqual(checked);
  });

  // A client without a ceiling would never be warned of, and one below its floor would warn of every version.
  it('are each tested up to a major at or above their floor', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(packages, 'system', 'package.json'), 'utf8')) as { testedUpTo: Record<string, string> };
    const ceilings = Object.entries(CLIENT_VERSIONS.lowest).map(([client, floor]) => [client, Number(manifest.testedUpTo[client]) >= Number.parseInt(floor, 10)]);

    expect(ceilings).toEqual(Object.keys(CLIENT_VERSIONS.lowest).map((client) => [client, true]));
  });
});

describe('the OpenTelemetry versions otel takes as peers', () => {
  // The otel cells install the floor of each range and the range itself: a peer range they do not play is a guess.
  it('are the ranges the otel cells install, starting at the versions the lowest cells pin', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(packages, 'otel', 'package.json'), 'utf8')) as { peerDependencies: Record<string, string> };
    const peers = ['@opentelemetry/api', '@opentelemetry/core'] as const;

    expect(Object.fromEntries(peers.map((peer) => [peer, manifest.peerDependencies[peer]]))).toEqual({
      '@opentelemetry/api': OTEL_VERSIONS.highest['@opentelemetry/api'],
      '@opentelemetry/core': OTEL_VERSIONS.highest['@opentelemetry/core'],
    });
    expect(OTEL_VERSIONS.highest['@opentelemetry/api']).toMatch(new RegExp(`^>=${OTEL_VERSIONS.lowest['@opentelemetry/api'].replaceAll('.', '\\.')}\\b`));
    expect(OTEL_VERSIONS.highest['@opentelemetry/core'].split(' || ')[0]).toBe(`^${OTEL_VERSIONS.lowest['@opentelemetry/core']}`);
  });
});

describe('the Playwright version playwright takes as a peer', () => {
  it('starts at the version the lowest front cells install', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(packages, 'playwright', 'package.json'), 'utf8')) as { peerDependencies: Record<string, string> };

    expect(manifest.peerDependencies['@playwright/test']).toBe(`>=${FRONT_VERSIONS.lowest['@playwright/test'].replace(/\.0$/, '')}`);
  });
});
