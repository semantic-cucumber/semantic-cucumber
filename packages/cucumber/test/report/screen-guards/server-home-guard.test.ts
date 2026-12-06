import { describe, expect, it } from 'vitest';
import type { ProjectChoice } from '../../../src/workspace/registry/applications/project-choices';
import type { ServerMoves } from '../../../src/workspace/history/trends/project-moves';
import { renderServerHome } from '../../../src/report/pages/server-home/server-home-page';
import { openPage } from './page-reading';
import { ScreenGuard } from './screen-guard';

// The guard of the server's home, on moves of every kind and on the pages without them.
process.env.TZ = 'UTC';

const NOT_TEXT = [/\.(kind|path|href|tone)$/, /\.values\.\d+$/];
const now = new Date('2026-10-30T12:00:00Z');
const project = (id: string, more: Partial<ProjectChoice> = {}): ProjectChoice => ({ id, name: id, path: `/work/${id}`, live: true, ...more }) as ProjectChoice;
const moves: ServerMoves<ProjectChoice> = {
  rising: [
    { project: project('orders', { application: 'Shop' }), move: { kind: 'rise', gauge: 'cases', value: 72, change: 5, values: [60, 67, 72] } },
    { project: project('catalog'), move: { kind: 'grown', scenarios: 31, change: 1, values: [30, 31], from: '2026-10-21' } },
  ],
  watch: [
    { project: project('shipping'), move: { kind: 'fall', gauge: 'routes', value: 40, change: -1, values: [41, 40], from: '2026-10-25' } },
    { project: project('billing', { live: false }), move: { kind: 'failing', passed: 7, total: 10, failingTheRun: 3, failingByStatus: [{ status: 'failed' as const, count: 3 }], at: new Date('2026-10-30T09:00:00Z'), failing: ['Pay twice', 'Refund', 'Cancel late'] } },
    { project: project('archive'), move: { kind: 'stale', at: new Date('2026-10-05T18:00:00Z'), passed: 9, total: 10 } },
  ],
  recent: [{ project: project('tools'), move: { kind: 'recent', at: new Date('2026-10-30T10:00:00Z'), passed: 12, total: 12, durationMs: 94_400 } }],
  withoutRun: 2,
};
const pages = {
  'every move': () => renderServerHome([project('orders')], 'en', moves, now),
  'no move known': () => renderServerHome([project('orders')], 'en', undefined, now),
  'no project': () => renderServerHome([], 'en', moves, now),
};

describe('the guard of the server home: the page shows the view, all of it, and nothing else', () => {
  it('holds on each page', async () => {
    const guard = new ScreenGuard({ notText: NOT_TEXT });
    for (const [label, page] of Object.entries(pages)) {
      const { document, close } = await openPage(page());
      const desk = document.querySelector('main.desk')!;
      guard.inspect(label, desk, JSON.parse(document.getElementById('serverHomeView')?.textContent ?? 'null') as unknown);
      await close();
    }

    expect(guard.verdict()).toEqual({ misses: [], strays: [], unshown: [] });
  }, 60_000);
});
