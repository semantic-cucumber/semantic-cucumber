import { describe, expect, it } from 'vitest';

import { testGapReasonsOf } from '../../../../../src/model/judgements/project/migration/test-gap-reasons';

describe('the reasons to fill the holes of a suite', () => {
  it('come from the gravest, each in its own unit and never added up', () => {
    expect(testGapReasonsOf([{ gaps: ['db:orders', 'bus:orders'] }], { uncalledMock: 4, missedOutage: 1, unmockedQuery: 3, classicThen: 9 })).toEqual([
      { kind: 'holes', count: 2 },
      { kind: 'unmockedQuery', count: 3 },
      { kind: 'missedOutage', count: 1 },
      { kind: 'uncalledMock', count: 4 },
    ]);
  });

  it('leave out what counts nothing', () => {
    expect(testGapReasonsOf([], { uncalledMock: 1, missedOutage: 0 })).toEqual([{ kind: 'uncalledMock', count: 1 }]);
    expect(testGapReasonsOf([], undefined)).toEqual([]);
  });
});
