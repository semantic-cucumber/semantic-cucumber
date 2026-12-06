import { describe, expect, it } from 'vitest';
import type { Placed, ServerMoves } from '../../../../src/workspace/history/trends/project-moves';
import type { ProjectChoice } from '../../../../src/workspace/registry/applications/project-choices';
import { serverHomeViewOf as serverHomeViewInKeys, type ServerHomeView } from '../../../../src/report/pages/server-home/server-home-view';
import { sentencePartsOf } from '../../../../src/report/pages/server-home/tile-sentence';
import { inEnglish, inLanguage } from '../run-report/back/home/in-english';


/** The view of the server home as an English reader reads it, each tile's sentence in its parts. */
const serverHomeViewOf = (...view: Parameters<typeof serverHomeViewInKeys>): ServerHomeView => {
  const keyed = serverHomeViewInKeys(...view);
  const english = (text: unknown): string => inEnglish(text) as string;
  const sections = keyed.sections.map((section) => ({ ...section, tiles: section.tiles.map((tile) => ({ ...tile, sentence: sentencePartsOf(tile.sentence, english) })) }));
  return inEnglish({ ...keyed, sections }) as ServerHomeView;
};
const dates = { moment: (at: Date) => `moment ${at.toISOString()}`, day: (at: Date) => `day ${at.toISOString().slice(0, 10)}` };
const now = new Date('2026-10-30T12:00:00Z');
const project = (id: string, more: Partial<ProjectChoice> = {}): ProjectChoice => ({ id, name: id, path: `/work/${id}`, live: true, ...more }) as ProjectChoice;
const placed = (choice: ProjectChoice, move: Placed<ProjectChoice>['move']): Placed<ProjectChoice> => ({ project: choice, move });

const moves: ServerMoves<ProjectChoice> = {
  rising: [
    placed(project('orders', { application: 'Shop' }), { kind: 'rise', gauge: 'cases', value: 72, change: 5, values: [60, 67, 72] }),
    placed(project('catalog'), { kind: 'grown', scenarios: 31, change: 1, values: [30, 31], from: '2026-10-21' }),
  ],
  watch: [
    placed(project('shipping'), { kind: 'fall', gauge: 'routes', value: 40, change: -1, values: [41, 40], from: '2026-10-25' }),
    placed(project('billing', { live: false }), { kind: 'failing', passed: 7, total: 10, failingTheRun: 3, failingByStatus: [{ status: 'failed' as const, count: 3 }], at: new Date('2026-10-30T09:00:00Z'), failing: ['Pay twice', 'Refund', 'Cancel late'] }),
    placed(project('ledger'), { kind: 'failing', passed: 4, total: 5, failingTheRun: 1, failingByStatus: [{ status: 'undefined' as const, count: 1 }], at: new Date('2026-10-29T09:00:00Z'), failing: ['Close the month'] }),
    placed(project('archive'), { kind: 'stale', at: new Date('2026-10-05T18:00:00Z'), passed: 9, total: 10 }),
    placed(project('legacy'), { kind: 'stale', at: new Date('2026-10-08T12:00:00Z'), passed: 3, total: 3 }),
  ],
  recent: [placed(project('tools'), { kind: 'recent', at: new Date('2026-10-30T10:00:00Z'), passed: 12, total: 12, durationMs: 94_400 })],
  withoutRun: 2,
};
const projects = [project('orders'), project('catalog')];

describe('the head of the server home', () => {
  it('welcomes when projects and their moves are known, else asks to choose, or says there is no project', () => {
    const head = (choices: readonly ProjectChoice[], known?: ServerMoves<ProjectChoice>) => {
      const view = serverHomeViewOf(choices, known, now, dates);
      return { heading: view.heading, lede: view.lede };
    };
    expect([head(projects, moves), head(projects), head([], moves), head([])]).toEqual([
  { heading: 'Welcome to your Semantic Cucumber server', lede: 'Your projects, their reports and the history of their integration tests: choose one in the list, or start with what moves.' },
  { heading: null, lede: 'Choose a project in the list.' },
  { heading: null, lede: 'No project yet: run semantic-cucumber report in a project to add it.' },
  { heading: null, lede: 'No project yet: run semantic-cucumber report in a project to add it.' },
]);
  });
});

describe('the sections of the server home', () => {
  it('shows each section that has a project, titled and noted, and says the projects without a run', () => {
    const view = serverHomeViewOf(projects, moves, now, dates);
    expect({ sections: view.sections.map(({ kind, title, note, tiles }) => ({ kind, title, note, tiles: tiles.length })), withoutRun: view.withoutRun }).toEqual({
  sections: [
    { kind: 'rising', title: 'On the rise', note: 'the projects rising the most, over 2 weeks', tiles: 2 },
    { kind: 'watch', title: 'Needs a look', note: 'failures first, then a fall, then a run that dates', tiles: 5 },
    { kind: 'recent', title: 'Last runs', note: 'no project rose over 2 weeks', tiles: 1 },
  ],
  withoutRun: '2 other projects have no run yet: they are in the list.',
});
  });

  it('shows no section and says nothing of runs when the moves are not known, or when none is placed', () => {
    const empty = { rising: [], watch: [], recent: [], withoutRun: 0 };
    const view = (known?: ServerMoves<ProjectChoice>) => {
      const shown = serverHomeViewOf(projects, known, now, dates);
      return { sections: shown.sections, withoutRun: shown.withoutRun };
    };
    expect([view(), view(empty)]).toEqual([
  { sections: [], withoutRun: null },
  { sections: [], withoutRun: null },
]);
  });
});

describe('the tiles of the server home', () => {
  const tiles = () => serverHomeViewOf(projects, moves, now, dates).sections.flatMap((section) => section.tiles);

  it('says a gauge that rises or falls, and a project that grows', () => {
    expect(tiles().filter((tile) => ['orders', 'catalog', 'shipping'].includes(tile.name))).toEqual([
  {
    name: 'orders',
    path: '/work/orders',
    application: 'Shop',
    href: '/projects/orders/home',
    tone: '',
    figure: '72',
    unit: '%',
    sentence: [{ text: '+5 pts', bold: true }, { text: ' of case coverage in 2 weeks' }],
    drawing: { kind: 'curve', values: [60, 67, 72] },
    open: 'Open the project',
  },
  {
    name: 'catalog',
    path: '/work/catalog',
    href: '/projects/catalog/home',
    tone: '',
    figure: '31',
    unit: 'scenarios',
    sentence: [{ text: '+1 scenario', bold: true }, { text: ' since day 2026-10-21' }],
    drawing: { kind: 'curve', values: [30, 31] },
    open: 'Open the project',
  },
  {
    name: 'shipping',
    path: '/work/shipping',
    href: '/projects/shipping/home',
    tone: 'down',
    figure: '40',
    unit: '%',
    sentence: [{ text: '−1 pt', bold: true }, { text: ' of covered routes since day 2026-10-25' }],
    drawing: { kind: 'curve', values: [41, 40] },
    open: 'Open the project',
  },
]);
  });

  it('says a project whose scenarios fail its run by what each is, one not defined as such, naming two of them', () => {
    expect(tiles().filter((tile) => ['billing', 'ledger'].includes(tile.name))).toEqual([
  {
    name: 'billing',
    path: '/work/billing',
    tone: 'down',
    figure: '7',
    unit: '/ 10 green',
    sentence: [{ text: '3 failing', bold: true }, { text: ' at the last run, moment 2026-10-30T09:00:00.000Z' }],
    drawing: { kind: 'failures', named: ['Pay twice', 'Refund'], more: '+ 1 other' },
    open: 'Open the project',
  },
  {
    name: 'ledger',
    path: '/work/ledger',
    href: '/projects/ledger/home',
    tone: 'down',
    figure: '4',
    unit: '/ 5 green',
    sentence: [{ text: '1 undefined', bold: true }, { text: ' at the last run, moment 2026-10-29T09:00:00.000Z' }],
    drawing: { kind: 'failures', named: ['Close the month'], more: null },
    open: 'Open the project',
  },
]);
  });

  it('says a run that dates, and a recent run', () => {
    expect(tiles().filter((tile) => ['archive', 'legacy', 'tools'].includes(tile.name))).toEqual([
  {
    name: 'archive',
    path: '/work/archive',
    href: '/projects/archive/home',
    tone: 'stale',
    figure: '24',
    unit: 'days',
    sentence: [{ text: 'No run since day 2026-10-05', bold: true }, { text: ' — it had 1 failure' }],
    drawing: { kind: 'last', text: 'last run: 9 / 10 green' },
    open: 'Open the project',
  },
  {
    name: 'legacy',
    path: '/work/legacy',
    href: '/projects/legacy/home',
    tone: 'stale',
    figure: '22',
    unit: 'days',
    sentence: [{ text: 'No run since day 2026-10-08', bold: true }, { text: ' — the last one was green' }],
    drawing: { kind: 'last', text: 'last run: 3 / 3 green' },
    open: 'Open the project',
  },
  {
    name: 'tools',
    path: '/work/tools',
    href: '/projects/tools/home',
    tone: 'quiet',
    figure: '12',
    unit: '/ 12 green',
    sentence: [{ text: 'Last run moment 2026-10-30T10:00:00.000Z: 12 of 12 green; the scenarios took 1 min 34.' }],
    drawing: null,
    open: 'Open the project',
  },
]);
  });
});

describe('the tiles of the server home, in French', () => {
  it('writes the value and the move of a gauge as French writes a decimal', () => {
    const french = (text: unknown): string => inLanguage(text, 'fr') as string;
    const rising = { rising: [placed(project('orders'), { kind: 'rise', gauge: 'cases', value: 72.5, change: 12.5, values: [60, 72.5] })], watch: [], recent: [], withoutRun: 0 };
    const tile = serverHomeViewInKeys(projects, rising, now, dates).sections[0]!.tiles[0]!;

    expect([french(tile.figure), sentencePartsOf(tile.sentence, french)[0]?.text]).toEqual(['72,5', '+12,5 pts']);
  });
});

