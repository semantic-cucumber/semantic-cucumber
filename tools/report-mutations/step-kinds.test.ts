import { describe, expect, it } from 'vitest';

import type { ReportModel } from '../../packages/cucumber/src/model/judgements/project/model';
import { deducedChecks, stepSelector, stepText, type TypedMutation } from './step-kinds';

interface StepFixture {
  readonly text: string;
  readonly role: string;
  readonly operation?: string;
  readonly systems?: readonly { key: string; family: string; absent?: boolean; mentioned?: boolean }[];
}

function inReport(name: string, gherkin: readonly StepFixture[], run: Record<string, unknown> = {}, cases: readonly string[] = []) {
  const model = {
    project: 'p',
    scenarios: [{ scenario: name, key: name, gherkin, cases, inputs: [], effects: [], stateChanges: [] }],
    execution: { byScenario: { [name]: { status: 'passed', ...run } } },
    actions: [],
  } as unknown as ReportModel;
  return { model, scenario: name };
}

const created: StepFixture = { text: 'an account is created', role: 'outcome', operation: 'Fact', systems: [{ key: 'db:customers.customers.created', family: 'database' }] };
const status: StepFixture = { text: 'the visitor receives 201', role: 'outcome', operation: 'HttpStatus' };

function judged(mutation: TypedMutation, mutant: ReturnType<typeof inReport>, control: ReturnType<typeof inReport>) {
  return deducedChecks(mutation).map((check) => [check.label, check.judge(mutant, control)]);
}

describe('a step named by its kind', () => {
  it('selects the same step as its text, and says its kind', () => {
    const selected: unknown[] = [];
    const select = stepSelector((step, kind, place) => selected.push({ step, kind, place }));

    select('Then x');
    select.Then.Fact('x', { after: 'y' });

    expect(selected).toEqual([
      { step: 'Then x', kind: undefined, place: {} },
      { step: 'x', kind: { keyword: 'Then', operation: 'Fact' }, place: { after: 'y' } },
    ]);
  });

  it('reads its text without the keyword the author may have written', () => {
    expect(stepText('And an account is created')).toBe('an account is created');
    expect(stepText('an account is created')).toBe('an account is created');
  });
});

describe('what a step of a kind implies', () => {
  const removingFact: TypedMutation = { kind: 'without', step: 'an account is created', stepKind: { keyword: 'Then', operation: 'Fact' } };

  it('a removed side effect leaves an unasserted effect on its system, absent from the control', () => {
    const mutant = inReport('S [mutant m1]', [status], { silentEffects: [{ system: 'db:customers.customers' }] });

    expect(judged(removingFact, mutant, inReport('S [control m1]', [status, created]))).toEqual([
      ['removes a Then.Fact', undefined],
      ['shows the effect "an account is created" asserted as unasserted, which its control does not', undefined],
    ]);
  });

  it('in a scenario an event triggered, a removed side effect shows as another reaction of the event, never as unasserted', () => {
    const received = { receivedEvents: [{ id: 'CustomerRegistered', samples: [] }] };
    const mutant = inReport('S [mutant m1]', [status], { ...received, otherReactions: [{ system: 'db:customers.customers' }] });

    expect(judged(removingFact, mutant, inReport('S [control m1]', [status, created], received))[1]).toEqual([
      'shows the effect "an account is created" asserted as unasserted, which its control does not',
      undefined,
    ]);
    expect(judged(removingFact, inReport('S [mutant m1]', [status], { ...received, silentEffects: [{ system: 'db:customers.customers' }] }), inReport('S [control m1]', [status, created], received))[1]![1]).toMatch(
      /No new other reaction on db:customers/,
    );
  });

  it('fails when the step named is not of the kind said, which would make the mutation prove something else', () => {
    const mutation: TypedMutation = { kind: 'without', step: 'the visitor receives 201', stepKind: { keyword: 'Then', operation: 'Fact' } };

    expect(judged(mutation, inReport('S [mutant m1]', []), inReport('S [control m1]', [status]))[0]).toEqual([
      'removes a Then.Fact',
      'The step "the visitor receives 201" is a Then.HttpStatus, not a Then.Fact.',
    ]);
  });

  it('says that an absence removed leaves nothing to see', () => {
    const absence: StepFixture = { text: 'an account is created', role: 'outcome', operation: 'Fact', systems: [{ key: 'db:customers', family: 'database', absent: true }] };

    expect(judged(removingFact, inReport('S [mutant m1]', []), inReport('S [control m1]', [absence]))[1]![1]).toMatch(/asserts an absence or touches no system/);
  });

  // 103: a fact proven in several systems leaves a hole on each of them once removed.
  describe('a removed Then.Fact', () => {
    const refunded: StepFixture = {
      text: 'the order is refunded',
      role: 'outcome',
      operation: 'Fact',
      systems: [
        { key: 'payments:payments:refundPayment', family: 'partner' },
        { key: 'db:orders.orders.updated', family: 'database' },
      ],
    };
    const removingFact: TypedMutation = { kind: 'without', step: 'the order is refunded', stepKind: { keyword: 'Then', operation: 'Fact' } };

    it('leaves each system it checked unasserted', () => {
      const mutant = inReport('S [mutant m1]', [status], { silentEffects: [{ system: 'payments:payments:refundPayment' }, { system: 'db:orders.orders' }] });

      expect(judged(removingFact, mutant, inReport('S [control m1]', [status, refunded]))).toEqual([
        ['removes a Then.Fact', undefined],
        ['shows the effect "the order is refunded" asserted as unasserted, which its control does not', undefined],
      ]);
    });

    it('expects no hole on a system it only mentions, a state its callback read', () => {
      const heldToo: StepFixture = { ...refunded, systems: [...refunded.systems!, { key: 'db:ledger', family: 'database', mentioned: true }] };
      const mutant = inReport('S [mutant m1]', [status], { silentEffects: [{ system: 'payments:payments:refundPayment' }, { system: 'db:orders.orders' }] });

      expect(judged(removingFact, mutant, inReport('S [control m1]', [status, heldToo]))[1]![1]).toBeUndefined();
    });

    it('fails when one of its systems shows no hole', () => {
      const mutant = inReport('S [mutant m1]', [status], { silentEffects: [{ system: 'payments:payments:refundPayment' }] });

      expect(judged(removingFact, mutant, inReport('S [control m1]', [status, refunded]))[1]![1]).toMatch(/No new unasserted effect on db:orders\.orders\.updated/);
    });
  });

  it('a removed status leaves its case uncovered', () => {
    const mutation: TypedMutation = { kind: 'without', step: 'the visitor receives 201', stepKind: { keyword: 'Then', operation: 'HttpStatus' } };
    const control = inReport('S [control m1]', [status], {}, ['nominal']);

    expect(judged(mutation, inReport('S [mutant m1]', [], {}, []), control)[1]![1]).toBeUndefined();
    expect(judged(mutation, inReport('S [mutant m1]', [], {}, ['nominal']), control)[1]![1]).toBe('"S [mutant m1]" still covers what its control covers (nominal).');
  });

  it('an added stub that nobody calls is shown uncalled, unlike its control', () => {
    const stub: StepFixture = { text: 'the carrier accepts to cancel a label', role: 'context', operation: 'State', systems: [{ key: 'carrier:cancelLabel', family: 'partner' }] };
    const mutation: TypedMutation = { kind: 'adding', step: 'Given the carrier accepts to cancel a label', stepKind: { keyword: 'Given', operation: 'State' } };
    const mutant = inReport('S [mutant m1]', [stub], { uncalledStubs: ['carrier:cancelLabel'] });

    expect(judged(mutation, mutant, inReport('S [control m1]', [])).map(([, verdict]) => verdict)).toEqual([undefined, undefined]);
  });

  it('asks for an expectation when the kind implies none', () => {
    const [, nothing] = deducedChecks({ kind: 'without', step: 'Alice is a customer', stepKind: { keyword: 'Given', operation: 'ActorIs' } });

    expect(nothing!.judge({} as never, {} as never)).toBe('Nothing can be deduced from removing a Given.Actor: write the expectation.');
  });
});
