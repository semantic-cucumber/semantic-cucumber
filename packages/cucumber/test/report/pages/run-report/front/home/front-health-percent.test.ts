import { describe, expect, it } from 'vitest';
import { frontGaugesScreenOf, frontHealthOf } from '../../../../../../src/report/pages/run-report/front/home/front-health';
import { coverageTier } from '../../../../../../src/report/pages/run-report/back/home/coverage-tier';

describe('the gauges of a front, near a threshold', () => {
  const none = { covered: 0, total: 0 };
  const noRight = { done: 0, total: 0 };

  it('does not say every scenario green while one of two thousand is red', () => {
    expect(frontHealthOf({ passed: 1999, total: 2000 }, null, none, noRight)[0]).toMatchObject({ percent: 99.9 });
  });

  it('gives the colour of the threshold a gauge reached, not of the one its rounding would reach', () => {
    const [scenarios] = frontGaugesScreenOf(frontHealthOf({ passed: 7997, total: 10000 }, null, none, noRight), coverageTier);

    expect(scenarios).toMatchObject({ percent: 79.9, tier: 'mid' });
  });
});
