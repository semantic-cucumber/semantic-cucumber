import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registryFile } from '../../../src/configuration/user/registry-location';
import { check } from '../../../src/model/check';
import { renderRunPage } from '../../../src/entry-points/formatters/run-page';
import { ProjectRegistry } from '../../../src/workspace/registry/project-registry';

const BENCH = path.resolve(__dirname, '../../../../../apps/demo-shop/get-started');

let home: string;

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-cucumber-run-page-'));
  vi.stubEnv('HOME', home);
  vi.stubEnv('XDG_STATE_HOME', '');
  vi.stubEnv('CI', '');
  vi.stubEnv('SEMANTIC_CUCUMBER_NO_REGISTRY', '');
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(home, { recursive: true, force: true });
});

function registered(folder: string, name: string): string {
  const directory = path.join(home, folder);
  fs.mkdirSync(directory, { recursive: true });
  const file = registryFile({ platform: process.platform, env: process.env, home });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  new ProjectRegistry(file).record({ path: directory, name, at: new Date(Date.UTC(2026, 10, 15, 12)) });
  return directory;
}

describe('the page a run writes to disk', () => {
  it('names no other project of the machine, nor where it lies', () => {
    const elsewhere = registered('clients/acme-billing', 'acme-billing');
    registered('clients/globex-portal', 'globex-portal');

    const page = renderRunPage({
      cwd: BENCH,
      root: BENCH,
      analysis: check({ root: BENCH }),
      routes: undefined,
      runs: [],
      replayAssets: undefined,
      runFile: path.join(home, 'semantic-exec.json'),
      settingsFile: path.join(home, 'settings.json'),
      port: 4242,
    });

    expect(page).not.toContain('acme-billing');
    expect(page).not.toContain('globex-portal');
    expect(page).not.toContain(elsewhere);
  });
});
