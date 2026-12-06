import { describe, expect, it } from 'vitest';
import { scenarioKey } from '../../../../src/vocabulary/scenario-identity';
import type { ActionDependency, ActionEntry, CaseEntry, EventCaseEntry, EventEntry } from '../../../../src/model/judgements/project/model';
import type { ScenarioEntry } from '../../../../src/model/facts/project/scenarios';
import { buildSynthesis, onlyNominalUseCasesOf, unwrittenCasesOf } from '../../../../src/model/judgements/project/synthesis';
import { EXPECTED_CASES, type OutcomeKind } from '../../../../src/vocabulary/outcome-kind';
import { EXPECTED_EVENT_CASES, type EventCaseKind } from '../../../../src/model/events/event-kind';

function checklist(covered: readonly OutcomeKind[]): CaseEntry[] {
  return EXPECTED_CASES.map((kind) => ({
    kind,
    expected: true,
    covered: covered.includes(kind),
    applies: true,
    outcomes: [],
    facts: [],
    authentications: [],
    scenarios: covered.includes(kind) ? 1 : 0,
  }));
}

function casesWith(counts: Partial<Record<OutcomeKind, number>>): CaseEntry[] {
  return EXPECTED_CASES.map((kind) => {
    const scenarios = counts[kind] ?? 0;
    return { kind, expected: true, covered: scenarios > 0, applies: true, outcomes: [], facts: [], authentications: [], scenarios };
  });
}

function scen(over: Partial<ScenarioEntry> & Pick<ScenarioEntry, 'scenario'>): ScenarioEntry {
  return {
    label: over.scenario,
    feature: 'f.feature',
    domain: 'd',
    line: 1,
    actors: [],
    actions: [],
    outcomes: [],
    inputs: [],
    effects: [],
    absences: [],
    semanticSteps: 0,
    steps: 0,
    gherkin: [],
    ...over,
    key: over.key ?? scenarioKey(over.feature ?? 'f.feature', over.line ?? 1, over.scenario),
  };
}

function action(over: Partial<ActionEntry> & Pick<ActionEntry, 'name'>): ActionEntry {
  return {
    constant: over.name,
    domain: 'shipping',
    branches: [],
    rights: [],
    contexts: [],
    effects: [],
    cases: checklist([]),
    dependencies: [],
    ...over,
  };
}

function dep(over: Partial<ActionDependency> & Pick<ActionDependency, 'system'>): ActionDependency {
  return { family: 'partner', failureTested: false, ops: [], ...over };
}

function eventChecklist(covered: readonly EventCaseKind[]): EventCaseEntry[] {
  return EXPECTED_EVENT_CASES.map((kind) => ({
    kind,
    expected: true,
    covered: covered.includes(kind),
    scenarios: covered.includes(kind) ? 1 : 0,
  }));
}

function event(over: Partial<EventEntry> & Pick<EventEntry, 'id'>): EventEntry {
  return {
    topic: 't',
    domain: 'catalog',
    scenarios: 1,
    reactions: [],
    useCases: [],
    covered: true,
    ...over,
  };
}

const ALL_EXPECTED = EXPECTED_CASES;

describe('buildSynthesis — score', () => {
  it('relates the covered cases to the expected total, as a rounded percentage', () => {
    const { score } = buildSynthesis([
      action({ name: 'A', cases: checklist(ALL_EXPECTED) }),
      action({ name: 'B', cases: checklist([]) }),
    ]);

    expect(score.coveredCases).toBe(4);
    expect(score.totalCases).toBe(8);
    expect(score.percent).toBe(50);
  });

  it('counts as complete only the actions covering the five cases', () => {
    const { score } = buildSynthesis([
      action({ name: 'A', cases: checklist(ALL_EXPECTED) }),
      action({ name: 'B', cases: checklist(['nominal', 'forbidden']) }),
    ]);

    expect(score.actions).toBe(2);
    expect(score.complete).toBe(1);
  });

  it('does not divide by zero on a corpus without actions', () => {
    expect(buildSynthesis([]).score).toMatchObject({ percent: 0, totalCases: 0 });
  });
});

describe('buildSynthesis — the events the score speaks of', () => {
  it('counts only the events a use case receives: one the service only publishes brings no case into the score', () => {
    const { score } = buildSynthesis(
      [action({ name: 'Confirm an order', cases: checklist(['nominal']) })],
      [],
      [event({ id: 'OrderConfirmed' }), event({ id: 'StockReserved', useCases: ['Record a reservation'] })],
    );

    expect(score.events).toBe(1);
  });
});

describe('buildSynthesis — an action deduced from a classic When', () => {
  it('counts in no case: a raw request has no use case to expect cases of', () => {
    const synthesis = buildSynthesis([
      action({ name: 'Read an order', domain: 'orders', cases: checklist(['nominal']) }),
      action({ name: 'GET /v1/restocks', constant: null, domain: '—', cases: checklist(['nominal']) }),
    ]);

    expect(synthesis.score).toMatchObject({ coveredCases: 1, totalCases: 4, actions: 1 });
    expect(synthesis.domains.map((domain) => domain.domain)).toEqual(['orders']);
    expect(synthesis.onlyNominal).toBe(1);
  });

  it('opens no domain row for an event: it belongs to its producer, not to a domain', () => {
    const synthesis = buildSynthesis([action({ name: 'Read an order', domain: 'orders' })], [], [event({ id: 'STOCK_RESERVED', domain: '—' })]);

    expect(synthesis.domains.map((domain) => domain.domain)).toEqual(['orders']);
  });
});

describe('buildSynthesis — the use cases that test only the nominal case', () => {
  it('counts a use case whose nominal case alone is covered, among the cases it expects', () => {
    const { onlyNominal } = buildSynthesis([
      action({ name: 'Nominal only', cases: checklist(['nominal']) }),
      action({ name: 'Nominal and forbidden', cases: checklist(['nominal', 'forbidden']) }),
      action({ name: 'Everything', cases: checklist(ALL_EXPECTED) }),
    ]);

    expect(onlyNominal).toBe(1);
  });

  it('does not count a use case that tests nothing, nor one tested on an error case only', () => {
    const { onlyNominal } = buildSynthesis([action({ name: 'Untested', cases: checklist([]) }), action({ name: 'Refused only', cases: checklist(['forbidden']) })]);

    expect(onlyNominal).toBe(0);
  });

  it('reads the cases of a use case an event triggers as those of a request', () => {
    const { onlyNominal } = buildSynthesis([
      action({ name: 'Nominal, its input down untested', cases: [], eventCases: eventChecklist(['nominal']) }),
      action({ name: 'Both covered', cases: [], eventCases: eventChecklist(['nominal', 'inputDown']) }),
    ]);

    expect(onlyNominal).toBe(1);
  });

  it('does not count a use case whose scenarios test another case too, though the score does not decide it', () => {
    const refusal: CaseEntry = { kind: 'badRequest', expected: false, covered: true, applies: true, outcomes: ['400'], facts: [], authentications: [], scenarios: 4 };
    const conflict: CaseEntry = { kind: 'conflict', expected: false, covered: true, applies: true, outcomes: [], facts: [], authentications: [], scenarios: 1 };
    const ignored: EventCaseEntry = { kind: 'ignored', expected: false, covered: true, scenarios: 1 };
    const { onlyNominal } = buildSynthesis([
      action({ name: 'Search the orders', cases: [...checklist(['nominal']), refusal] }),
      action({ name: 'Open a session', cases: [...checklist(['nominal']), conflict] }),
      action({ name: 'Store the state', cases: [], eventCases: [...eventChecklist(['nominal']), ignored] }),
    ]);

    expect(onlyNominal).toBe(0);
  });

  it('does not count a use case whose only expected case is the nominal one, covered: it is complete', () => {
    const nominalExpectedOnly: EventCaseEntry[] = [
      { kind: 'nominal', expected: true, covered: true, scenarios: 2 },
      { kind: 'inputDown', expected: false, covered: false, scenarios: 0 },
    ];
    const { onlyNominal, score } = buildSynthesis([action({ name: 'Store the state', cases: [], eventCases: nominalExpectedOnly })]);

    expect(onlyNominal).toBe(0);
    expect(score.complete).toBe(1);
  });
});

describe('buildSynthesis — coverage per domain', () => {
  it('aggregates actions and cases per domain, the fullest first', () => {
    const { domains } = buildSynthesis([
      action({ name: 'A', domain: 'shipping', cases: checklist(ALL_EXPECTED) }),
      action({ name: 'B', domain: 'shipping', cases: checklist([]) }),
      action({ name: 'C', domain: 'orders', cases: checklist(['nominal']) }),
    ]);

    expect(domains.map((d) => d.domain)).toEqual(['shipping', 'orders']);
    expect(domains[0]).toMatchObject({ actions: 2, events: 0, coveredCases: 4, totalCases: 8, percent: 50 });
    expect(domains[1]).toMatchObject({ actions: 1, events: 0, coveredCases: 1, totalCases: 4, percent: 25 });
  });

  it('shows a domain whose use cases only events trigger', () => {
    const { domains } = buildSynthesis(
      [
        action({ name: 'A', domain: 'orders', cases: checklist(['nominal']) }),
        action({ name: 'Sync the carrier', domain: 'shipping', cases: [], eventCases: eventChecklist(['nominal', 'inputDown']) }),
      ],
      [],
      [event({ id: 'carrierAssigned', domain: 'shipping' })],
    );

    const shipping = domains.find((d) => d.domain === 'shipping');
    expect(shipping).toMatchObject({ actions: 1, events: 1, coveredCases: 2, totalCases: 2 });
  });

  it('adds up the HTTP and event cases of the use cases of one domain', () => {
    const { domains } = buildSynthesis(
      [
        action({ name: 'A', domain: 'catalog', cases: checklist(['nominal', 'forbidden']) }),
        action({ name: 'Store the state', domain: 'catalog', cases: [], eventCases: eventChecklist(['nominal']) }),
      ],
      [],
      [event({ id: 'productState', domain: 'catalog' })],
    );

    const catalog = domains.find((d) => d.domain === 'catalog');
    expect(catalog).toMatchObject({ actions: 2, events: 1, coveredCases: 3, totalCases: 6 });
  });
});

describe('buildSynthesis — questions', () => {
  it('asks nothing about a case already covered', () => {
    const { questions } = buildSynthesis([action({ name: 'A', cases: checklist(ALL_EXPECTED) })]);

    expect(questions).toEqual([]);
  });

  it('makes no question of a missing nominal case: it is not a "what if"', () => {
    const { questions } = buildSynthesis([
      action({ name: 'A', cases: checklist(['unauthenticated', 'forbidden', 'notFound']) }),
    ]);

    expect(questions).toEqual([]);
  });

  it('asks about the failure of a dependency whose failure is not tested', () => {
    const { questions } = buildSynthesis([
      action({ name: 'Send a report', cases: checklist(ALL_EXPECTED), dependencies: [dep({ system: 'mailbox', family: 'mail' })] }),
    ]);

    expect(questions).toEqual([{ action: 'Send a report', kind: 'dependency', system: 'mailbox', family: 'mail' }]);
  });

  it('names the missing expected case without wording it: the view says it in the reader\'s language', () => {
    const { questions } = buildSynthesis([
      action({ name: 'Cancel an order', cases: checklist(ALL_EXPECTED.filter((kind) => kind !== 'forbidden')) }),
    ]);

    expect(questions).toEqual([{ action: 'Cancel an order', kind: 'case', caseKind: 'forbidden' }]);
  });

  it('names the entry a case is missing on, when several endpoints serve the use case', () => {
    const onEntry = (trigger: string, routes: string[], covered: readonly OutcomeKind[]) => checklist(covered).map((entry) => ({ ...entry, trigger, triggerRoutes: routes }));
    const { questions } = buildSynthesis([
      action({ name: 'Place an order', cases: [...onEntry('current', ['POST /orders'], ALL_EXPECTED), ...onEntry('legacy', ['POST /api/orders'], ALL_EXPECTED.filter((kind) => kind !== 'forbidden'))] }),
    ]);

    expect(questions).toEqual([{ action: 'Place an order', kind: 'case', caseKind: 'forbidden', trigger: { name: 'legacy', routes: ['POST /api/orders'] } }]);
  });

  it('asks nothing about a case a scenario writes, which the run did not play or saw fail: it is written, not missing', () => {
    const written = (proof: 'notPlayed' | 'failed') => checklist(ALL_EXPECTED.filter((kind) => kind !== 'forbidden')).map((entry) =>
      entry.kind === 'forbidden' ? { ...entry, written: true, proof } : entry,
    );
    expect(buildSynthesis([action({ name: 'Place an order', cases: written('notPlayed') })]).questions).toEqual([]);
    expect(buildSynthesis([action({ name: 'Place an order', cases: written('failed') })]).questions).toEqual([]);
  });

  it('asks nothing about a dependency whose outage a scenario poses and no run has judged yet: posed, not verified, is not never tested (d27)', () => {
    const { questions } = buildSynthesis([
      action({ name: 'A', cases: checklist(ALL_EXPECTED), dependencies: [dep({ system: 'customers', failurePosed: 'unverified' })] }),
    ]);

    expect(questions).toEqual([]);
  });

  it('asks about a dependency whose outage a scenario poses and the run never met', () => {
    const { questions } = buildSynthesis([
      action({ name: 'A', cases: checklist(ALL_EXPECTED), dependencies: [dep({ system: 'customers', failurePosed: 'missed' })] }),
    ]);

    expect(questions).toEqual([{ action: 'A', kind: 'dependency', system: 'customers', family: 'partner' }]);
  });

  it('asks nothing about a dependency whose failure is already tested', () => {
    const { questions } = buildSynthesis([
      action({ name: 'A', cases: checklist(ALL_EXPECTED), dependencies: [dep({ system: 'customers', failureTested: true })] }),
    ]);

    expect(questions).toEqual([]);
  });

  it('asks nothing about an anonymous action: a raw HTTP verb makes no question', () => {
    const { questions } = buildSynthesis([
      action({ name: 'GET /v1/orders', constant: null, cases: checklist([]), dependencies: [dep({ system: 'customers' })] }),
    ]);

    expect(questions).toEqual([]);
  });

  it('ranks the dependency failure before the refusal cases', () => {
    const { questions } = buildSynthesis([
      action({
        name: 'A',
        cases: checklist(['nominal', 'unauthenticated', 'notFound']),
        dependencies: [dep({ system: 'customers' })],
      }),
    ]);

    expect(questions[0]?.kind).toBe('dependency');
    expect(questions[1]?.kind).toBe('case');
  });

  it('favours diversity: one question per action before taking another', () => {
    const gaps = checklist(['nominal', 'unauthenticated']); // 403 and 404 missing
    const { questions } = buildSynthesis([action({ name: 'A', cases: gaps }), action({ name: 'B', cases: gaps })]);

    const actionOf = (question: (typeof questions)[number] | undefined) => (question !== undefined && 'action' in question ? question.action : undefined);
    expect(actionOf(questions[0])).not.toBe(actionOf(questions[1]));
  });

  it("asks the failure of a partner only, never of the service's own database, cache, bus or push channel", () => {
    const { questions } = buildSynthesis([
      action({
        name: 'Hand a parcel over',
        cases: checklist(ALL_EXPECTED),
        dependencies: [
          dep({ system: 'db:shipping', family: 'database' }),
          dep({ system: 'cache:notified', family: 'cache' }),
          dep({ system: 'bus:shipping', family: 'event' }),
          dep({ system: 'carrier:labels', family: 'partner' }),
          dep({ system: 'push:app', family: 'push' }),
        ],
      }),
    ]);

    expect(questions.map((question) => (question.kind === 'dependency' ? question.system : question.kind))).toEqual(['carrier:labels']);
  });

  it('mixes the kinds: at most two failures, the rest left to the other gaps', () => {
    const missing403 = checklist(['nominal', 'unauthenticated', 'notFound']);
    const missing404 = checklist(['nominal', 'unauthenticated', 'forbidden']);
    const missing401 = checklist(['nominal', 'forbidden', 'notFound']);
    const { questions } = buildSynthesis([
      action({ name: 'P0', cases: checklist(ALL_EXPECTED), dependencies: [dep({ system: 'customers' })] }),
      action({ name: 'P1', cases: checklist(ALL_EXPECTED), dependencies: [dep({ system: 'carrier' })] }),
      action({ name: 'P2', cases: checklist(ALL_EXPECTED), dependencies: [dep({ system: 'kafka' })] }),
      action({ name: 'F0', cases: missing403 }),
      action({ name: 'F1', cases: missing404 }),
      action({ name: 'F2', cases: missing401 }),
    ]);

    expect(questions.filter((q) => q.kind === 'dependency')).toHaveLength(2);
    expect(questions.filter((q) => q.kind === 'case')).toHaveLength(3);
  });

  it('caps at five questions even when gaps abound', () => {
    const many = Array.from({ length: 8 }, (_unused, i) =>
      action({ name: `A${i}`, cases: checklist([]), dependencies: [dep({ system: 'customers' })] }),
    );

    expect(buildSynthesis(many).questions).toHaveLength(5);
  });
});

describe('buildSynthesis — nominal concentration', () => {
  it('counts the scenarios that play a use case, and among them those that establish its nominal case (d22)', () => {
    const scenarios = [
      scen({ scenario: 'S1', actions: ['A'], cases: ['nominal'] }),
      scen({ scenario: 'S2', actions: ['A'], cases: ['forbidden'] }),
      scen({ scenario: 'S3', actions: ['B'], cases: ['nominal'] }),
      scen({ scenario: 'S4', actions: ['B'], cases: ['unauthenticated'] }),
      scen({ scenario: 'S5', actions: ['B'] }),
    ];
    const { nominal } = buildSynthesis([action({ name: 'A', cases: casesWith({ nominal: 1, forbidden: 1 }) }), action({ name: 'B', cases: casesWith({ nominal: 1, unauthenticated: 1 }) })], scenarios);

    expect(nominal).toMatchObject({ nominalScenarios: 2, totalScenarios: 5, percent: 40 });
  });

  it('counts once a scenario that its use case may replay through another trigger (d22)', () => {
    const twoTriggers = [...casesWith({ nominal: 1 }).map((entry) => ({ ...entry, trigger: 'current' })), ...casesWith({ nominal: 1 }).map((entry) => ({ ...entry, trigger: 'legacy' }))];
    const { nominal } = buildSynthesis([action({ name: 'Place an order', cases: twoTriggers })], [scen({ scenario: 'S1', actions: ['Place an order'], cases: ['nominal'] })]);

    expect(nominal).toMatchObject({ nominalScenarios: 1, totalScenarios: 1 });
  });

  it('counts a scenario whose event triggers a use case, and none that plays an action a classic When suggests (d22)', () => {
    const scenarios = [
      scen({ scenario: 'S1', actions: ['Notify'], case: 'nominal' }),
      scen({ scenario: 'S2', actions: ['Notify'], case: 'inputDown' }),
      scen({ scenario: 'S3', actions: ['POST /v1/restock/:id'], cases: ['nominal'] }),
    ];
    const { nominal } = buildSynthesis(
      [
        action({ name: 'Notify', cases: [], eventCases: [{ kind: 'nominal', expected: true, covered: true, scenarios: 1 }, { kind: 'inputDown', expected: true, covered: true, scenarios: 1 }] }),
        action({ name: 'POST /v1/restock/:id', constant: null, cases: casesWith({ nominal: 1 }) }),
      ],
      scenarios,
    );

    expect(nominal).toMatchObject({ nominalScenarios: 1, totalScenarios: 2, percent: 50 });
  });

  it('keeps as dense only the actions with three nominal scenarios or more', () => {
    const { nominal } = buildSynthesis([
      action({ name: 'Peu', cases: casesWith({ nominal: 2 }) }),
      action({ name: 'Assez', cases: casesWith({ nominal: 3 }) }),
    ]);

    expect(nominal.dense.map((d) => d.action)).toEqual(['Assez']);
  });

  it('lists the dense and narrow first (high depth, low breadth)', () => {
    const { nominal } = buildSynthesis([
      action({ name: 'DenseLarge', cases: casesWith({ nominal: 12, 'unauthenticated': 1, 'forbidden': 1 }) }),
      action({ name: 'DenseÉtroite', cases: casesWith({ nominal: 12 }) }),
      action({ name: 'PeuDense', cases: casesWith({ nominal: 4 }) }),
    ]);

    expect(nominal.dense.map((d) => d.action)).toEqual(['DenseÉtroite', 'DenseLarge', 'PeuDense']);
    expect(nominal.dense[0]).toMatchObject({ kind: 'nominal', depth: 12, covered: 1 });
  });

  it('takes the dominant case even when it is not the nominal one', () => {
    const { nominal } = buildSynthesis([
      action({ name: 'A', cases: casesWith({ nominal: 1, 'notFound': 5 }) }),
    ]);

    expect(nominal.dense.find((d) => d.action === 'A')).toMatchObject({
      kind: 'notFound',
      depth: 5,
    });
  });

  it('lists the scenarios of the dominant case, for the foldable detail', () => {
    const scenarios = [
      scen({ scenario: 'S1', actions: ['A'], outcomes: ['200'] }),
      scen({ scenario: 'S2', actions: ['A'], outcomes: ['201'] }),
      scen({ scenario: 'S3', actions: ['A'], outcomes: ['200'] }),
      scen({ scenario: 'S4', actions: ['A'], outcomes: ['404'] }),
      scen({ scenario: 'Autre', actions: ['B'], outcomes: ['200'] }),
    ];
    const { nominal } = buildSynthesis([action({ name: 'A', cases: casesWith({ nominal: 3 }) })], scenarios);

    expect(nominal.dense.find((d) => d.action === 'A')?.scenarios.map((s) => s.scenario)).toEqual(['S1', 'S2', 'S3']);
  });
});

describe('buildSynthesis — the cases of a use case a message triggers', () => {
  const triggered = (name: string, domain: string, covered: readonly EventCaseKind[]) =>
    action({ name, domain, cases: [], eventCases: eventChecklist(covered) });

  it('counts the event cases of each use case in the score, once per use case', () => {
    const { score } = buildSynthesis([
      action({ name: 'A', cases: checklist(['nominal']) }),
      triggered('Mail the order confirmation', 'notification', ['nominal']),
      triggered('Prepare the shipment', 'shipping', []),
    ]);

    expect(score.actionCases).toEqual({ covered: 1, total: 4 });
    expect(score.eventCases).toEqual({ covered: 1, total: 4 });
    expect(score).toMatchObject({ coveredCases: 2, totalCases: 8, actions: 3 });
  });

  it('counts them in the domain of their use case', () => {
    const { domains } = buildSynthesis([triggered('Prepare the shipment', 'shipping', ['nominal', 'inputDown'])]);

    expect(domains.find((d) => d.domain === 'shipping')).toMatchObject({ actions: 1, coveredCases: 2, totalCases: 2 });
  });

  // The reaction's partners are its dependencies, as an action's: the question names the partner, and is asked once.
  it('asks about a use case whose reaction was never tested with its partner down, naming the partner', () => {
    const reaction = { ...triggered('Mail the order confirmation', 'notification', ['nominal']), dependencies: [{ system: 'customers', family: 'partner' as const, failureTested: false, ops: ['readAddress'] }] };

    const { questions } = buildSynthesis([reaction]);

    expect(questions).toEqual([{ action: 'Mail the order confirmation', kind: 'dependency', system: 'customers', family: 'partner' }]);
  });
});

describe('buildSynthesis — the events in the score', () => {
  it('gives a service that only reacts to events a score', () => {
    const { score } = buildSynthesis([action({ name: 'Mail the deletion', cases: [], eventCases: eventChecklist(['nominal', 'inputDown']) })]);

    expect(score).toMatchObject({ coveredCases: 2, totalCases: 2, percent: 100, actions: 1 });
  });
});

describe('the use cases behind the counts of the home', () => {
  it('names the use cases that test only the nominal case, those the count counts', () => {
    const actions = [
      action({ name: 'Nominal only', cases: checklist(['nominal']) }),
      action({ name: 'Nominal and forbidden', cases: checklist(['nominal', 'forbidden']) }),
      action({ name: 'Untested', cases: checklist([]) }),
    ];

    expect(onlyNominalUseCasesOf(actions)).toEqual(['Nominal only']);
  });

  it('lists by use case the expected cases no scenario writes, a case written but not proven left out, a raw request out of it', () => {
    const writtenNotProven = checklist(['nominal']).map((entry) => (entry.kind === 'forbidden' ? { ...entry, written: true } : entry));
    const actions = [
      action({ name: 'Cancel an order', cases: writtenNotProven }),
      action({ name: 'Everything', cases: checklist(EXPECTED_CASES) }),
      action({ name: 'Close a session', cases: [], eventCases: eventChecklist(['nominal']) }),
      action({ name: 'GET /orders', constant: null, cases: checklist([]) }),
    ];

    expect(unwrittenCasesOf(actions)).toEqual([
      { useCase: 'Cancel an order', cases: EXPECTED_CASES.filter((kind) => kind !== 'nominal' && kind !== 'forbidden') },
      { useCase: 'Close a session', cases: EXPECTED_EVENT_CASES.filter((kind) => kind !== 'nominal') },
    ]);
  });

  it('lists apart the cases missing on each trigger of a use case, and those of a screen, marked as such', () => {
    const onTrigger = (trigger: string) => checklist(['nominal']).map((entry) => ({ ...entry, trigger }));
    const actions = [
      action({ name: 'Cancel an order', cases: [...onTrigger('current'), ...onTrigger('legacy')] }),
      action({
        name: 'Browse the catalog',
        cases: [],
        uiCases: [
          { kind: 'nominal', expected: true, covered: true, written: true, scenarios: 1 },
          { kind: 'outage', expected: true, covered: false, written: false, scenarios: 0 },
        ] as never,
      }),
    ];
    const missing = EXPECTED_CASES.filter((kind) => kind !== 'nominal');

    expect(unwrittenCasesOf(actions)).toEqual([
      { useCase: 'Cancel an order', cases: missing, trigger: 'current' },
      { useCase: 'Cancel an order', cases: missing, trigger: 'legacy' },
      { useCase: 'Browse the catalog', cases: ['outage'], ofTheScreen: true },
    ]);
  });
});
