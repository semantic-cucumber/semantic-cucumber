import { describe, expect, it } from 'vitest';
import { uiCases } from '../../../../../src/model/judgements/project/cases/ui-checklists';
import type { ScenarioModel } from '../../../../../src/model/scenario-model';
import type { ScenarioRun } from '../../../../../src/model/facts/run/execution';

function played(key: string, over: Partial<ScenarioModel> = {}): ScenarioModel {
  return {
    key,
    feature: 'features/orders/cancel.feature',
    scenario: key,
    line: 1,
    actors: ['customer'],
    actions: ['Cancel an order'],
    dependencies: [],
    writes: [],
    facts: [],
    gherkin: [],
    ...over,
  } as unknown as ScenarioModel;
}

const refusing = { text: 'the customer cannot cancel it', role: 'outcome', semantic: true, operation: 'Result' as const, expectsRefusal: true as const };
const refusedOnBusinessGrounds = { text: 'the cancellation is refused', role: 'outcome', semantic: true, operation: 'Fact' as const, businessRefusal: true as const };
const orders = { name: 'orders.cancel', system: 'orders', failing: false, family: 'partner' };
const proven = () => 'proven' as const;
const noRun = () => [] as readonly ScenarioRun[];
const kindsOf = (entries: readonly { kind: string; expected: boolean; covered: boolean }[]) => entries.map(({ kind, expected, covered }) => [kind, expected, covered]);

describe('the cases of a use case of the screen', () => {
  it('expects the outage of an API a push-triggered use case called when a Then after the push checks it', () => {
    const pushed = played('pushed', {
      triggered: ['Cancel an order'],
      dependencies: [orders],
      gherkin: [
        { text: 'the order is cancelled elsewhere', role: 'action', semantic: true, operation: 'EventReceived' },
        { text: 'the order shows cancelled', role: 'outcome', semantic: true, systems: [{ key: 'orders' }] },
      ] as never,
    });

    const entries = uiCases([pushed], { useCase: 'Cancel an order', access: 'public', proofOf: proven, runsOf: noRun, actorKinds: { customer: 'human' } });

    expect(kindsOf(entries)).toEqual([['nominal', true, true], ['outage', true, false]]);
  });

  it('expects no outage of an API a push-triggered use case read without a Then checking it, another handler of the push may have read it', () => {
    const pushed = played('pushed', { actors: ['customer'], triggered: ['Cancel an order'], dependencies: [orders], gherkin: [{ text: 'the order is cancelled elsewhere', role: 'action', semantic: true }] as never });

    const entries = uiCases([pushed], { useCase: 'Cancel an order', access: 'public', proofOf: proven, runsOf: noRun, actorKinds: { customer: 'human' } });

    expect(kindsOf(entries)).toEqual([['nominal', true, true]]);
  });

  it('expects, for a use case any signed-in actor may play calling an API, the nominal case, the refusal of a signed-out actor and the outage of the API', () => {
    const entries = uiCases([played('nominal', { dependencies: [orders] })], { useCase: 'Cancel an order', access: 'authenticated', proofOf: proven, runsOf: noRun, actorKinds: { customer: 'human' } });

    expect(kindsOf(entries)).toEqual([
      ['nominal', true, true],
      ['unauthenticated', true, false],
      ['outage', true, false],
    ]);
  });

  it('lists the business refusal a scenario declares as observed, which leaves the nominal case unplayed', () => {
    const refused = played('refused', { gherkin: [refusedOnBusinessGrounds] as never });

    const entries = uiCases([refused], { useCase: 'Cancel an order', access: 'public', proofOf: proven, runsOf: noRun, actorKinds: { customer: 'human' } });

    expect(kindsOf(entries)).toEqual([['nominal', true, false], ['businessRefusal', false, true]]);
  });

  it('reads the outage a scenario poses before the business refusal it declares, as the dependencies of its use case read it', () => {
    const refused = played('refused', { dependencies: [{ ...orders, failing: true }], gherkin: [refusedOnBusinessGrounds] as never });

    const entries = uiCases([refused], { useCase: 'Cancel an order', access: 'public', proofOf: proven, runsOf: noRun, actorKinds: { customer: 'human' } });

    expect(entries.filter((entry) => entry.scenarios > 0).map((entry) => entry.kind)).toEqual(['outage']);
  });

  it('reads the refusal of access a scenario expects before the business refusal it declares, as its run records it', () => {
    const refused = played('refused', { gherkin: [refusing, refusedOnBusinessGrounds] as never });
    const coveredUnder = (access: 'login' | 'authenticated') =>
      kindsOf(uiCases([refused], { useCase: 'Cancel an order', access, proofOf: proven, runsOf: noRun, actorKinds: { customer: 'human' } }))
        .filter(([, , covered]) => covered)
        .map(([kind]) => kind);

    expect(coveredUnder('login')).toEqual(['credentialsRefused']);
    expect(coveredUnder('authenticated')).toEqual(['forbidden']);
  });

  it('expects both refusals of a use case that asks for a right, and of one whose access is unread', () => {
    const expectedOf = (access: 'restricted' | undefined) =>
      kindsOf(uiCases([played('nominal')], { useCase: 'Cancel an order', access, proofOf: proven, runsOf: noRun, actorKinds: { customer: 'human' } })).map(([kind]) => kind);

    expect(expectedOf('restricted')).toEqual(['nominal', 'unauthenticated', 'forbidden']);
    expect(expectedOf(undefined)).toEqual(['nominal', 'unauthenticated', 'forbidden']);
  });

  it('expects no outage of a use case that calls no API, and no refusal of a public one', () => {
    const entries = uiCases([played('nominal')], { useCase: 'Cancel an order', access: 'public', proofOf: proven, runsOf: noRun, actorKinds: {} });

    expect(kindsOf(entries)).toEqual([['nominal', true, true]]);
  });

  it('files a refusal under the kind the run measured', () => {
    const scenario = played('refused', { gherkin: [refusing] as never });
    const runsOf = () => [{ feature: scenario.feature, scenario: scenario.scenario, status: 'passed', refusal: { kind: 'unauthenticated' } }] as unknown as readonly ScenarioRun[];

    const entries = uiCases([scenario], { useCase: 'Cancel an order', access: 'restricted', proofOf: proven, runsOf, actorKinds: { customer: 'human' } });

    expect(entries.find((entry) => entry.kind === 'unauthenticated')).toMatchObject({ covered: true, scenarios: 1 });
    expect(entries.find((entry) => entry.kind === 'forbidden')).toMatchObject({ covered: false, scenarios: 0 });
  });

  it('without a run, files a refusal of an anonymous actor as unauthenticated and of any other as forbidden', () => {
    const visitor = played('visitor', { actors: ['visitor'], gherkin: [refusing] as never });
    const customer = played('customer', { gherkin: [refusing] as never });

    const entries = uiCases([visitor, customer], { useCase: 'Cancel an order', access: 'authenticated', proofOf: () => undefined, runsOf: noRun, actorKinds: { visitor: 'anonymous', customer: 'human' } });

    expect(entries.find((entry) => entry.kind === 'unauthenticated')).toMatchObject({ written: true, scenarios: 1 });
    expect(entries.find((entry) => entry.kind === 'forbidden')).toMatchObject({ written: true, scenarios: 1 });
  });

  it('calls the refused sign-in of a login use case refused credentials', () => {
    const scenario = played('wrong password', { gherkin: [refusing] as never });

    const entries = uiCases([scenario], { useCase: 'Cancel an order', access: 'login', proofOf: proven, runsOf: noRun, actorKinds: { customer: 'human' } });

    expect(kindsOf(entries)).toEqual([
      ['nominal', true, false],
      ['credentialsRefused', true, true],
    ]);
  });

  it('counts an outage only when the run met the API put down', () => {
    const down = played('down', { dependencies: [{ ...orders, failing: true, outage: 'missed' }] });

    const entries = uiCases([down], { useCase: 'Cancel an order', access: 'public', proofOf: proven, runsOf: noRun, actorKinds: {} });

    expect(entries.find((entry) => entry.kind === 'outage')).toMatchObject({ written: true, covered: false, proof: 'notPlayed' });
  });
});
