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

    expect(sourcesRevisionOf(gitAnswering({ 'rev-parse': 'abc123\n', status: '' }, asked), ['/p/test/integration', '/p/semantic-cucumber.json'])).toEqual({ commit: 'abc123', clean: true });
    expect(asked).toContainEqual(['status', '--porcelain', '--', '/p/test/integration', '/p/semantic-cucumber.json']);
  });

  it('is not clean when one of those sources is changed, added or removed', () => {
    expect(sourcesRevisionOf(gitAnswering({ 'rev-parse': 'abc123', status: ' M test/integration/features/a.feature\n' }), ['/p'])).toEqual({ commit: 'abc123', clean: false });
  });

  it('is not clean when git could not tell', () => {
    expect(sourcesRevisionOf(gitAnswering({ 'rev-parse': 'abc123', status: null }), ['/p'])).toEqual({ commit: 'abc123', clean: false });
  });

  it('is unknown outside a repository', () => {
    expect(sourcesRevisionOf(gitAnswering({}), ['/p'])).toBeUndefined();
  });
});

describe('whether the sources are as the run read them', () => {
  it('are when the commit is the same and neither the run nor now saw a change in them', () => {
    expect(sourcesUnchangedSince({ commit: 'abc', clean: true }, { commit: 'abc', clean: true })).toBe(true);
  });

  it('cannot be told so on another commit, nor when the run or now saw a change', () => {
    expect(sourcesUnchangedSince({ commit: 'abc', clean: true }, { commit: 'def', clean: true })).toBe(false);
    expect(sourcesUnchangedSince({ commit: 'abc', clean: false }, { commit: 'abc', clean: true })).toBe(false);
    expect(sourcesUnchangedSince({ commit: 'abc', clean: true }, { commit: 'abc', clean: false })).toBe(false);
  });

  it('cannot be told so without git, then or now', () => {
    expect(sourcesUnchangedSince(undefined, { commit: 'abc', clean: true })).toBe(false);
    expect(sourcesUnchangedSince({ commit: 'abc', clean: true }, undefined)).toBe(false);
  });
});
