import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resolveRunTargets } from '../../../src/configuration/project/run-targets';

let repository: string;
let base: string;

beforeEach(() => {
  repository = fs.mkdtempSync(path.join(os.tmpdir(), 'run-targets-'));
  base = path.join(repository, 'test', 'integration');
  fs.mkdirSync(path.join(base, 'features', 'ordering'), { recursive: true });
});

afterEach(() => {
  fs.rmSync(repository, { recursive: true, force: true });
});

describe('run — the folders or features to play', () => {
  it('reads a target from the base when the command is typed at the repository root', () => {
    expect(resolveRunTargets(['features/ordering'], repository, base)).toEqual([path.join(base, 'features', 'ordering')]);
  });

  it('reads a target first from the folder where the command is typed', () => {
    expect(resolveRunTargets(['test/integration/features'], repository, base)).toEqual([path.join(base, 'features')]);
  });

  it('refuses a target it cannot find rather than playing an empty run', () => {
    expect(() => resolveRunTargets(['features/billing'], repository, base)).toThrow(/No such folder or \.feature file: features\/billing/);
  });

  it('keeps the scenario lines of a feature, which Cucumber reads to play only those', () => {
    fs.writeFileSync(path.join(base, 'features', 'ordering', 'cart.feature'), 'Feature: Cart\n');
    expect(resolveRunTargets(['features/ordering/cart.feature:12:30'], repository, base)).toEqual([
      `${path.join(base, 'features', 'ordering', 'cart.feature')}:12:30`,
    ]);
  });

  it('refuses the lines of a feature it cannot find', () => {
    expect(() => resolveRunTargets(['features/ordering/missing.feature:12'], repository, base)).toThrow(/No such folder or \.feature file: features\/ordering\/missing\.feature /);
  });

  it('restricts nothing without a target', () => {
    expect(resolveRunTargets([], repository, base)).toEqual([]);
  });
});
