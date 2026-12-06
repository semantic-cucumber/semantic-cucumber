import { describe, expect, it } from 'vitest';
import type { StepDeclaration } from '../../../../../../src/analysis/declarations/step-declarations';
import type { SystemSite } from '../../../../../../src/analysis/declarations/system-sites';
import { representativesOf, writingFamilyOf, type WritingFamily } from './round-trip-families';

const SYSTEMS = [
  { variable: 'ordersDb', kind: 'SqlDatabase', parts: ['tables.orders'], file: 'semantics/systems/orders.db.ts', line: 0 },
  { variable: 'inventory', kind: 'ExternalAPI', operations: ['reserveStock'], file: 'semantics/systems/inventory.ts', line: 0 },
] as unknown as SystemSite[];
const ACTOR_TYPES = ['customer', 'visitor'];
const NO_ARGUMENT = { table: false, docString: false };
const declared = (fields: Partial<StepDeclaration>) => ({ role: 'context', source: '', file: 'steps/orders.steps.ts', line: 1, ...fields }) as StepDeclaration;

describe('the way a definition is written, as the analysis reads it', () => {
  it('names the family after the builder and the kind of what its body applies in or checks', () => {
    const state = declared({ pattern: '{customer} has an order {orderId:string}', operation: 'State', facets: ['ordersDb', 'inventory.reserveStock'] });
    const fact = declared({ pattern: 'no order is recorded', role: 'outcome', operation: 'Fact', checks: [{ verb: 'unchangedIn', observes: 'ordersDb.tables.orders' }] as StepDeclaration['checks'] });

    expect(writingFamilyOf(state, SYSTEMS, ACTOR_TYPES, NO_ARGUMENT).family).toBe('State · applyIn ExternalAPI operation · applyIn SqlDatabase');
    expect(writingFamilyOf(fact, SYSTEMS, ACTOR_TYPES, NO_ARGUMENT).family).toBe('Fact · unchangedIn SqlDatabase');
  });

  it('tells a use case performed by a way from one performed alone, and a When that acts on the screen itself', () => {
    const by = declared({ pattern: '{actor} orders', operation: 'ActorPerforms', performs: 'placeOrder', performsTrigger: { kind: 'named', name: 'byForm' } });
    const onScreen = declared({ pattern: '{actor} opens the cart', operation: 'ActorPerforms' });

    expect(writingFamilyOf(by, SYSTEMS, ACTOR_TYPES, NO_ARGUMENT).family).toBe('ActorPerforms · performs by');
    expect(writingFamilyOf(onScreen, SYSTEMS, ACTOR_TYPES, NO_ARGUMENT).family).toBe('ActorPerforms · acts on the screen');
  });

  it('reads in the phrase who acts, its values, a table it names, and what the step carries under it', () => {
    const state = declared({ pattern: '(the ){customer} has {quantity:int} order(s) {orderId:string} of {sku}', operation: 'State', facets: ['ordersDb'] });

    expect(writingFamilyOf(state, SYSTEMS, ACTOR_TYPES, { table: true, docString: false }).traits).toEqual([
      '{type of actor}',
      'quoted value',
      'number',
      'type of the suite',
      'optional or alternative text',
      'names a table',
      'data table',
    ]);
  });

  it('tells the slot of any actor from an actor named in clear', () => {
    expect(writingFamilyOf(declared({ pattern: '{actor} is not signed in', operation: 'ActorSignedOut' }), SYSTEMS, ACTOR_TYPES, NO_ARGUMENT).traits).toEqual(['{actor}']);
    expect(writingFamilyOf(declared({ pattern: 'the customer has no network', operation: 'BrowserIs' }), SYSTEMS, ACTOR_TYPES, NO_ARGUMENT).traits).toEqual(['actor in clear']);
  });
});

describe('the definitions that stand for the others', () => {
  const candidate = (family: string, traits: string[], pattern: string) => ({ writing: { family, traits } as WritingFamily, pattern });

  it('keeps one definition per family, the shortest, then one more for each trait it does not show', () => {
    const shortest = candidate('Fact · sent MessageBus', ['quoted value'], 'it is sent {id:string}');
    const longer = candidate('Fact · sent MessageBus', ['quoted value'], 'it is sent again under {id:string}');
    const withNumber = candidate('Fact · sent MessageBus', ['quoted value', 'number'], 'it is sent {count:int} times as {id:string}');
    const other = candidate('State · applyIn SqlDatabase', [], 'orders are empty');

    expect(representativesOf([longer, withNumber, shortest, other])).toEqual([shortest, withNumber, other]);
  });
});
