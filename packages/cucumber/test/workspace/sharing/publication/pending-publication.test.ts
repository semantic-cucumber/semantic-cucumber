import fs from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { pendingPublication } from '../../../../src/workspace/sharing/publication/pending-publication';
import { snapshot } from '../../history/history-fixtures';
import { scratch, storeWith } from '../hub-fixtures';

let root: string;

beforeEach(() => {
  root = scratch();
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

// storeWith dates its snapshots on the first days of October, one a day.
const published = { at: new Date('2026-10-05T00:00:00Z'), build: 'b1' };

describe('what is left to publish to a repository', () => {
  it('is everything before a first publication, and nothing for a machine that has no results of these projects', () => {
    expect(pendingPublication(storeWith(root, 'api', ['a1']), ['api'], {}, 'b1')).toBe('first');
    expect(pendingPublication(storeWith(root, 'api', ['a1']), ['catalog'], {}, 'b1')).toBeUndefined();
  });

  it('is nothing when no run came since and the same build renders the pages', () => {
    expect(pendingPublication(storeWith(root, 'api', ['a1', 'a2']), ['api'], published, 'b1')).toBeUndefined();
  });

  it('is a run of a clean tree since, before anything else', () => {
    const store = storeWith(root, 'api', ['a1']);
    store.history.record('api', snapshot({ at: '2026-10-06T10:00:00.000Z' }, { commit: 'a2', branch: 'main' }));

    expect(pendingPublication(store, ['api'], published, 'b2')).toBe('run');
  });

  it('is the pages again when another build renders them, or when the last publication did not say its build', () => {
    const store = storeWith(root, 'api', ['a1']);

    expect(pendingPublication(store, ['api'], published, 'b2')).toBe('library');
    expect(pendingPublication(store, ['api'], { at: published.at }, 'b1')).toBe('library');
  });

  it('is nothing for another build when the last publication sent no pages', () => {
    expect(pendingPublication(storeWith(root, 'api', ['a1']), ['api'], { ...published, pages: false }, 'b2')).toBeUndefined();
  });

  it('is to commit first when only runs of a modified tree came since', () => {
    const store = storeWith(root, 'api', ['a1']);
    store.history.record('api', snapshot({ at: '2026-10-06T10:00:00.000Z' }, { commit: 'a1', branch: 'main', dirty: true }));

    expect(pendingPublication(store, ['api'], published, 'b1')).toBe('modified');
  });
});
