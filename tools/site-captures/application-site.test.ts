import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { CATALOGS, createTranslator } from '../../packages/cucumber/src/i18n';

import { gatherApplication, writeApplicationSites } from './application-site';

let store: string;
let into: string;

function project(id: string, description: Record<string, string>, tracks: string[]): void {
  const folder = join(store, 'projects', id);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'project.json'), JSON.stringify({ name: id, ...description }));
  for (const track of tracks) {
    mkdirSync(join(folder, 'latest', track), { recursive: true });
    writeFileSync(join(folder, 'latest', track, 'model.json'), '{}');
    mkdirSync(join(folder, 'history'), { recursive: true });
    writeFileSync(join(folder, 'history', `${track}.jsonl`), '{}\n');
  }
}

beforeEach(() => {
  store = mkdtempSync(join(tmpdir(), 'store-'));
  into = mkdtempSync(join(tmpdir(), 'clone-'));
});

afterEach(() => {
  rmSync(store, { recursive: true, force: true });
  rmSync(into, { recursive: true, force: true });
});

describe('the projects gathered for an application’s site', () => {
  it('are those of the application that ran on the track', () => {
    project('shop-orders', { application: 'shop' }, ['feature']);
    project('shop-catalog', { application: 'shop' }, ['main']);
    project('alone', {}, ['feature']);
    project('other-orders', { application: 'other' }, ['feature']);

    expect(gatherApplication(store, 'shop', 'feature', into)).toEqual(['shop-orders']);
  });

  it('keep the track’s run and history, not another branch’s', () => {
    project('shop-orders', { application: 'shop' }, ['feature', 'main']);

    gatherApplication(store, 'shop', 'feature', into);

    expect(readdirSync(join(into, 'projects', 'shop-orders', 'latest'))).toEqual(['feature']);
    expect(readdirSync(join(into, 'projects', 'shop-orders', 'history'))).toEqual(['feature.jsonl']);
    expect(existsSync(join(into, 'projects', 'shop-orders', 'project.json'))).toBe(true);
  });

  it('name the track as the store files it', () => {
    project('shop-orders', { application: 'shop' }, ['feat-new-report']);

    expect(gatherApplication(store, 'shop', 'feat/new-report', into)).toEqual(['shop-orders']);
  });
});

describe('the application’s site', () => {
  it('is written once per language the library speaks, each folder in its own language', () => {
    project('other-orders', { application: 'other' }, ['feature']);
    const out = join(into, 'site');

    writeApplicationSites(store, 'shop', 'feature', out);

    expect(readdirSync(out).sort()).toEqual(Object.keys(CATALOGS).sort());
    for (const locale of Object.keys(CATALOGS) as (keyof typeof CATALOGS)[]) {
      const unknown = createTranslator(CATALOGS[locale] as never, locale)('application.unknown', { name: 'shop' });
      expect(readFileSync(join(out, locale, 'applications', 'shop', 'index.html'), 'utf8')).toContain(unknown);
    }
  });
});
