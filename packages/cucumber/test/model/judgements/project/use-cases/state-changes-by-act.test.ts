import { describe, expect, it } from 'vitest';
import type { SystemFamily } from '../../../../../src/analysis/declarations/families';
import { buildStateChangesByAct, keepsStateChangeOn } from '../../../../../src/model/judgements/project/use-cases/state-changes-by-act';
import type { ScenarioModel, StateEffect } from '../../../../../src/model/scenario-model';
import { scenarioKey } from '../../../../../src/vocabulary/scenario-identity';

const model = (over: Partial<ScenarioModel>): ScenarioModel => ({
  feature: 'F',
  scenario: 'S',
  line: 1,
  actors: [],
  actions: [],
  outcomes: [],
  entities: [],
  actorSettings: [],
  resourceScope: [],
  resourceScopeExplicit: false,
  writes: [],
  dependencies: [],
  ...over,
  key: over.key ?? scenarioKey(over.feature ?? 'F', over.line ?? 1, over.scenario ?? 'S'),
});
const state = (system: string, label: string, family: string): StateEffect => ({ system, label, family, icon: '', key: `${system}.${label}` });
const family = (system: string, kind: string): SystemFamily => ({ variable: system, system, family: kind, label: kind, icon: '', outbound: false }) as SystemFamily;
const FAMILIES = [family('db:catalog', 'database'), family('storage:shop', 'storage'), family('dom:layout', 'ui')];
const keeps = keepsStateChangeOn(FAMILIES);
const productsCreated = state('db:catalog', 'products.created', 'database');
const BACK = { front: false };

describe('the changes of state a use case checks', () => {
  it('are attributed to the act of a scenario that has only one', () => {
    expect(buildStateChangesByAct([model({ actions: ['Create a product'], stateChanges: [productsCreated] })], BACK, keeps)).toEqual(new Map([['Create a product', [productsCreated]]]));
  });

  it('are listed once, however many scenarios of the use case check them', () => {
    const models = [model({ actions: ['Create a product'], stateChanges: [productsCreated] }), model({ line: 9, actions: ['Create a product'], stateChanges: [productsCreated] })];

    expect(buildStateChangesByAct(models, BACK, keeps).get('Create a product')).toEqual([productsCreated]);
  });

  it('are attributed to no use case when the scenario plays several acts, or none', () => {
    const models = [model({ actions: ['Create a product', 'Review a product'], stateChanges: [productsCreated] }), model({ line: 9, actions: [], stateChanges: [productsCreated] })];

    expect(buildStateChangesByAct(models, BACK, keeps).size).toBe(0);
  });
});

describe('the changes of state kept for a use case', () => {
  it('keep a state of a system the project declares, a storage of the browser among them', () => {
    expect([keeps(productsCreated), keeps(state('storage:shop', 'cart', 'storage'))]).toEqual([true, true]);
  });

  it('leave out a state of a system the project does not declare, as a response no system answers for', () => {
    expect(keeps(state('lastResponse', 'the response status is', 'partner'))).toBe(false);
  });

  it('leave out what a page shows, the result of the act rather than a side effect', () => {
    expect(keeps(state('dom:layout', 'toasts', 'ui'))).toBe(false);
  });
});
