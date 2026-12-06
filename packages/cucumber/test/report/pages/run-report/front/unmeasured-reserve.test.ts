import { describe, expect, it } from 'vitest';
import { unmeasuredReserveOf } from '../../../../../src/report/pages/run-report/front/unmeasured-reserve';

describe('the reserve on the scenarios whose gestures the run did not record', () => {
  it('says how many they are', () => {
    expect(unmeasuredReserveOf({ unmeasuredScenarios: 39 })).toEqual({ key: 'front.actions.unmeasured', params: { count: 39 } });
  });

  it('is silent when every scenario was recorded, and on a back, which measures no gesture', () => {
    expect([unmeasuredReserveOf({ unmeasuredScenarios: 0 }), unmeasuredReserveOf(null), unmeasuredReserveOf(undefined)]).toEqual([null, null, null]);
  });
});
