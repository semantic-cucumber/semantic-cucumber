import { describe, expect, it } from 'vitest';
import { ScenarioObservationState } from '../../../src/runtime/observation/scenario-observation-state';

const scenario = { feature: 'catalog/reviews.feature', scenario: 'A review cannot be posted before a rating is chosen', line: 44 };

describe('the rank of the step a scenario plays', () => {
  it('follows the steps that ended, from zero', () => {
    const state = new ScenarioObservationState();
    state.begin(scenario, 3, false);
    const first = state.stepRank;
    state.stepEnded();
    state.stepEnded();

    expect([first, state.stepRank]).toEqual([0, 2]);
  });

  it('starts again from zero at the next scenario, whatever the one before left', () => {
    const state = new ScenarioObservationState();
    state.begin(scenario, 3, false);
    state.stepEnded();
    state.begin(scenario, 3, false);

    expect(state.stepRank).toBe(0);
  });
});
