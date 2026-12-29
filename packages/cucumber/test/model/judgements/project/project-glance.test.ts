import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { CheckResult } from '../../../../src/model/check';
import type { ScenarioRun } from '../../../../src/model/facts/run/execution';
import { writeFrozenModel } from '../../../../src/model/facts/run/frozen-model';
import { glanceOf, readFrozenModel, readGlance, readProjectGlance, spokenDuration, unreadModelOf } from '../../../../src/model/judgements/project/project-glance';
import { spokenRunMoment } from '../../../../src/report/ui/text/run-moment';

const model = {
  synthesis: { score: { percent: 34, coveredCases: 72, totalCases: 210 } },
  http: { percent: 42, covered: 45, total: 106 },
  quality: { percent: 82 },
  execution: { summary: { passed: 203, failed: 0, total: 208, durationMs: 31_390 } },
};

describe('a model kept and not read', () => {
  it.each([
    ['another version wrote it', '{"format":4}', { newer: true }],
    ['it is damaged', '{"format":2,', { newer: false }],
  ])('tells why when %s, and gives no glance', (_why, content, unread) => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'glance-'));
    const files = { model: path.join(folder, 'shop.model.json'), run: path.join(folder, 'semantic-exec.json') };
    fs.writeFileSync(files.model, content);

    expect(unreadModelOf(files)).toEqual(unread);
    expect(readGlance(files)).toBeUndefined();
  });
});

describe('the glance of a project', () => {
  it('dates its run by its model when the run file is gone, the model being frozen at the run end', () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'glance-'));
    const frozenAt = new Date('2026-10-22T10:00:00Z');
    fs.writeFileSync(path.join(folder, 'shop.model.json'), JSON.stringify({ ...model, execution: { summary: { ...model.execution.summary, endedAt: frozenAt.getTime() } } }));
    fs.utimesSync(path.join(folder, 'shop.model.json'), frozenAt, frozenAt);

    expect(readGlance({ model: path.join(folder, 'shop.model.json'), run: path.join(folder, 'semantic-exec.json') })?.run?.at).toEqual(frozenAt);
  });

  it('dates the run of its model, not the one whose file was written beside it since', () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'glance-'));
    const files = { model: path.join(folder, 'shop.model.json'), run: path.join(folder, 'semantic-exec.json') };
    const endedAt = new Date('2026-10-22T10:00:00Z');
    fs.writeFileSync(files.model, JSON.stringify({ ...model, execution: { summary: { ...model.execution.summary, endedAt: endedAt.getTime() } } }));
    fs.writeFileSync(files.run, JSON.stringify({ format: 3, runs: [] }));

    expect(readGlance(files)?.run?.at).toEqual(endedAt);
  });

  it('gives the last run and the three gauges of the Summary, in its order', () => {
    const at = new Date('2026-10-06T17:23:00Z');
    const glance = glanceOf(model, at);

    expect(glance.run).toEqual({ passed: 203, failingTheRun: 0, failingByStatus: [], total: 208, executions: 208, variants: 0, durationMs: 31_390, at, failing: [] });
    expect(glance.gauges).toEqual([
      { key: 'cases', percent: 34, covered: 72, total: 210 },
      { key: 'routes', percent: 42, covered: 45, total: 106 },
      { key: 'quality', percent: 82 },
    ]);
  });

  it("gives a front's actions touched, its rights tested and the cases of its use cases, counted as a back's", () => {
    const front = {
      synthesis: { score: { percent: 100, coveredCases: 2, totalCases: 2 } },
      quality: { percent: 70 },
      pages: [
        { kind: 'page', route: '/cart', role: 'CONTENT', access: 'authenticated' as const, scenarios: ['cart.feature:3|Opens the cart'] },
        { kind: 'page', route: '/admin', role: 'CONTENT', access: 'restricted' as const, scenarios: [] },
      ],
      scenarios: [{ key: 'cart.feature:3|Opens the cart', actors: ['customer'], domain: 'cart', roles: [], access: [{ target: '/admin', outcome: 'FORBIDDEN' }] }],
      actionCoverage: { pages: [{ route: '/cart', touched: 3, total: 4 }, { route: '/admin', touched: 1, total: 4 }] },
    };

    expect(glanceOf(front, undefined).gauges).toEqual([
      { key: 'actions', percent: 50, covered: 4, total: 8 },
      { key: 'rights', percent: 40, covered: 2, total: 5 },
      { key: 'cases', percent: 100, covered: 2, total: 2 },
      { key: 'quality', percent: 70 },
    ]);
  });

  it('counts the scenarios of the suite, and apart those of one act, what weighs the migration among an application’s', () => {
    const glance = glanceOf({ ...model, corpus: { scenarios: 211 }, quality: { percent: 82, scenarios: 208 } }, undefined);

    expect([glance.scenarios, glance.scenariosWithOneAct]).toEqual([211, 208]);
    expect(glanceOf(model, undefined)).not.toHaveProperty('scenariosWithOneAct');
  });

  // 100 executions read as 100 scenarios, where the report counted 94.
  it('counts scenarios, each once, and apart from them what was played', () => {
    const withWays = { execution: { summary: { passed: 101, failed: 1, total: 102, variants: 6, durationMs: 1, scenarios: { passed: 95, failed: 1, other: 0, total: 96 } } } };

    expect(glanceOf(withWays, new Date()).run).toMatchObject({ passed: 95, failingTheRun: 1, failingByStatus: [{ status: 'failed' as const, count: 1 }], total: 96, executions: 102, variants: 6 });
  });

  it('names the scenarios that failed', () => {
    const failed = { ...model, execution: { ...model.execution, byScenario: { 'a.feature:3|A refund': { status: 'failed' as const }, 'a.feature:9|A cancel': { status: 'passed' as const } } } };

    expect(glanceOf(failed, new Date()).run?.failing).toEqual(['A refund']);
  });

  it('names once a scenario passed by default whose other way failed, with that way', () => {
    const failed = {
      ...model,
      execution: {
        ...model.execution,
        byScenario: { 'a.feature:3|A refund': { status: 'passed' as const }, 'a.feature:3|A refund · via the cart': { status: 'failed' as const }, 'a.feature:9|A cancel': { status: 'passed' as const } },
        variants: { 'a.feature:3|A refund': [{ way: 'the cart', key: 'a.feature:3|A refund · via the cart', status: 'failed' as const }] },
      },
    };

    expect(glanceOf(failed, new Date()).run?.failing).toEqual(['A refund (via the cart)']);
  });

  it('names and counts the scenarios that fail the run, an undefined one among them, never a skipped one', () => {
    const ended = {
      ...model,
      execution: {
        summary: { passed: 1, failed: 0, total: 3, durationMs: 1, scenarios: { passed: 1, failed: 0, other: 1, byStatus: { undefined: 1, skipped: 1 }, total: 3 } },
        byScenario: { 'a.feature:3|A refund': { status: 'undefined' as const }, 'a.feature:9|A cancel': { status: 'skipped' as const }, 'a.feature:12|A hide': { status: 'passed' as const } },
      },
    };

    expect(glanceOf(ended, new Date()).run).toMatchObject({ failingTheRun: 1, failingByStatus: [{ status: 'undefined', count: 1 }], failing: ['A refund'] });
  });

  it('leaves out a gauge that does not apply, as a front has no route', () => {
    const glance = glanceOf({ ...model, http: null }, new Date());

    expect(glance.gauges.map((gauge) => gauge.key)).toEqual(['cases', 'quality']);
    expect(glance.run?.passed).toBe(203);
  });

  it('leaves out a gauge that counts nothing, as a front has no expected case', () => {
    const glance = glanceOf({ ...model, synthesis: { score: { percent: 0, coveredCases: 0, totalCases: 0 } } }, new Date());

    expect(glance.gauges.map((gauge) => gauge.key)).toEqual(['routes', 'quality']);
  });

  it('leaves out what an older model lacks', () => {
    const glance = glanceOf({ quality: { percent: 60 } }, new Date());

    expect(glance.run).toBeUndefined();
    expect(glance.gauges.map((gauge) => gauge.key)).toEqual(['quality']);
  });

  describe('read beside the run file', () => {
    const folders: string[] = [];
    afterEach(() => folders.splice(0).forEach((folder) => fs.rmSync(folder, { recursive: true, force: true })));

    it('reads the model the run froze, named after the project', () => {
      const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'glance-'));
      folders.push(folder);
      fs.writeFileSync(path.join(folder, 'semantic-exec.json'), '[]');
      fs.writeFileSync(path.join(folder, 'demo-shop-orders.model.json'), JSON.stringify({ ...model, execution: { summary: { ...model.execution.summary, endedAt: Date.UTC(2026, 9, 22, 10) } } }));

      expect(readProjectGlance(path.join(folder, 'semantic-exec.json'), '@demo-shop/orders')?.run?.passed).toBe(203);
    });

    it('judges a run frozen as its facts as its report does', () => {
      const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'glance-'));
      folders.push(folder);
      const analysis = { models: [], actions: [], events: [], featureFiles: 1, stepFiles: 1, editor: {} } as unknown as CheckResult;
      const runs = [
        { feature: 'a.feature', scenario: 'One', line: 3, status: 'passed', durationMs: 4, endedAt: Date.UTC(2026, 9, 22, 10) },
        { feature: 'a.feature', scenario: 'Two', line: 9, status: 'failed', durationMs: 6, endedAt: Date.UTC(2026, 9, 22, 10, 1) },
      ] as ScenarioRun[];
      writeFrozenModel(folder, 'shop', analysis, runs);

      expect(readProjectGlance(path.join(folder, 'semantic-exec.json'), 'shop')?.run).toMatchObject({ passed: 1, failingTheRun: 1, failingByStatus: [{ status: 'failed' as const, count: 1 }], total: 2, durationMs: 10 });
    });

    it('builds the report of a frozen run once, until its file changes', () => {
      const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'glance-'));
      folders.push(folder);
      const analysis = { models: [], actions: [], events: [], featureFiles: 1, stepFiles: 1, editor: {} } as unknown as CheckResult;
      const run = { feature: 'a.feature', scenario: 'One', line: 3, status: 'passed', durationMs: 4 } as ScenarioRun;
      const files = { model: path.join(folder, 'shop.model.json'), run: path.join(folder, 'semantic-exec.json') };
      writeFrozenModel(folder, 'shop', analysis, [run]);

      const first = readFrozenModel(files);
      expect(readFrozenModel(files)).toBe(first);

      writeFrozenModel(folder, 'shop', analysis, [run, { ...run, scenario: 'Two', line: 9 }]);
      expect(readFrozenModel(files)).not.toBe(first);
    });

    it('says nothing when no model was frozen', () => {
      const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'glance-'));
      folders.push(folder);

      expect(readProjectGlance(path.join(folder, 'semantic-exec.json'), 'shop')).toBeUndefined();
    });
  });
});

describe('a run duration as said', () => {
  it('counts seconds under a minute, minutes after', () => {
    expect(spokenDuration(31_390)).toBe('31 s');
    expect(spokenDuration(240_000)).toBe('4 min');
    expect(spokenDuration(245_000)).toBe('4 min 05');
  });

  it('never says a run that took time lasted 0 s', () => {
    expect(spokenDuration(186)).toBe('< 1 s');
    expect(spokenDuration(499)).toBe('< 1 s');
    expect(spokenDuration(500)).toBe('1 s');
  });
});

describe('when a run happened, as said', () => {
  const at = new Date('2026-10-06T17:23:00Z');

  it('gives the day and the time in words, and how long ago while recent', () => {
    expect(spokenRunMoment(at, new Date('2026-10-06T19:23:00Z'), 'fr', 'Europe/Paris')).toBe('mardi 6 octobre à 19:23 (il y a 2 heures)');
    expect(spokenRunMoment(at, new Date('2026-10-06T17:35:00Z'), 'en', 'Europe/Paris')).toMatch(/^Tuesday, October 6 at 07:23\sPM \(12 minutes ago\)$/);
  });

  it('says yesterday rather than a count of days', () => {
    expect(spokenRunMoment(at, new Date('2026-10-07T17:00:00Z'), 'fr', 'Europe/Paris')).toBe('mardi 6 octobre à 19:23 (hier)');
  });

  it('gives the date alone once the run is a week old', () => {
    expect(spokenRunMoment(at, new Date('2026-10-20T08:00:00Z'), 'fr', 'Europe/Paris')).toBe('mardi 6 octobre à 19:23');
  });
});

describe('the scenarios a glance reads whole', () => {
  it('gauges them as the Summary does, its rating kept for the application', () => {
    const glance = glanceOf({ ...model, incompleteness: { semantic: 61, total: 211 } }, new Date('2026-10-06T17:23:00Z'));

    expect(glance.gauges.map((gauge) => gauge.key)).toEqual(['cases', 'routes', 'quality', 'semantic']);
    expect(glance.gauges.at(-1)).toEqual({ key: 'semantic', percent: 28.9, covered: 61, total: 211 });
  });
});
