import { describe, expect, it } from 'vitest';
import type { GitRun } from '../../../src/workspace/history/git-run';
import { forkOf } from '../../../src/workspace/history/track-fork';

const repository = (answers: Record<string, string>): GitRun => (args) => answers[args.join(' ')] ?? null;

describe('when a branch left main', () => {
  it('is the date of their merge base', () => {
    const git = repository({
      'rev-parse --verify --quiet refs/heads/feat/x': 'b1\n',
      'rev-parse --verify --quiet refs/heads/main': 'm1\n',
      'merge-base refs/heads/main refs/heads/feat/x': 'base\n',
      'show -s --format=%cI base': '2026-09-25T22:17:50+02:00\n',
    });

    expect(forkOf(git, 'feat/x', 'main')).toBe('2026-09-25T20:17:50.000Z');
  });

  it('reads a branch only fetched from origin', () => {
    const git = repository({
      'rev-parse --verify --quiet refs/remotes/origin/feat/x': 'b1\n',
      'rev-parse --verify --quiet refs/remotes/origin/main': 'm1\n',
      'merge-base refs/remotes/origin/main refs/remotes/origin/feat/x': 'base\n',
      'show -s --format=%cI base': '2026-09-25T20:00:00Z\n',
    });

    expect(forkOf(git, 'feat/x', 'main')).toBe('2026-09-25T20:00:00.000Z');
  });

  it('is unknown for a track that is no branch here, as a CI names preprod', () => {
    expect(forkOf(repository({ 'rev-parse --verify --quiet refs/heads/main': 'm1\n' }), 'preprod', 'main')).toBeUndefined();
  });
});
