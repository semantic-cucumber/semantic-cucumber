import { describe, expect, it } from 'vitest';
import { statusesSaid } from '../../../../src/model/facts/run/run-statuses';

describe('the statuses a last run names beside its passed and failed scenarios', () => {
  it('names each status by itself, only those some scenario ended on, the gravest first', () => {
    expect(statusesSaid({ passed: 3, failed: 0, other: 2, unfinished: 1, byStatus: { skipped: 1, ambiguous: 1, undefined: 1 }, total: 6 })).toEqual([
      { status: 'undefined', count: 1 },
      { status: 'ambiguous', count: 1 },
      { status: 'skipped', count: 1 },
    ]);
  });

  it('names none when every scenario passed or failed', () => {
    expect(statusesSaid({ passed: 3, failed: 1, other: 0, total: 4 })).toEqual([]);
  });

  it('keeps the groups of a model frozen before the statuses were named', () => {
    expect(statusesSaid({ passed: 3, failed: 0, other: 2, unfinished: 1, total: 6 })).toEqual([
      { status: 'undefined', count: 2 },
      { status: 'unfinished', count: 1 },
    ]);
  });
});
