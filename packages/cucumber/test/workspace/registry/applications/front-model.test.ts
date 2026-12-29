import { persistedModelOf } from '../../../../src/model/facts/run/persisted-model';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { check } from '../../../../src/model/check';
import { frozenFactsOf } from '../../../../src/model/facts/run/frozen-model';
import { frontOfModel } from '../../../../src/workspace/registry/applications/front-model';
import { REPOSITORY_ROOT } from '../../../package-paths';

const APPS = path.join(REPOSITORY_ROOT, 'apps/demo-shop');
const directories: string[] = [];

afterEach(() => {
  for (const directory of directories.splice(0)) fs.rmSync(directory, { recursive: true, force: true });
});

function modelFileOf(content: unknown): string {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'front-model-'));
  directories.push(directory);
  const file = path.join(directory, 'model.json');
  fs.writeFileSync(file, JSON.stringify(content));
  return file;
}

describe('whether the model a run froze is a front', () => {
  it('tells a front from the facts a run freezes: pages, and no route it serves', () => {
    const storefront = frozenFactsOf('@demo-shop/storefront', check({ root: path.join(APPS, 'storefront') }));

    expect(frontOfModel(modelFileOf(persistedModelOf(storefront)))).toBe(true);
  });

  it('tells a back from the facts a run freezes', () => {
    const orders = frozenFactsOf('@demo-shop/orders', check({ root: path.join(APPS, 'orders') }));

    expect(frontOfModel(modelFileOf(persistedModelOf(orders)))).toBe(false);
  });

  it('still reads a model an earlier version wrote judged', () => {
    expect(frontOfModel(modelFileOf({ http: null, pages: [{ kind: 'page' }] }))).toBe(true);
    expect(frontOfModel(modelFileOf({ http: { routes: [] }, pages: [] }))).toBe(false);
  });

  it('does not tell when the file cannot be read', () => {
    expect(frontOfModel(path.join(os.tmpdir(), 'no-such-model.json'))).toBeUndefined();
  });
});
