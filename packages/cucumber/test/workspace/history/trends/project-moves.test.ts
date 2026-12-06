import { describe, expect, it } from 'vitest';
import { rankedByConcern, serverMovesOf, type ProjectState } from '../../../../src/workspace/history/trends/project-moves';
import type { ProjectGlance } from '../../../../src/model/judgements/project/project-glance';
import { snapshot } from '../history-fixtures';

const now = new Date('2026-10-20T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (days: number): Date => new Date(now.getTime() - days * DAY);

function glance(failingTheRun = 0, ranDaysAgo = 1, failing: string[] = [], passed = 20 - failingTheRun): ProjectGlance {
  return { gauges: [], run: { passed, failingTheRun, failingByStatus: failingTheRun > 0 ? [{ status: 'failed' as const, count: failingTheRun }] : [], total: 20, executions: 20, variants: 0, durationMs: 1000, at: daysAgo(ranDaysAgo), failing } };
}

/** Two points: the case coverage going from `from` to `to` percent, and the scenarios from `scenarios[0]` to `[1]`. */
function line(from: number, to: number, scenarios: [number, number] = [20, 20]) {
  return [
    snapshot({ at: daysAgo(10).toISOString(), measures: { scenarios: scenarios[0], cases: { covered: from, total: 100 }, semanticPercent: 50 } }),
    snapshot({ at: daysAgo(1).toISOString(), measures: { scenarios: scenarios[1], cases: { covered: to, total: 100 }, semanticPercent: 50 } }),
  ];
}

const state = (project: string, overrides: Partial<ProjectState<string>> = {}): ProjectState<string> => ({ project, glance: glance(), line: [], ...overrides });

describe("the server home's tiles", () => {
  it("put forward each project's biggest rise of a gauge, the biggest first", () => {
    const moves = serverMovesOf([state('shop', { line: line(20, 30) }), state('stock', { line: line(10, 40) })], now);

    expect(moves.rising.map((placed) => [placed.project, placed.move.kind, 'change' in placed.move && placed.move.change])).toEqual([
      ['stock', 'rise', 30],
      ['shop', 'rise', 10],
    ]);
  });

  it('say from when a gauge rose, or the scenarios grew, when the history is younger than two weeks', () => {
    const young = [
      snapshot({ at: daysAgo(2).toISOString(), measures: { scenarios: 10, cases: { covered: 20, total: 100 }, semanticPercent: 50 } }),
      snapshot({ at: daysAgo(1).toISOString(), measures: { scenarios: 16, cases: { covered: 70, total: 100 }, semanticPercent: 50 } }),
    ];
    const grownOnly = young.map((point) => ({ ...point, measures: { ...point.measures, cases: { covered: 20, total: 100 } } }));

    expect(serverMovesOf([state('shop', { line: young })], now).rising[0]?.move).toMatchObject({ kind: 'rise', change: 50, from: daysAgo(2).toISOString() });
    expect(serverMovesOf([state('shop', { line: grownOnly })], now).rising[0]?.move).toMatchObject({ kind: 'grown', change: 6, from: daysAgo(2).toISOString() });
    const old = young.map((point, index) => ({ ...point, at: daysAgo(index === 0 ? 20 : 1).toISOString() }));
    expect(serverMovesOf([state('shop', { line: old })], now).rising[0]?.move).not.toHaveProperty('from');
  });

  it('tell the scenarios gained when no gauge rose', () => {
    expect(serverMovesOf([state('shop', { line: line(20, 20, [10, 16]) })], now).rising[0]?.move).toMatchObject({ kind: 'grown', scenarios: 16, change: 6 });
  });

  it('put a project with failures to watch, even when it rises, naming its failures', () => {
    const moves = serverMovesOf([state('shop', { glance: glance(3, 1, ['A refund', 'A cancel', 'A hide']), line: line(10, 40) })], now);

    expect(moves.rising).toEqual([]);
    expect(moves.watch[0]?.move).toMatchObject({ kind: 'failing', failingTheRun: 3, failingByStatus: [{ status: 'failed' as const, count: 3 }], failing: ['A refund', 'A cancel', 'A hide'] });
  });

  it('do not watch a project whose scenarios not passed were only skipped', () => {
    const moves = serverMovesOf([state('shop', { glance: glance(0, 1, [], 18) })], now);

    expect(moves.watch).toEqual([]);
  });

  it('watch failures first, then the steepest fall, then the oldest run', () => {
    const moves = serverMovesOf(
      [
        state('dated', { glance: glance(0, 40) }),
        state('falling', { line: line(40, 30) }),
        state('failing', { glance: glance(1) }),
        state('fresh'),
      ],
      now,
    );

    expect(moves.watch.map((placed) => placed.project)).toEqual(['failing', 'falling', 'dated']);
  });

  it('do not watch a project whose case coverage fell only because more cases are expected, none of its covered ones lost', () => {
    const moreExpected = [
      snapshot({ at: daysAgo(10).toISOString(), measures: { scenarios: 19, cases: { covered: 9, total: 13 }, semanticPercent: 50 } }),
      snapshot({ at: daysAgo(1).toISOString(), measures: { scenarios: 20, cases: { covered: 10, total: 15 }, semanticPercent: 50 } }),
    ];

    expect(serverMovesOf([state('warehouse', { line: moreExpected })], now).watch).toEqual([]);
  });

  it('watch a project that lost a covered case, even when more cases are expected', () => {
    const lost = [
      snapshot({ at: daysAgo(10).toISOString(), measures: { scenarios: 19, cases: { covered: 10, total: 13 }, semanticPercent: 50 } }),
      snapshot({ at: daysAgo(1).toISOString(), measures: { scenarios: 20, cases: { covered: 9, total: 15 }, semanticPercent: 50 } }),
    ];

    expect(serverMovesOf([state('warehouse', { line: lost })], now).watch[0]?.move).toMatchObject({ kind: 'fall', gauge: 'cases', change: -16.9 });
  });

  it('do not call a run old when no other project ran since', () => {
    expect(serverMovesOf([state('quiet', { glance: glance(0, 40) })], now).watch).toEqual([]);
  });

  it('show three tiles at most per section', () => {
    const states = ['a', 'b', 'c', 'd'].map((project) => state(project, { glance: glance(1) }));

    expect(serverMovesOf(states, now).watch).toHaveLength(3);
  });

  it('fall back on the last runs when nothing rose, never repeating a project to watch', () => {
    const moves = serverMovesOf([state('old', { glance: glance(0, 5) }), state('failing', { glance: glance(1) }), state('new', { glance: glance(0, 1) })], now);

    expect(moves.recent.map((placed) => placed.project)).toEqual(['new', 'old']);
  });

  it('count the projects without a run, kept out of the sections', () => {
    const moves = serverMovesOf([state('shop'), { project: 'tutorial', line: [] }], now);

    expect(moves.withoutRun).toBe(1);
    expect([...moves.rising, ...moves.watch, ...moves.recent].map((placed) => placed.project)).toEqual(['shop']);
  });
});

describe("an application's services in their order", () => {
  it('come the most worrying first — failures, falls, runs that date —, then the others in their order, those without a run last', () => {
    const ranked = rankedByConcern(
      [
        state('fresh'),
        state('never', { glance: { gauges: [] } }),
        state('dated', { glance: glance(0, 40) }),
        state('rising', { line: line(10, 40) }),
        state('falling', { line: line(40, 30) }),
        state('failing', { glance: glance(1) }),
      ],
      now,
    );

    expect(ranked.map(({ project, move }) => [project, move?.kind])).toEqual([
      ['failing', 'failing'],
      ['falling', 'fall'],
      ['dated', 'stale'],
      ['fresh', 'recent'],
      ['rising', 'rise'],
      ['never', undefined],
    ]);
  });
});

describe('the moves the server home tells', () => {
  it('leave the scenarios read whole to the home of the project: the migration moves by its rating, as the application reads it', () => {
    const counted = (days: number, semantic: number) =>
      snapshot({ at: daysAgo(days).toISOString(), measures: { scenarios: 20, cases: { covered: 50, total: 100 }, semanticPercent: 50, semantic: { covered: semantic, total: 20 } } });

    const moves = serverMovesOf([state('shop', { line: [counted(10, 2), counted(1, 18)] })], now);

    expect([...moves.rising, ...moves.watch].map((placed) => 'gauge' in placed.move && placed.move.gauge)).not.toContain('semantic');
    expect(moves.rising).toEqual([]);
  });
});
