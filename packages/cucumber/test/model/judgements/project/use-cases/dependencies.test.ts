import { describe, expect, it } from 'vitest';
import { dependenciesOfTheUseCase, isAttributedToTheUseCase, owesAnOutage, systemsOfUnverifiedOrigin } from '../../../../../src/model/judgements/project/use-cases/dependencies';
import type { ScenarioModel } from '../../../../../src/model/scenario-model';
import type { ScenarioRun } from '../../../../../src/model/facts/run/execution';

type Dependency = ScenarioModel['dependencies'][number];

const reserve: Dependency = { name: 'inventory.reserve', system: 'inventory', failing: false, family: 'partner', key: 'inventory:reserve' } as Dependency;
const release: Dependency = { name: 'inventory.release', system: 'inventory', failing: false, family: 'partner', key: 'inventory:release' } as Dependency;
const reserveDown: Dependency = { ...reserve, failing: true } as Dependency;
const ordersTable: Dependency = { name: 'orders.find', system: 'orders-db', failing: false, family: 'database', key: 'orders-db:find' } as Dependency;
const unresolved: Dependency = { name: 'inventory.unknown', system: 'inventory', failing: false, family: 'partner' } as Dependency;

const theEvent = { text: 'the payment of the order is received', role: 'action', semantic: true, operation: 'MessageReceived' };
const aGesture = { text: 'the customer opens the order', role: 'action', semantic: true };
const checking = (...keys: string[]) => ({ text: 'the stock is reserved', role: 'outcome', semantic: true, systems: keys.map((key) => ({ key })) });
const checkingAbsence = (key: string) => ({ text: 'nothing is reserved', role: 'outcome', semantic: true, systems: [{ key, absent: true }] });

function reaction(gherkin: readonly object[], ...dependencies: Dependency[]): ScenarioModel {
  return { ...scenario(...dependencies), actors: [], gherkin } as unknown as ScenarioModel;
}

function scenario(...dependencies: Dependency[]): ScenarioModel {
  return { key: 'place-an-order', feature: 'features/orders/place.feature', scenario: 'Place an order', actors: ['customer'], actions: ['Place an order'], dependencies } as unknown as ScenarioModel;
}

function run(overrides: Partial<ScenarioRun>): ScenarioRun {
  return { feature: 'features/orders/place.feature', scenario: 'Place an order', status: 'passed', ...overrides } as ScenarioRun;
}

const called = (...operations: string[]) => operations.map((operation) => ({ operation, count: 1 }));
const actCalled = (...operations: string[]) => run({ outboundCalls: called(...operations) });

const names = (dependencies: readonly Dependency[]) => dependencies.map((dependency) => dependency.name);
const ofTheAct = (model: ScenarioModel, runs: readonly ScenarioRun[]) => names(dependenciesOfTheUseCase(model, runs, { triggered: false }));
const ofTheReaction = (model: ScenarioModel, runs: readonly ScenarioRun[]) => names(dependenciesOfTheUseCase(model, runs, { triggered: true }));

describe('the dependencies of the use case a scenario plays', () => {
  it('are the operations of its partners the act called, by the journal of the act', () => {
    expect(ofTheAct(scenario(reserve, release), [actCalled('inventory:reserve')])).toEqual(['inventory.reserve']);
  });

  it('leave out an operation the journal lists with no call', () => {
    expect(ofTheAct(scenario(reserve), [run({ outboundCalls: [{ operation: 'inventory:reserve', count: 0 }] })])).toEqual([]);
  });

  it('keep an operation one run of several called', () => {
    expect(ofTheAct(scenario(release), [actCalled(), actCalled('inventory:release')])).toEqual(['inventory.release']);
  });

  it('are presumed, every posed operation kept, when no run journaled the calls of the act', () => {
    expect(ofTheAct(scenario(reserve, release), [])).toEqual(['inventory.reserve', 'inventory.release']);
    expect(ofTheAct(scenario(reserve, release), [run({ uncalledStubs: ['inventory:release'] })])).toEqual(['inventory.reserve', 'inventory.release']);
  });

  it('keep a failing operation the act never called, its outage being what the scenario tests, met too late to be journaled', () => {
    expect(ofTheAct(scenario(reserveDown), [actCalled()])).toEqual(['inventory.reserve']);
  });

  it('keep an operation whose call no journal measures', () => {
    expect(ofTheAct(scenario(ordersTable), [actCalled()])).toEqual(['orders.find']);
  });

  it('presume an operation the analysis left unresolved when no resolved sibling of its system tells, its system perhaps a variable', () => {
    expect(ofTheAct(scenario(unresolved), [actCalled('payments:charge')])).toEqual(['inventory.unknown']);
  });

  it('are presumed when one run of the scenario journaled no call of its act', () => {
    expect(ofTheAct(scenario(reserve), [actCalled(), run({})])).toEqual(['inventory.reserve']);
  });

  it('judge a mail provider on the journal, its operations served by the mocks like a partner', () => {
    const welcome = { name: 'mail.welcome', system: 'mail', failing: false, family: 'mail', key: 'mail:welcome' } as Dependency;

    expect(ofTheAct(scenario(welcome), [actCalled()])).toEqual([]);
    expect(ofTheAct(scenario(welcome), [actCalled('mail:welcome')])).toEqual(['mail.welcome']);
  });

  it('judge an operation the analysis left unresolved on its resolved siblings of the same system', () => {
    expect(ofTheAct(scenario(unresolved, release), [actCalled('inventory:reserve')])).toEqual([]);
    expect(ofTheAct(scenario(unresolved, release), [actCalled('inventory:release')])).toEqual(['inventory.unknown', 'inventory.release']);
  });

  it('leave out of a reaction an operation the act called before the event only', () => {
    const runs = [run({ outboundCalls: called('inventory:reserve', 'inventory:release'), stubsOfTheActBefore: ['inventory:reserve'] })];

    expect(ofTheReaction(scenario(reserve, release), runs)).toEqual(['inventory.release']);
  });

  it('keep in a reaction an operation the act called when no run tells what came before the event', () => {
    expect(ofTheReaction(scenario(reserve), [actCalled('inventory:reserve')])).toEqual(['inventory.reserve']);
  });

  it('keep in a reaction a failing operation called before the event, its outage being what the scenario tests', () => {
    expect(ofTheReaction(scenario(reserveDown), [run({ outboundCalls: called('inventory:reserve'), stubsOfTheActBefore: ['inventory:reserve'] })])).toEqual(['inventory.reserve']);
  });
});

describe('the outage a use case owes', () => {
  it('is owed when a partner stays a dependency of the act', () => {
    expect(owesAnOutage(scenario(reserve), [], { triggered: false })).toBe(true);
  });

  it('is not owed for a database alone', () => {
    expect(owesAnOutage(scenario(ordersTable), [], { triggered: false })).toBe(false);
  });

  it('is not owed when the act never called its only partner', () => {
    expect(owesAnOutage(scenario(reserve), [actCalled()], { triggered: false })).toBe(false);
  });

  it('is not owed when every partner was left out of a reaction', () => {
    expect(owesAnOutage(scenario(reserve), [run({ outboundCalls: called('inventory:reserve'), stubsOfTheActBefore: ['inventory:reserve'] })], { triggered: true })).toBe(false);
  });
});

describe('the use case a mocked dependency is attributed to', () => {
  const triggered = { triggered: true };

  it('is the scenario\'s for an act, whatever its Then check', () => {
    expect(isAttributedToTheUseCase(scenario(reserve), reserve, { triggered: false })).toBe(true);
  });

  it('is not sure for what a reaction read and no Then checks, another handler of the event may have read it', () => {
    expect(isAttributedToTheUseCase(reaction([theEvent], reserve), reserve, triggered)).toBe(false);
  });

  it('is the scenario\'s for what a Then after the event checks', () => {
    expect(isAttributedToTheUseCase(reaction([theEvent, checking('inventory:reserve')], reserve), reserve, triggered)).toBe(true);
  });

  it('is the scenario\'s when a Then names the whole system', () => {
    expect(isAttributedToTheUseCase(reaction([theEvent, checking('inventory')], reserve), reserve, triggered)).toBe(true);
  });

  it('is not sure when only a Then before the event checks it, that Then reading what an earlier act left', () => {
    expect(isAttributedToTheUseCase(reaction([checking('inventory:reserve'), theEvent], reserve), reserve, triggered)).toBe(false);
  });

  it('is the scenario\'s for what a Then after the event checks, though a gesture follows that Then', () => {
    const gestureAfterThePush = reaction([theEvent, checking('inventory:reserve'), aGesture, checking('orders')], reserve);

    expect(isAttributedToTheUseCase(gestureAfterThePush, reserve, triggered)).toBe(true);
  });

  it('is not sure when a Then checks that nothing reached it', () => {
    expect(isAttributedToTheUseCase(reaction([theEvent, checkingAbsence('inventory:reserve')], reserve), reserve, triggered)).toBe(false);
  });
});

describe('the outage a reaction owes', () => {
  it('is only suggested for a partner the reaction read and no Then checks', () => {
    expect(owesAnOutage(reaction([theEvent], reserve), [], { triggered: true })).toBe(false);
  });

  it('is owed for a partner a Then after the event checks', () => {
    expect(owesAnOutage(reaction([theEvent, checking('inventory:reserve')], reserve), [], { triggered: true })).toBe(true);
  });
});

describe('the systems a scenario shows called during the event, their origin unverified', () => {
  const heard = (gherkin: readonly object[], ...dependencies: Dependency[]) => ({ ...reaction(gherkin, ...dependencies), triggered: ['Place an order'] }) as ScenarioModel;

  it('are the partners the reaction called that no Then after the event checks', () => {
    const model = heard([theEvent, checking('orders-db')], reserve, ordersTable);

    expect([...systemsOfUnverifiedOrigin(model, [actCalled('inventory:reserve')])]).toEqual(['inventory']);
  });

  it('leave out a partner a Then after the event checks', () => {
    expect([...systemsOfUnverifiedOrigin(heard([theEvent, checking('inventory')], reserve), [actCalled('inventory:reserve')])]).toEqual([]);
  });

  it('leave out a partner the reaction never called: it is no dependency at all', () => {
    expect([...systemsOfUnverifiedOrigin(heard([theEvent], reserve), [actCalled()])]).toEqual([]);
  });

  it('are none without a run: nothing says the reaction called anything', () => {
    expect([...systemsOfUnverifiedOrigin(heard([theEvent], reserve), [])]).toEqual([]);
  });

  // Cucumber stopped the run before it: no call was observed, and « called during the event » can only be observed.
  it('are none for a scenario whose calls the run did not observe, as one Cucumber never started', () => {
    const neverStarted = { status: 'skipped', durationMs: 0, notStarted: true } as unknown as ScenarioRun;

    expect([...systemsOfUnverifiedOrigin(heard([theEvent], reserve), [neverStarted])]).toEqual([]);
  });

  it('are none in a scenario an actor triggers: a call or a gesture triggers one use case', () => {
    expect([...systemsOfUnverifiedOrigin(scenario(reserve), [actCalled('inventory:reserve')])]).toEqual([]);
  });
});
