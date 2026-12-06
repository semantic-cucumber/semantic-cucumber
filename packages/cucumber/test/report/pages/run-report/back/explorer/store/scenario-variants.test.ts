import { describe, expect, it } from 'vitest';
import { referenceOf, scenarioAsWay, scenarioOnStack } from '../../../../../../../src/report/pages/run-report/back/explorer/store/scenario-variants';

const placeOrder = {
  key: 'orders/place.feature:12|Place an order',
  feature: 'features/orders/place.feature',
  scenario: 'Place an order',
  journey: ['/cart'],
  ways: [{ way: 'quick buy', journey: ['/product', '/receipt'] }],
};

describe('a scenario as one of its ways of doing ran it', () => {
  it('is filed under its own run key, named after its way, with the journey of that way', () => {
    const variant = scenarioAsWay(placeOrder, 'quick buy');

    expect([variant.key, variant.scenario, variant.journey]).toEqual([
      'orders/place.feature:12|Place an order · via quick buy',
      'Place an order · via quick buy',
      ['/product', '/receipt'],
    ]);
  });

  it('is the scenario itself for the way written in it, and its reference is the scenario it varies', () => {
    expect(scenarioAsWay(placeOrder, '')).toBe(placeOrder);
    expect(referenceOf(scenarioAsWay(placeOrder, 'quick buy'))).toBe(placeOrder);
  });
});

describe('a scenario as it went on one stack of a run on several stacks', () => {
  const stacks = ['postgres', 'mysql'];

  it('is filed under its own run key, named after its stack', () => {
    const onMysql = scenarioOnStack(placeOrder, 'mysql', stacks);

    expect([onMysql.key, onMysql.scenario, referenceOf(onMysql)]).toEqual([
      'orders/place.feature:12|Place an order · on mysql',
      'Place an order · on mysql',
      placeOrder,
    ]);
  });

  it('is the scenario itself on the first stack, the reference, and in a run on one stack', () => {
    expect([scenarioOnStack(placeOrder, 'postgres', stacks), scenarioOnStack(placeOrder, 'mysql', undefined)]).toEqual([placeOrder, placeOrder]);
  });
});
