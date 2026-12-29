import { describe, expect, it } from 'vitest';
import { changesBetween } from '../../../../src/workspace/history/trends/what-changed';
import { snapshot } from '../history-fixtures';

const before = snapshot({
  measures: { scenarios: 20, cases: { covered: 4, total: 10 }, routes: { covered: 3, total: 5 }, semanticPercent: 50 },
  domains: [
    { domain: 'ordering', scenarios: 12, semanticPercent: 60 },
    { domain: 'billing', scenarios: 8, semanticPercent: 40 },
  ],
  useCases: [
    { name: 'Place an order', domain: 'ordering', expected: ['nominal', 'forbidden', 'notFound'], covered: ['nominal'] },
    { name: 'Refund an order', domain: 'billing', expected: ['nominal', 'forbidden'], covered: ['nominal', 'forbidden'] },
  ],
  coveredRoutes: ['GET /orders', 'POST /orders', 'DELETE /orders/{id}'],
  attachedRoutes: ['GET /orders', 'POST /orders', 'DELETE /orders/{id}', 'GET /orders/{id}'],
  run: { passed: 20, failed: 0, total: 20, durationMs: 30_000 },
});

describe('what changed between two snapshots', () => {
  it('tells nothing when nothing moved', () => {
    expect(changesBetween(before, before)).toEqual([]);
  });

  it('names the cases each action gained, the action that gained most first', () => {
    const after = { ...before, measures: { ...before.measures, cases: { covered: 6, total: 10 } }, useCases: [{ ...before.useCases[0]!, covered: ['nominal', 'forbidden', 'notFound'] }, before.useCases[1]!] };

    expect(changesBetween(before, after)).toEqual([
      { kind: 'cases', from: { covered: 4, total: 10 }, to: { covered: 6, total: 10 }, gained: [{ action: 'Place an order', cases: ['forbidden', 'notFound'] }], lost: [] },
    ]);
  });

  it('names an action that came without all its cases: what brings the coverage down as the project grows', () => {
    const cancel = { name: 'Cancel an order', domain: 'ordering', expected: ['nominal', 'forbidden', 'notFound', 'conflict', 'unauthenticated'], covered: [] };
    const after = { ...before, measures: { ...before.measures, cases: { covered: 4, total: 15 } }, useCases: [...before.useCases, cancel] };

    expect(changesBetween(before, after)[1]).toEqual({ kind: 'bare', action: 'Cancel an order', domain: 'ordering', covered: 0, expected: 5 });
  });

  it('tells which domain the scenarios came to, and the migration moved in', () => {
    const after = {
      ...before,
      measures: { ...before.measures, scenarios: 26, semanticPercent: 59 },
      domains: [
        { domain: 'ordering', scenarios: 13, semanticPercent: 62 },
        { domain: 'billing', scenarios: 13, semanticPercent: 70 },
      ],
    };

    const changes = changesBetween(before, after);

    expect(changes[0]).toEqual({ kind: 'scenarios', from: 20, to: 26, domains: [{ domain: 'billing', change: 5 }, { domain: 'ordering', change: 1 }] });
    expect(changes[1]).toMatchObject({ kind: 'quality', from: 50, to: 59, domains: [{ domain: 'billing', change: 30 }, { domain: 'ordering', change: 2 }] });
  });

  it('names the route that got covered, and apart the route only attached', () => {
    const after = {
      ...before,
      measures: { ...before.measures, routes: { covered: 4, total: 5 } },
      coveredRoutes: [...before.coveredRoutes!, 'GET /orders/{id}'],
      attachedRoutes: [...before.attachedRoutes!, 'POST /refunds'],
    };

    expect(changesBetween(before, after)).toEqual([
      { kind: 'routes', from: { covered: 3, total: 5 }, to: { covered: 4, total: 5 }, covered: ['GET /orders/{id}'], uncovered: [] },
      { kind: 'attachedRoutes', from: 4, to: 5, attached: ['POST /refunds'], detached: [] },
    ]);
  });

  it('tells the routes newly attached when no route got covered', () => {
    const after = { ...before, attachedRoutes: [...before.attachedRoutes!, 'POST /refunds', 'GET /refunds'] };

    expect(changesBetween(before, after)).toEqual([{ kind: 'attachedRoutes', from: 4, to: 6, attached: ['POST /refunds', 'GET /refunds'], detached: [] }]);
  });

  it('names the route no longer covered, and the route no longer attached', () => {
    const after = {
      ...before,
      measures: { ...before.measures, routes: { covered: 2, total: 5 } },
      coveredRoutes: ['GET /orders', 'POST /orders'],
      attachedRoutes: ['GET /orders', 'POST /orders', 'GET /orders/{id}'],
    };

    expect(changesBetween(before, after)).toEqual([
      { kind: 'routes', from: { covered: 3, total: 5 }, to: { covered: 2, total: 5 }, covered: [], uncovered: ['DELETE /orders/{id}'] },
      { kind: 'attachedRoutes', from: 4, to: 3, attached: [], detached: ['DELETE /orders/{id}'] },
    ]);
  });

  it('names no route between snapshots one of which did not name them: the list would differ by what was kept', () => {
    const { coveredRoutes: _covered, attachedRoutes: _attached, ...unnamed } = before;
    const after = { ...before, measures: { ...before.measures, routes: { covered: 4, total: 5 } }, attachedRoutes: [...before.attachedRoutes!, 'POST /refunds'] };

    expect(changesBetween(unnamed, after)).toEqual([{ kind: 'routes', from: { covered: 3, total: 5 }, to: { covered: 4, total: 5 }, covered: [], uncovered: [] }]);
  });

  it("compares the runs' measures only between snapshots of one source", () => {
    const slower = { ...before, run: { passed: 19, failed: 1, total: 20, durationMs: 33_000 } };

    expect(changesBetween(before, slower)).toEqual([
      { kind: 'green', from: 100, to: 95 },
      { kind: 'duration', from: 30, to: 33 },
    ]);
    expect(changesBetween(before, { ...slower, measuredBy: { kind: 'ci', id: 'integration' } })).toEqual([]);
  });
});
