import { describe, expect, it } from 'vitest';
import { SCENARIO_BUS_BOUND_MS } from '@semantic-cucumber/system/internal';
import { BUS_SETTLE_BOUND_MS } from '../../../src/runtime/observation/bus-settling';

// The bus contract proves an engine within the bound a run waits: a contract with another bound would prove nothing.
describe('the bound a scenario waits for its buses', () => {
  it('is the one the bus contract proves an engine within', () => {
    expect(BUS_SETTLE_BOUND_MS).toBe(SCENARIO_BUS_BOUND_MS);
  });
});
