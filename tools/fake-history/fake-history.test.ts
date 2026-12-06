import { describe, expect, it } from 'vitest';
import { snapshot } from '../../packages/cucumber/test/workspace/history/history-fixtures';
import { FAKE_SOURCE, fakeHistory, momentOfLastRun, seededRandom, stackOfLastRun } from './fake-history';

const present = snapshot({
  at: '2026-10-06T18:00:00.000Z',
  measures: { scenarios: 200, cases: { covered: 3, total: 4 }, semanticPercent: 80 },
  actions: [
    { name: 'Place an order', domain: 'ordering', expected: ['nominal', 'forbidden'], covered: ['nominal', 'forbidden'] },
    { name: 'Cancel an order', domain: 'ordering', expected: ['nominal', 'notFound'], covered: ['nominal'] },
  ],
  run: { passed: 200, failed: 0, total: 200, durationMs: 240_000 },
});
const invented = (current = 'main'): ReturnType<typeof fakeHistory> => fakeHistory(present, { days: 60, current, side: 'feat/x', random: seededRandom('/work/shop') });

describe('an invented history', () => {
  it("ends on the branch checked out with the project's present, every line marked as invented", () => {
    const main = invented().filter((line) => line.revision.branch === 'main');
    const branch = invented('feat/y').filter((line) => line.revision.branch === 'feat/y');

    expect(main.at(-1)?.measures).toEqual(present.measures);
    expect(branch.at(-1)?.measures).toEqual(present.measures);
    expect(invented().every((line) => line.source.name === FAKE_SOURCE.name)).toBe(true);
  });

  it('grows towards the present', () => {
    const main = invented().filter((line) => line.revision.branch === 'main');

    expect(main[0]!.measures.scenarios).toBeLessThan(present.measures.scenarios * 0.7);
    expect(main.map((line) => line.at)).toEqual([...main.map((line) => line.at)].sort());
  });

  it('has main move on a little after the branch checked out left it', () => {
    const main = invented('feat/y').filter((line) => line.revision.branch === 'main');
    const branch = invented('feat/y').filter((line) => line.revision.branch === 'feat/y');

    expect(main.at(-1)!.at > branch[0]!.at).toBe(true);
  });

  it('on main, invents a branch that leaves it near the end, a few scenarios ahead', () => {
    const branch = invented().filter((line) => line.revision.branch === 'feat/x');

    expect(branch).toHaveLength(3);
    expect(Date.parse(branch[0]!.at)).toBeGreaterThan(Date.parse(present.at) - 7 * 24 * 60 * 60 * 1000);
  });

  it('comes out the same for the same project', () => {
    expect(invented()).toEqual(invented());
  });
});

describe('the stack an invented history is played on', () => {
  it("is the one of the project's last real run: the pages show the points of that stack only", () => {
    const runs = [snapshot({ at: '2026-10-01T10:00:00.000Z', stack: 'mysql' }), snapshot({ at: '2026-10-05T10:00:00.000Z', stack: 'mysql + kafka' })];

    expect(stackOfLastRun(runs)).toBe('mysql + kafka');
  });

  it('is none for a project never run, or run without a stack', () => {
    expect(stackOfLastRun([])).toBe('');
  });
});

describe('the invented histories of an application', () => {
  it('start together, on main and on the branch: the curve of the application has no arrival to mark', () => {
    const forkAt = Date.parse('2026-09-25T20:00:00.000Z');
    const historyOf = (seed: string, at: string) =>
      fakeHistory({ ...present, at }, { days: 60, current: 'feat/y', side: 'feat/x', forkAt, random: seededRandom(seed) });
    const firstOn = (lines: ReturnType<typeof fakeHistory>, branch: string) => lines.find((line) => line.revision.branch === branch)?.at;
    const shop = historyOf('/work/shop', '2026-10-06T18:00:00.000Z');
    const stock = historyOf('/work/stock', '2026-10-06T18:03:41.000Z');

    expect(firstOn(stock, 'main')).toBe(firstOn(shop, 'main'));
    expect(firstOn(stock, 'feat/y')).toBe(firstOn(shop, 'feat/y'));
  });
});

describe('the attached routes of an invented history', () => {
  it('only ever rise: a demo that dips for no told reason leaves its reader with a question', () => {
    const withRoutes = { ...present, measures: { ...present.measures, routes: { covered: 6, total: 7 } } };
    const share = (line: ReturnType<typeof fakeHistory>[number]) => line.measures.routes!.covered / line.measures.routes!.total;
    const main = fakeHistory(withRoutes, { days: 60, current: 'main', side: 'feat/x', random: seededRandom('/work/shop') }).filter((line) => line.revision.branch === 'main');

    expect(main.map(share)).toEqual([...main.map(share)].sort((left, right) => left - right));
    expect(main.at(-1)?.measures.routes).toEqual({ covered: 6, total: 7 });
  });
});

describe('the case coverage of an invented history', () => {
  it('keeps the total of the present when its actions expect only part of the cases, those of events and screens', () => {
    const partlyExplained = { ...present, measures: { ...present.measures, cases: { covered: 11, total: 17 } } };
    const main = fakeHistory(partlyExplained, { days: 60, current: 'main', side: 'feat/x', random: seededRandom('/work/shop') }).filter((line) => line.revision.branch === 'main');

    expect(main.map((line) => line.measures.cases?.total)).toEqual(main.map(() => 17));
  });

  it('rises from a project whose actions expect no case, a front one', () => {
    const screensOnly = { ...present, measures: { ...present.measures, cases: { covered: 28, total: 58 } }, actions: [{ name: 'Open the board', domain: 'board', expected: [], covered: [] }] };
    const main = fakeHistory(screensOnly, { days: 60, current: 'main', side: 'feat/x', random: seededRandom('/work/shop') }).filter((line) => line.revision.branch === 'main');

    expect(main[0]!.measures.cases!.covered).toBeGreaterThan(0);
    expect(main[0]!.measures.cases!.covered).toBeLessThan(28);
  });
});

describe('the semantic scenarios of an invented history', () => {
  it('rise towards the present, counted among the scenarios of the time', () => {
    const migrated = { ...present, measures: { ...present.measures, semantic: { covered: 200, total: 200 } } };
    const main = fakeHistory(migrated, { days: 60, current: 'main', side: 'feat/x', random: seededRandom('/work/shop') }).filter((line) => line.revision.branch === 'main');
    const first = main[0]!.measures;

    expect(first.semantic!.total).toBe(first.scenarios);
    expect(first.semantic!.covered).toBeLessThan(first.scenarios);
    expect(main.at(-1)?.measures.semantic).toEqual({ covered: 200, total: 200 });
  });
});

describe('the present of an invented history', () => {
  it("is the moment of the project's last real run: the history ends where its last run measured it", () => {
    const runs = [snapshot({ at: '2026-10-05T10:00:00.000Z' }), snapshot({ at: '2026-10-01T10:00:00.000Z' })];
    const invented = { ...snapshot({ at: '2026-10-06T10:00:00.000Z' }), source: FAKE_SOURCE };

    expect([momentOfLastRun([...runs, invented]), momentOfLastRun([])]).toEqual(['2026-10-05T10:00:00.000Z', undefined]);
  });
});

