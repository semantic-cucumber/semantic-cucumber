import { describe, expect, it } from 'vitest';
import { numberIn, readFormat, type PersistedFormat } from '../../../src/support/files/persisted-format';

/** Three versions of a basket: format 2 counts its articles, format 3 says whether a discount was looked at. */
const BASKET: PersistedFormat = {
  current: 3,
  numberOf: (content) => numberIn(content, 'format'),
  steps: {
    1: (content) => ({ ...(content as object), count: (content as { articles: unknown[] }).articles.length }),
    2: (content) => ({ ...(content as object), discount: 'notMeasured' }),
  },
};

describe('a content read by a later version than the one that wrote it', () => {
  it('goes through each step, and keeps what wrote it', () => {
    const written = { format: 1, libraryVersion: '0.1.2', articles: ['mug', 'tee'] };

    expect(readFormat(written, BASKET)).toEqual({
      kind: 'read',
      content: { format: 1, libraryVersion: '0.1.2', articles: ['mug', 'tee'], count: 2, discount: 'notMeasured' },
      writtenBy: { format: 1, libraryVersion: '0.1.2' },
    });
    expect(written).toEqual({ format: 1, libraryVersion: '0.1.2', articles: ['mug', 'tee'] });
  });

  it('is not read when a step of its way was given up', () => {
    expect(readFormat({ format: 1 }, { ...BASKET, steps: { 2: BASKET.steps![2]! } })).toEqual({ kind: 'older', format: 1 });
  });
});

describe('a content this version cannot place', () => {
  it('is newer, or bears no number', () => {
    expect(readFormat({ format: 4 }, BASKET)).toEqual({ kind: 'newer', format: 4 });
    expect(readFormat({ format: 'three' }, BASKET)).toEqual({ kind: 'unnumbered' });
    expect(readFormat(null, BASKET)).toEqual({ kind: 'unnumbered' });
  });
});
