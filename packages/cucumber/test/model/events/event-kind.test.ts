import { describe, expect, it } from 'vitest';
import { scenarioKey } from '../../../src/vocabulary/scenario-identity';
import type { OutboundEffect, ScenarioModel, StateEffect } from '../../../src/model/scenario-model';
import { classifyEventScenario, EXPECTED_EVENT_CASES } from '../../../src/model/events/event-kind';

function scenario(over: Partial<ScenarioModel>): ScenarioModel {
  return {
    feature: 'test/integration/features/product/x.feature',
    scenario: 'un event reçu',
    line: 1,
    actors: [],
    actions: [],
    events: ['productListed'],
    outcomes: [],
    entities: [],
    facts: [],
    roles: [],
    rolesExplicit: false,
    scope: [],
    scopeExplicit: false,
    scopeKind: null,
    authentications: [],
    writes: [],
    dependencies: [],
    ...over,
    key: over.key ?? scenarioKey(over.feature ?? 'test/integration/features/product/x.feature', over.line ?? 1, over.scenario ?? 'un event reçu'),
  };
}

const theEvent = { text: 'the payment of the order is received', role: 'action', semantic: true, operation: 'EventReceived' };
const then = (...systems: object[]) => ({ text: 'then', role: 'outcome', semantic: true, systems });
const aChange = { key: 'db:orders.orders.updated', family: 'database', reading: 'change' };
const aStateRead = { key: 'db:orders', family: 'database', mentioned: true, reading: 'state' };
const anAbsence = { key: 'mail:outbox', family: 'mail', absent: true };
const received = (...steps: object[]) => scenario({ gherkin: [theEvent, ...steps] as ScenarioModel['gherkin'] });
const down = (outage?: 'met' | 'missed' | 'unverified') => ({ name: 'read the stock', system: 'inventory', failing: true, ...(outage === undefined ? {} : { outage }) });

describe('the case an event scenario covers, read on what its Thens verify after the event', () => {
  it('is nominal when a Then verifies a change', () => {
    expect(classifyEventScenario(received(then(aChange)))).toBe('nominal');
  });

  it('is nominal when a Then verifies a change beside an absence or a state read', () => {
    expect(classifyEventScenario(received(then(anAbsence), then(aStateRead, aChange)))).toBe('nominal');
  });

  it('is ignored or rejected when a Then verifies an absence, and none a change nor a state', () => {
    expect(classifyEventScenario(received(then(anAbsence)))).toBe('ignored');
  });

  it('is none when a Then reads a state: a state read proves neither a change nor its absence', () => {
    expect(classifyEventScenario(received(then(aStateRead)))).toBeUndefined();
    expect(classifyEventScenario(received(then(anAbsence), then(aStateRead)))).toBeUndefined();
  });

  it('is none when no Then verifies anything after the event, whatever the scenario mocks or writes', () => {
    const aWrite = { system: 'mail:outbox', label: 'Welcome', family: 'mail', icon: '✉' };

    expect(classifyEventScenario(received())).toBeUndefined();
    expect(classifyEventScenario(scenario({ gherkin: [theEvent] as ScenarioModel['gherkin'], writes: [aWrite], dependencies: [{ name: 'q', system: 'inventory', failing: false }] }))).toBeUndefined();
  });

  it('leaves out a Then written before the event: it verifies the act before', () => {
    const before = scenario({ gherkin: [{ text: 'a gesture', role: 'action', semantic: true }, then(aChange), theEvent] as ScenarioModel['gherkin'] });

    expect(classifyEventScenario(before)).toBeUndefined();
  });

  it('is a dependency down when the scenario poses an outage, met by the run or not yet run', () => {
    expect(classifyEventScenario(scenario({ dependencies: [down('met')], gherkin: [theEvent, then(aChange)] as ScenarioModel['gherkin'] }))).toBe('inputDown');
    expect(classifyEventScenario(scenario({ dependencies: [down()] }))).toBe('inputDown');
    expect(classifyEventScenario(scenario({ dependencies: [down('unverified')] }))).toBe('inputDown');
  });

  it('is none when the run never met the outage posed, whatever its Thens verify', () => {
    expect(classifyEventScenario(scenario({ dependencies: [down('missed')], gherkin: [theEvent, then(aChange)] as ScenarioModel['gherkin'] }))).toBeUndefined();
  });

  it('expects the nominal and the dependency down, the ignored or rejected event showing only when a scenario covers it', () => {
    expect(EXPECTED_EVENT_CASES).toEqual(['nominal', 'inputDown']);
  });
});

describe('a model frozen before the reading of each verb was kept', () => {
  const aStateChange: StateEffect = { system: 'db:orders', label: 'orders.updated', family: 'database', icon: '✎', key: 'db:orders.orders.updated' };
  const aWrite: OutboundEffect = { system: 'mail:outbox', label: 'Welcome', operation: 'welcome', family: 'mail', icon: '✉' };
  const frozen = (systems: object[], over: Partial<ScenarioModel>) => scenario({ gherkin: [theEvent, then(...systems)] as ScenarioModel['gherkin'], ...over });

  it('reads a change where its Then names what the scenario writes or changes', () => {
    expect(classifyEventScenario(frozen([{ key: 'db:orders.orders.updated', family: 'database' }], { stateChanges: [aStateChange] }))).toBe('nominal');
    expect(classifyEventScenario(frozen([{ key: 'mail:outbox:welcome', family: 'mail' }], { writes: [aWrite] }))).toBe('nominal');
  });

  it('reads a state where its Then only mentions a system', () => {
    expect(classifyEventScenario(frozen([anAbsence, { key: 'db:orders', family: 'database', mentioned: true }], {}))).toBeUndefined();
  });
});
