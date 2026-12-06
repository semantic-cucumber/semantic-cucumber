import { describe, expect, it } from 'vitest';
import { readScenarioScopes, readScope, scopeRelationOf } from '../../../../../src/model/judgements/project/cases/scope-reading';
import type { ScenarioRun } from '../../../../../src/model/facts/run/execution';

const act = (actorScopes: string[], ...targets: [string, string[]][]) => ({
  actor: 'customer',
  actorScopes,
  targets: targets.map(([resource, scopes]) => ({ resource, scopes })),
});

describe('the relation of an act to the declared scopes', () => {
  it('is in scope when one scope of the resource is one of the actor', () => {
    expect(scopeRelationOf([act(['order-1', 'order-2'], ['h', ['order-2']])])).toEqual({ kind: 'inScope' });
  });

  // Moving a product to an order one does not own is a leak, even from an order one does.
  it('is out of scope as soon as one targeted resource is out of reach', () => {
    expect(scopeRelationOf([act(['order-1'], ['from', ['order-1']], ['to', ['order-9']])])).toEqual({ kind: 'outOfScope', resource: 'to' });
  });

  it('cannot judge an actor without scope, nor a resource nothing places', () => {
    expect(scopeRelationOf([act([], ['h', ['order-1']])])).toEqual({ kind: 'unjudged', resource: 'h', cause: 'actorWithoutScope' });
    expect(scopeRelationOf([act(['order-1'], ['h', []])])).toEqual({ kind: 'unjudged', resource: 'h', cause: 'resourceWithoutScope' });
  });

  it('has nothing to judge without a targeted resource', () => {
    expect(scopeRelationOf([])).toBeUndefined();
  });
});

describe('what an outcome says against the scope', () => {
  it('reads each line of the table', () => {
    expect(readScope({ kind: 'inScope' }, ['200'], 'allowed')).toBe('nominal');
    expect(readScope({ kind: 'inScope' }, ['403'], 'allowed')).toBeUndefined();
    expect(readScope({ kind: 'inScope' }, ['404'], 'allowed')).toBeUndefined();
    expect(readScope({ kind: 'outOfScope', resource: 'h' }, ['403'], 'allowed')).toBe('forbiddenCovered');
    expect(readScope({ kind: 'outOfScope', resource: 'h' }, ['204'], 'possibleLeak')).toBe('possibleLeak');
    expect(readScope({ kind: 'outOfScope', resource: 'h' }, ['200'], 'possibleLeak')).toBe('possibleLeak');
    expect(readScope({ kind: 'outOfScope', resource: 'h' }, ['204'], 'neutralised')).toBe('isolated');
    expect(readScope({ kind: 'outOfScope', resource: 'h' }, ['204'], 'unmeasured')).toBe('effectUnmeasured');
    expect(readScope({ kind: 'unjudged', resource: 'h', cause: 'actorWithoutScope' }, ['200'], 'allowed')).toBe('unjudgedSuccess');
    expect(readScope({ kind: 'unjudged', resource: 'h', cause: 'actorWithoutScope' }, ['403'], 'allowed')).toBeUndefined();
  });
});

// A phrase played by its former body tells the library nothing: a ResourceInScope there places no scope, though the
// When, semantic, still records the resource it targets.
describe('the scope of a scenario that played a former body', () => {
  const approving = (gherkin: readonly { readonly legacy?: true }[]) => ({
    feature: 'features/orders/refund.feature',
    scenario: 'Support refunds an order',
    key: 'orders/refund.feature:3|Support refunds an order',
    actions: ['Refund an order'],
    outcomes: ['200'],
    gherkin,
  });
  const runsOf = () => [{ status: 'passed', durationMs: 1, scopedActs: [act(['shop-1'], ['o-1', []])] }] as unknown as ScenarioRun[];

  it('is not judged: what its former bodies declared never reached the library', () => {
    expect(readScenarioScopes([approving([{ legacy: true }, {}])], runsOf, () => false).size).toBe(0);
  });

  it('is judged when every phrase played its semantic body, a resource nothing places said so', () => {
    expect([...readScenarioScopes([approving([{}, {}])], runsOf, () => false).values()].map((scope) => scope.relation)).toEqual([
      { kind: 'unjudged', resource: 'o-1', cause: 'resourceWithoutScope' },
    ]);
  });
});
