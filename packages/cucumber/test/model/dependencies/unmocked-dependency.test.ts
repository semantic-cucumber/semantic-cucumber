import { describe, expect, it } from 'vitest';

import { withUnmockedQueries } from '../../../src/model/dependencies/unmocked-dependency';
import type { ScenarioModel } from '../../../src/model/scenario-model';

describe('a call of the act no mock answered', () => {
  const readProduct = { key: 'catalog:products:readProduct', operation: 'readProduct', description: 'Read a product', kind: 'query' as const };
  const apis = [
    { system: 'catalog:products', view: 'products', variable: 'catalog', family: 'partner', endpoints: [readProduct] },
  ];
  const scenario = (dependencies: ScenarioModel['dependencies']): ScenarioModel => ({ feature: 'f.feature', scenario: 's', line: 1, dependencies }) as unknown as ScenarioModel;
  const called = (operation: string) => ({ unmockedQueries: [{ operation, method: 'GET', path: '/products/mug-old', count: 1, samples: [] }] });
  const resolve = (model: ScenarioModel, runs: Parameters<typeof withUnmockedQueries>[1]) => withUnmockedQueries(model, runs, apis, () => false);

  it('makes the query a dependency of the scenario, read and marked not mocked, named as a phrase would name it', () => {
    expect(resolve(scenario([]), [called(readProduct.key)]).dependencies).toEqual([
      { name: 'catalog.readProduct', system: 'catalog:products', family: 'partner', failing: false, key: readProduct.key, description: 'Read a product', kind: 'query', role: 'read', unmocked: true },
    ]);
  });

  it('adds it once, whatever the number of runs that saw it', () => {
    expect(resolve(scenario([]), [called(readProduct.key), called(readProduct.key)]).dependencies).toHaveLength(1);
  });

  it('leaves a dependency the scenario already names as it is', () => {
    const named = { name: 'catalog.readProduct', system: 'catalog:products', failing: false, key: readProduct.key, kind: 'query' as const };

    expect(resolve(scenario([named]), [called(readProduct.key)]).dependencies).toEqual([named]);
  });

  it('changes nothing without a run, nor for an operation no API declares', () => {
    const model = scenario([]);

    expect(resolve(model, [])).toBe(model);
    expect(resolve(model, [called('ghost:api:read')]).dependencies).toEqual([]);
  });
});
