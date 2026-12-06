import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { runReference } from './run-reference';

function capture() {
  const out: string[] = [];
  const err: string[] = [];
  return { console: { out: (line: string) => out.push(line), err: (line: string) => err.push(line) }, out, err };
}

function frozenModel(dir: string, inheritedScenarios: number): string {
  const file = path.join(dir, 'reports', 'orders.model.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const model = {
    project: 'orders',
    corpus: { features: 1, scenarios: 2, actions: 1, scenariosWithoutModel: 0, inheritedScenarios, unnamedActions: 0 },
    actions: [],
    events: [],
    synthesis: { questions: [] },
    execution: null,
  };
  fs.writeFileSync(file, JSON.stringify(model));
  return file;
}

describe('runReference', () => {
  it('writes the reference, then finds the same model matching it', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reference-'));
    const model = frozenModel(dir, 5);
    const reference = path.join(dir, 'semantic-reference.json');

    expect(runReference(['write', '--model', model, '--reference', reference], capture().console)).toBe(0);
    const io = capture();
    expect(runReference(['check', '--model', model, '--reference', reference], io.console)).toBe(0);
    expect(io.out.join('\n')).toContain('matches the reference');
  });

  it('fails a model that departs from the reference, showing what changed', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reference-'));
    const reference = path.join(dir, 'semantic-reference.json');
    runReference(['write', '--model', frozenModel(dir, 5), '--reference', reference], capture().console);
    const io = capture();

    expect(runReference(['check', '--model', frozenModel(dir, 6), '--reference', reference], io.console)).toBe(1);
    expect(io.out).toEqual(expect.arrayContaining(['corpus', '  inheritedScenarios', '    - 5', '    + 6']));
  });

  it('names a missing file rather than throwing', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reference-'));
    const io = capture();

    expect(runReference(['check', '--model', frozenModel(dir, 5), '--reference', path.join(dir, 'none.json')], io.console)).toBe(2);
    expect(io.err.join('\n')).toContain(`No such file: ${path.join(dir, 'none.json')}`);
  });

  it('gives its usage when a command or a path is missing', () => {
    const io = capture();

    expect(runReference(['compare'], io.console)).toBe(2);
    expect(io.err.join('\n')).toContain('usage: report-reference write|check');
  });
});
