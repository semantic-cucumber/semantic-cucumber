import { describe, expect, it } from 'vitest';
import { snapshotOf } from '../../../../src/workspace/history/trends/project-snapshot';
import { frozenModel } from '../history-fixtures';

const moment = {
  at: new Date('2026-10-06T10:00:00Z'),
  revision: { commit: 'abc123', branch: 'main', dirty: false },
  played: { stack: '' },
  measuredBy: { kind: 'local' as const, id: 'laptop' },
  libraryVersion: '0.1.0',
};

describe('the snapshot of a run', () => {
  it('notes the version of the library that judged it, so a curve tells a rule changed from a run that did', () => {
    expect(snapshotOf(frozenModel(), moment).libraryVersion).toBe('0.1.0');
  });

  it('keeps what the home gauges say, and when and on what it was taken', () => {
    const taken = snapshotOf(frozenModel(), moment);

    expect(taken).toMatchObject({ format: 2, at: '2026-10-06T10:00:00.000Z', revision: moment.revision, origin: 'run' });
    expect(taken.measures).toEqual({ scenarios: 16, cases: { covered: 9, total: 18 }, routes: { covered: 3, total: 4 }, semanticPercent: 80 });
    expect(taken.run).toEqual({ passed: 15, failed: 1, total: 16, durationMs: 810 });
  });

  it('leaves out a gauge the project has nothing to count for: a front has no route nor case', () => {
    const front = frozenModel({ http: null, synthesis: { ...frozenModel().synthesis, score: { coveredCases: 0, totalCases: 0, percent: 0, actions: 0, complete: 0 }, domains: [] } });

    expect(snapshotOf(front, moment).measures).toEqual({ scenarios: 16, semanticPercent: 80 });
  });

  it("keeps a front's case coverage, the cases of its use cases counted as a back's", () => {
    const front = frozenModel({ pages: [{ kind: 'page', route: '/cart' }] });

    expect(snapshotOf(front, moment).measures.cases).toEqual(snapshotOf(frozenModel(), moment).measures.cases);
  });

  it('measures each domain', () => {
    expect(snapshotOf(frozenModel(), moment).domains).toEqual([{ domain: 'ordering', scenarios: 16, cases: { covered: 9, total: 18 }, semanticPercent: 80 }]);
  });

  it('keeps, for each action, the cases the score counts, so that a moved curve can tell why', () => {
    expect(snapshotOf(frozenModel(), moment).useCases).toEqual([{ name: 'Cancel an order', domain: 'ordering', expected: ['nominal', 'forbidden'], covered: ['nominal'] }]);
  });

  it('keeps the cases of each trigger of a use case apart, under the use case and the trigger', () => {
    const listOrders = {
      name: 'List the orders',
      domain: 'orders',
      cases: [
        { kind: 'nominal', expected: true, covered: true, applies: true, trigger: 'v1' },
        { kind: 'nominal', expected: true, covered: false, applies: true, trigger: 'v2' },
      ],
    };

    expect(snapshotOf(frozenModel({ actions: [listOrders] }), moment).useCases).toEqual([
      { name: 'List the orders · v1', domain: 'orders', expected: ['nominal'], covered: ['nominal'] },
      { name: 'List the orders · v2', domain: 'orders', expected: ['nominal'], covered: [] },
    ]);
  });

  it('names the routes covered and those attached, so that what changed can say which one moved', () => {
    const http = { ...(frozenModel().http as object), coveredRoutes: [{ method: 'get', path: '/orders' }], attachedRoutes: [{ method: 'get', path: '/orders' }, { method: 'post', path: '/refunds' }] };
    const taken = snapshotOf(frozenModel({ http }), moment);

    expect(taken.coveredRoutes).toEqual(['GET /orders']);
    expect(taken.attachedRoutes).toEqual(['GET /orders', 'POST /refunds']);
  });

  it('names no route from a model frozen before it named them', () => {
    const taken = snapshotOf(frozenModel(), moment);

    expect(taken.coveredRoutes).toBeUndefined();
    expect(taken.attachedRoutes).toBeUndefined();
  });

  it('counts a run on several stacks over all of them, as the last run tile and the console do', () => {
    const summary = { passed: 16, failed: 0, pending: 0, skipped: 0, other: 0, total: 16, variants: 0, durationMs: 809.69 };
    const verdict = { scenarios: { passed: 15, failed: 1, other: 0, total: 16 }, failedOn: [{ stack: 'postgres + rabbit', count: 1 }] };

    expect(snapshotOf(frozenModel({ execution: { summary, matrix: { verdict } } }), moment).run).toEqual({ passed: 15, failed: 1, total: 16, durationMs: 810 });
  });

  it('comes from the analysis alone when the model has no run', () => {
    const taken = snapshotOf(frozenModel({ execution: undefined }), moment);

    expect(taken.origin).toBe('analysis');
    expect(taken.run).toBeUndefined();
  });
});

describe('the scenarios a snapshot keeps read whole', () => {
  it('keeps them out of all, beside the rating, as the Summary counts them', () => {
    const counted = frozenModel({ incompleteness: { semantic: 12, total: 16 } } as never);

    expect(snapshotOf(counted, moment).measures).toMatchObject({ semanticPercent: 80, semantic: { covered: 12, total: 16 } });
  });

  it('keeps none from a model that does not count them', () => {
    expect(snapshotOf(frozenModel(), moment).measures.semantic).toBeUndefined();
  });
});
