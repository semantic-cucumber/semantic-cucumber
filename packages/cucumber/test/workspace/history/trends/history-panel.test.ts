import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { HistoryDirectory } from '../../../../src/workspace/history/history-directory';
import { historyPanelOf, releasesOf } from '../../../../src/workspace/history/trends/history-panel';
import type { GitRun } from '../../../../src/workspace/history/git-run';
import { snapshot } from '../history-fixtures';

const measured = (at: string, overrides: Parameters<typeof snapshot>[0] = {}): ReturnType<typeof snapshot> =>
  snapshot({
    at,
    measures: { scenarios: 20, cases: { covered: 5, total: 20 }, routes: { covered: 3, total: 4 }, semanticPercent: 60 },
    domains: [{ domain: 'ordering', scenarios: 12, cases: { covered: 3, total: 12 }, semanticPercent: 70 }],
    run: { passed: 19, failed: 1, total: 20, durationMs: 31_449 },
    ...overrides,
  }, { subject: 'Refund an order' });

describe('the curve the History panel draws', () => {
  it('has each measure of each point worked out, the page only drawing them', () => {
    const panel = historyPanelOf([{ name: 'main', snapshots: [measured('2026-10-01T10:00:00Z'), measured('2026-10-02T10:00:00Z')] }], 'main');

    expect(panel?.tracks[0]?.points[0]).toMatchObject({
      subject: 'Refund an order',
      values: { scenarios: 20, cases: 25, routes: 75, quality: 60, green: 95, duration: 31.4 },
      domains: { ordering: { scenarios: 12, cases: 25, quality: 70 } },
    });
    expect(panel?.metrics).toEqual(['scenarios', 'cases', 'routes', 'quality', 'green', 'duration']);
  });

  it('draws the scenarios read whole from the snapshots that kept them, their counts beside', () => {
    const counted = (at: string) => measured(at, { measures: { scenarios: 20, semanticPercent: 60, semantic: { covered: 5, total: 20 } } });
    const panel = historyPanelOf([{ name: 'main', snapshots: [counted('2026-10-01T10:00:00Z'), counted('2026-10-02T10:00:00Z')] }], 'main');

    expect(panel?.tracks[0]?.points[0]?.values.semantic).toBe(25);
    expect(panel?.tracks[0]?.points[0]?.ratios?.semantic).toEqual({ covered: 5, total: 20 });
    expect(panel?.metrics).toContain('semantic');
  });

  it('keeps beside a percentage the counts it was worked out from', () => {
    const panel = historyPanelOf([{ name: 'main', snapshots: [measured('2026-10-01T10:00:00Z'), measured('2026-10-02T10:00:00Z')] }], 'main');

    expect(panel?.tracks[0]?.points[0]?.ratios).toEqual({ cases: { covered: 5, total: 20 }, routes: { covered: 3, total: 4 } });
  });

  it("takes a track's run measures from its last snapshot's source only: two machines' durations make no curve", () => {
    const elsewhere = measured('2026-10-01T10:00:00Z', { source: { kind: 'local', name: 'other-laptop' } });
    const panel = historyPanelOf([{ name: 'main', snapshots: [elsewhere, measured('2026-10-02T10:00:00Z')] }], 'main');

    expect(panel?.tracks[0]?.points[0]?.values.duration).toBeUndefined();
    expect(panel?.tracks[0]?.points[0]?.values.cases).toBe(25);
  });

  it('offers only the measures the project has: a front has no route nor case', () => {
    const front = (at: string) => snapshot({ at, measures: { scenarios: 12, semanticPercent: 40 } });

    expect(historyPanelOf([{ name: 'main', snapshots: [front('2026-10-01T10:00:00Z'), front('2026-10-02T10:00:00Z')] }], 'main')?.metrics).toEqual(['scenarios', 'quality']);
  });

  it('opens on the track checked out, and leaves out a track of a single point', () => {
    const two = [measured('2026-10-01T10:00:00Z'), measured('2026-10-02T10:00:00Z')];
    const panel = historyPanelOf([{ name: 'main', snapshots: two }, { name: 'feat/x', snapshots: two }, { name: 'feat/y', snapshots: two.slice(1) }], 'feat/x');

    expect(panel?.tracks.map((track) => track.name)).toEqual(['feat/x', 'main']);
  });

  it('is not drawn without a track of two points', () => {
    expect(historyPanelOf([{ name: 'main', snapshots: [measured('2026-10-01T10:00:00Z')] }], 'main')).toBeUndefined();
  });

  it('draws the releases made since its first point', () => {
    const releases = [{ name: 'v1.0.0', at: '2026-09-01T00:00:00.000Z' }, { name: 'v1.1.0', at: '2026-10-01T12:00:00.000Z' }];
    const panel = historyPanelOf([{ name: 'main', snapshots: [measured('2026-10-01T10:00:00Z'), measured('2026-10-02T10:00:00Z')] }], 'main', releases);

    expect(panel?.releases.map((release) => release.name)).toEqual(['v1.1.0']);
  });
});

describe('the releases of a repository', () => {
  it('are its tags, with when each was made', () => {
    const git: GitRun = () => 'v1.0.0\t2026-09-01T10:00:00+02:00\nbroken\n';

    expect(releasesOf(git)).toEqual([{ name: 'v1.0.0', at: '2026-09-01T08:00:00.000Z' }]);
  });

  it('are none outside a repository', () => {
    expect(releasesOf(() => null)).toEqual([]);
  });
});

describe('the tracks of a project', () => {
  it('are named by their snapshots, a CI naming its own', () => {
    const history = new HistoryDirectory(fs.mkdtempSync(path.join(os.tmpdir(), 'tracks-')));
    history.record('shop', snapshot({}, { branch: 'feat/refund' }));
    history.record('shop', snapshot({ track: 'preprod', source: { kind: 'ci', name: 'deploy' } }, { branch: 'main' }));

    expect(history.tracks('shop')).toEqual(['feat/refund', 'preprod']);
    expect(history.track('shop', 'preprod')).toHaveLength(1);
  });
});
