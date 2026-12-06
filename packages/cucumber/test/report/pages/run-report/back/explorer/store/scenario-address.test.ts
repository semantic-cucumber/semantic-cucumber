import { describe, expect, it } from 'vitest';
import { scenarioAddressOf, scenarioAt } from '../../../../../../../src/report/pages/run-report/back/explorer/store/scenario-address';

const placed = (key: string) => ({ key, feature: 'features/orders/place.feature', scenario: 'Place an order' });

describe('the address of a scenario', () => {
  it("is its file's folder, its file and its line, as its run key says them", () => {
    expect(scenarioAddressOf(placed('orders/place.feature:12|Place an order'))).toBe('orders/place.feature:12');
  });

  it('finds the scenario of its address, a longer path read from its end', () => {
    const scenarios = [placed('orders/place.feature:12|Place an order'), placed('billing/place.feature:12|Bill an order')];

    expect(scenarioAt(scenarios, 'features/billing/place.feature:12')).toBe(scenarios[1]);
  });

  it('finds the scenario of an address written before the folder entered the key, when one scenario has that file', () => {
    const scenarios = [placed('orders/place.feature:12|Place an order'), placed('orders/cancel.feature:4|Cancel an order')];

    expect(scenarioAt(scenarios, 'place.feature:12')).toBe(scenarios[0]);
  });

  it('finds none for an old address two scenarios share, nor for an unknown one', () => {
    const scenarios = [placed('orders/place.feature:12|Place an order'), placed('billing/place.feature:12|Bill an order')];

    expect([scenarioAt(scenarios, 'place.feature:12'), scenarioAt(scenarios, 'orders/ship.feature:3')]).toEqual([undefined, undefined]);
  });
});
