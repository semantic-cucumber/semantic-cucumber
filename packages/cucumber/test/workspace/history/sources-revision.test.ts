import { describe, expect, it } from 'vitest';
import type { GitRun } from '../../../src/workspace/history/git-run';
import { sourcesRevisionOf, sourcesUnchangedSince } from '../../../src/workspace/history/sources-revision';

const gitAnswering = (answers: Readonly<Record<string, string | null>>, asked: string[][] = []): GitRun => (args) => {
  asked.push([...args]);
  return answers[args[0] ?? ''] ?? null;
};

describe('the revision of the sources a run read', () => {
  it('is the commit checked out, and clean when git sees no change in the sources named', () => {
    const asked: string[][] = [];

    expect(sourcesRevisionOf(gitAnswering({ 'rev-parse': 'abc123\n', status: '' }, asked), ['/p/test/integration', '/p/semantic-cucumber.json'])).toMatchObject({ commit: 'abc123', dirty: false });
    expect(asked).toContainEqual(['status', '--porcelain', '--', '/p/test/integration', '/p/semantic-cucumber.json']);
  });

  it('is not clean when one of those sources is changed, added or removed', () => {
    expect(sourcesRevisionOf(gitAnswering({ 'rev-parse': 'abc123', status: ' M test/integration/features/a.feature\n' }), ['/p'])).toMatchObject({ commit: 'abc123', dirty: true });
  });

  it('is not clean when git could not tell', () => {
    expect(sourcesRevisionOf(gitAnswering({ 'rev-parse': 'abc123', status: null }), ['/p'])).toMatchObject({ commit: 'abc123', dirty: true });
  });

  it('names the branch checked out, or the one the CI built, which git does not see', () => {
    const onABranch: GitRun = (args) => (args.join(' ') === 'rev-parse --abbrev-ref HEAD' ? 'feat/refund' : args[0] === 'log' ? 'Refund an order' : args[0] === 'rev-parse' ? 'abc123' : '');
    const detached: GitRun = (args) => (args.join(' ') === 'rev-parse --abbrev-ref HEAD' ? 'HEAD' : onABranch(args));

    expect(sourcesRevisionOf(onABranch, ['/p'], {})).toEqual({ commit: 'abc123', branch: 'feat/refund', subject: 'Refund an order', dirty: false });
    expect(sourcesRevisionOf(detached, ['/p'], { CI: 'true', CI_COMMIT_REF_NAME: 'main' })?.branch).toBe('main');
    expect(sourcesRevisionOf(detached, ['/p'], {})?.branch).toBeNull();
  });

  // Asked at each page shown: in a large repository, the state of every other file takes seconds.
  it('asks git the state of its own sources alone', () => {
    const asked: string[][] = [];

    sourcesRevisionOf(gitAnswering({ 'rev-parse': 'abc123', status: '' }, asked), ['/p/test']);

    expect(asked.filter(([command]) => command === 'status')).toEqual([['status', '--porcelain', '--', '/p/test']]);
  });

  it('is unknown outside a repository', () => {
    expect(sourcesRevisionOf(gitAnswering({}), ['/p'])).toBeUndefined();
  });
});

describe('whether the sources are as the run read them', () => {
  it('are when the commit is the same and neither the run nor now saw a change in them', () => {
    expect(sourcesUnchangedSince({ commit: 'abc', branch: 'main', dirty: false }, { commit: 'abc', branch: 'main', dirty: false })).toBe(true);
  });

  it('cannot be told so on another commit, nor when the run or now saw a change', () => {
    expect(sourcesUnchangedSince({ commit: 'abc', branch: 'main', dirty: false }, { commit: 'def', branch: 'main', dirty: false })).toBe(false);
    expect(sourcesUnchangedSince({ commit: 'abc', branch: 'main', dirty: true }, { commit: 'abc', branch: 'main', dirty: false })).toBe(false);
    expect(sourcesUnchangedSince({ commit: 'abc', branch: 'main', dirty: false }, { commit: 'abc', branch: 'main', dirty: true })).toBe(false);
  });

  it('cannot be told so without git, then or now', () => {
    expect(sourcesUnchangedSince(undefined, { commit: 'abc', branch: 'main', dirty: false })).toBe(false);
    expect(sourcesUnchangedSince({ commit: 'abc', branch: 'main', dirty: false }, undefined)).toBe(false);
  });
});
