import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { Backfill, commitsToMeasure, type AnalysedPlace } from '../../../src/workspace/history/backfill';
import { HistoryDirectory } from '../../../src/workspace/history/history-directory';
import type { GitRun } from '../../../src/workspace/history/git-run';
import { frozenModel } from './history-fixtures';

const now = new Date('2026-10-06T20:00:00Z');
const log = [
  'c5\t2026-10-06T18:00:00+02:00\tRefund an order',
  'c4\t2026-10-06T09:00:00+02:00\tCancel an order',
  'c3\t2026-10-04T12:00:00+02:00\tPlace an order',
  'c2\t2026-10-01T12:00:00+02:00\tFirst scenarios',
].join('\n');

describe('the commits a backfill measures', () => {
  const git: GitRun = (args) => (args[0] === 'log' ? log : null);

  it('keeps the last commit of each day, oldest first', () => {
    expect(commitsToMeasure(git, 'main', 30, now, new Set()).map((past) => past.commit)).toEqual(['c2', 'c3', 'c5']);
  });

  it('leaves out the commits already in the history', () => {
    expect(commitsToMeasure(git, 'main', 30, now, new Set(['c3'])).map((past) => past.commit)).toEqual(['c2', 'c5']);
  });

  it("follows the branch's own line, over the days asked", () => {
    const asked: string[][] = [];
    commitsToMeasure((args) => (asked.push([...args]), ''), 'feat/x', 10, now, new Set());

    expect(asked[0]).toEqual(['log', '--first-parent', '--since=2026-09-26T20:00:00.000Z', '--format=%H%x09%cI%x09%s', 'feat/x']);
  });
});

describe('the rebuilding of a past commit', () => {
  const repository = '/work/repo';
  const place: AnalysedPlace = { repository, root: '/work/repo/apps/shop', httpRoutes: '/work/repo/apps/shop/src/routes.ts' };

  function rebuilt(analyse: (at: AnalysedPlace) => ReturnType<typeof frozenModel> | undefined) {
    const commands: string[][] = [];
    const git: GitRun = (args) => {
      commands.push([...args]);
      return '';
    };
    const history = new HistoryDirectory(fs.mkdtempSync(path.join(os.tmpdir(), 'backfill-')));
    const measured = new Backfill(git, history, 'shop', place, analyse, () => ({ kind: 'local', id: 'machine-1' })).measure([{ commit: 'c3', at: '2026-10-04T10:00:00.000Z', subject: 'Place an order' }], 'main');
    return { commands, history, measured };
  }

  it("analyses the commit in a working tree of its own, the user's untouched, then removes it", () => {
    const analysed: AnalysedPlace[] = [];
    const { commands } = rebuilt((at) => (analysed.push(at), frozenModel({ execution: undefined })));
    const tree = commands[0]![3]!;

    expect(commands.map((command) => command.slice(0, 3).join(' '))).toEqual(['worktree add --detach', 'worktree remove --force']);
    expect(commands[0]![4]).toBe('c3');
    expect(analysed).toEqual([{ repository: tree, root: path.join(tree, 'apps/shop'), httpRoutes: path.join(tree, 'apps/shop/src/routes.ts') }]);
    expect(fs.existsSync(tree)).toBe(false);
  });

  it('dates the snapshot by the commit and marks it as the analysis alone, with no run measure', () => {
    const { history, measured } = rebuilt(() => frozenModel({ execution: undefined }));
    const [point] = history.track('shop', 'main');

    expect(history.track('shop', 'main')[0]!.measuredBy).toEqual({ kind: 'local', id: 'machine-1' });
    expect(measured).toEqual([{ commit: { commit: 'c3', at: '2026-10-04T10:00:00.000Z', subject: 'Place an order' }, kept: true }]);
    expect(point).toMatchObject({ at: '2026-10-04T10:00:00.000Z', origin: 'analysis', revision: { commit: 'c3', branch: 'main', subject: 'Place an order', dirty: false } });
    expect(point?.run).toBeUndefined();
  });

  it('keeps nothing of a commit with nothing to analyse, as one before the suite', () => {
    const { history, measured } = rebuilt(() => undefined);

    expect(measured[0]?.kept).toBe(false);
    expect(history.track('shop', 'main')).toEqual([]);
  });
});
