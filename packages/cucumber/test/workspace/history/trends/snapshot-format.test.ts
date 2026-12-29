import { describe, expect, it } from 'vitest';
import { snapshotIn } from '../../../../src/workspace/history/trends/snapshot-format';

/** A line as version 0.1.2 writes it. */
const LINE_OF_0_1_2 = {
  version: 1,
  at: '2026-12-18T09:00:00.000Z',
  revision: { commit: 'a1', branch: 'main', subject: 'Cancel an order', dirty: false },
  stack: 'postgres + rabbit',
  stackTags: '@narrow',
  source: { kind: 'ci', name: 'tests' },
  origin: 'run',
  library: '0.1.2',
  measures: { scenarios: 2, cases: { covered: 1, total: 3 }, semanticPercent: 50 },
  domains: [{ domain: 'ordering', scenarios: 2 }],
  actions: [{ name: 'Cancel an order', domain: 'ordering', expected: ['nominal'], covered: ['nominal'] }],
  coveredRoutes: ['DELETE /orders/{id}'],
  run: { passed: 2, failed: 0, total: 2, durationMs: 1200 },
};

describe('a line of a history written by a published version', () => {
  it('reads with the names of today, everything it measured kept', () => {
    expect(snapshotIn(LINE_OF_0_1_2)).toEqual({
      format: 2,
      at: '2026-12-18T09:00:00.000Z',
      revision: { commit: 'a1', branch: 'main', subject: 'Cancel an order', dirty: false },
      played: { stack: 'postgres + rabbit', tags: '@narrow' },
      measuredBy: { kind: 'ci', id: 'tests' },
      origin: 'run',
      libraryVersion: '0.1.2',
      measures: { scenarios: 2, cases: { covered: 1, total: 3 }, semanticPercent: 50 },
      domains: [{ domain: 'ordering', scenarios: 2 }],
      useCases: [{ name: 'Cancel an order', domain: 'ordering', expected: ['nominal'], covered: ['nominal'] }],
      coveredRoutes: ['DELETE /orders/{id}'],
      run: { passed: 2, failed: 0, total: 2, durationMs: 1200 },
    });
  });

  it('says no version of the library, nor tags, where the line said none', () => {
    const { library: _library, stackTags: _stackTags, ...older } = LINE_OF_0_1_2;

    const read = snapshotIn(older);

    expect(read).not.toHaveProperty('libraryVersion');
    expect(read?.played).toEqual({ stack: 'postgres + rabbit' });
  });

  it('is not read when a later version wrote it, or when it bears no number', () => {
    expect([snapshotIn({ ...LINE_OF_0_1_2, version: undefined, format: 3 }), snapshotIn({ at: '2026-12-18T09:00:00.000Z' }), snapshotIn(null)]).toEqual([undefined, undefined, undefined]);
  });
});
