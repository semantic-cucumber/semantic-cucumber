import { describe, expect, it } from 'vitest';

import type { ReportModel } from '../../packages/cucumber/src/model/judgements/project/model';
import {
  answerRead,
  actionShown,
  caseLost,
  caseShown,
  changeShown,
  contextShown,
  dependencyShown,
  effectShown,
  eventCaseShown,
  screenCaseShown,
  holeShown,
  holesOf,
  inputShown,
  newHoleShownFor,
  noDependencyShown,
  noHoleShown,
  noUncalledStubShown,
  otherReactionShown,
  playedThrough,
  scenariosNotPassed,
  questionAsked,
  rightShown,
  showsSystem,
  stoppedEarly,
  uncalledStubShown,
  undeclaredEverywhere,
  undeclaredShown,
} from './expectations';

const model = {
  project: '@demo-shop/customers',
  scenarios: [
    {
      scenario: 'A customer deletes the account [mutant m1]',
      key: 'a.feature:9|A customer deletes the account [mutant m1]',
      inputs: [{ system: 'db:customers', family: 'database', ops: ['customers'], failing: false }],
      effects: [],
      stateChanges: [{ system: 'db:customers', family: 'database', label: 'customers.updated', key: 'db:customers.customers.updated' }],
    },
    {
      scenario: 'A customer deletes the account [control m1]',
      key: 'a.feature:3|A customer deletes the account [control m1]',
      inputs: [],
      effects: [{ system: 'bus:customers', family: 'event', label: 'customers' }],
      stateChanges: [],
    },
    { scenario: 'Not played', key: 'a.feature:20|Not played', inputs: [], effects: [], stateChanges: [] },
  ],
  execution: {
    byScenario: {
      'a.feature:9|A customer deletes the account [mutant m1]': {
        status: 'passed',
        silentEffects: [{ system: 'bus:customers', change: { kind: 'added' } }],
        uncalledStubs: ['carrier:cancelLabel'],
        consumedQueries: [{ system: 'inventory:reservations:reserveStock', change: { kind: 'entries', count: 1 }, samples: ['{"responseBody":"{\\"outcome\\":\\"RESERVED\\"}"}'] }],
      },
      'a.feature:3|A customer deletes the account [control m1]': { status: 'failed' },
    },
  },
  actions: [
    {
      name: 'Create an account',
      cases: [
        { kind: 'nominal', expected: true, applies: true, covered: true },
        { kind: 'unauthenticated', expected: true, applies: true, covered: false },
        { kind: 'notFound', expected: true, applies: false, covered: false },
      ],
      dependencies: [{ system: 'db:customers', family: 'database', failureTested: false, ops: [] }],
    },
  ],
} as unknown as ReportModel;

const mutant = { model, scenario: 'A customer deletes the account [mutant m1]' };
const control = { model, scenario: 'A customer deletes the account [control m1]' };

describe('what an expectation reads of a scenario in the report', () => {
  it('sees an unasserted effect on a system, named whole or by its facet', () => {
    expect(holeShown(mutant, 'bus:customers')).toBeUndefined();
    expect(holeShown(mutant, 'db:customers')).toBe('No unasserted effect on db:customers in "A customer deletes the account [mutant m1]"; the report shows bus:customers.');
    expect(noHoleShown(control, 'bus:customers')).toBeUndefined();
    expect(noHoleShown(mutant, 'bus:customers')).toMatch(/already shows an unasserted effect on bus:customers/);
  });

  it('sees an uncalled stub', () => {
    expect(uncalledStubShown(mutant, 'carrier:cancelLabel')).toBeUndefined();
    expect(uncalledStubShown(control, 'carrier:cancelLabel')).toMatch(/the report shows none/);
    expect(noUncalledStubShown(mutant, 'carrier:cancelLabel')).toMatch(/already shows the uncalled stub/);
  });

  it('sees an input and an effect, a state change included', () => {
    expect(inputShown(mutant, 'db:customers')).toBeUndefined();
    expect(inputShown(control, 'db:customers')).toMatch(/its inputs are none/);
    expect(effectShown(mutant, 'db:customers.customers')).toBeUndefined();
    expect(effectShown(control, 'bus:customers')).toBeUndefined();
  });

  it('refuses to judge a scenario that did not pass', () => {
    expect(playedThrough(mutant, 'mutant')).toBeUndefined();
    expect(playedThrough(control, 'control')).toMatch(/did not pass \(failed\)/);
  });

  it('says which step broke the scenario it refuses to judge, and why', () => {
    const run = { status: 'failed', steps: [{ text: 'Then the cart is empty', status: 'failed', message: 'Expected 0 lines' }] };
    const broken = { ...model, execution: { byScenario: { [model.scenarios[0]!.key]: run } } } as unknown as ReportModel;

    expect(playedThrough({ model: broken, scenario: mutant.scenario }, 'mutant')).toBe(
      'The mutant "A customer deletes the account [mutant m1]" did not pass (failed): nothing can be judged on it. It broke on: Then the cart is empty — Expected 0 lines',
    );
  });

  it('says which hook failed when the scenario broke before or after its steps', () => {
    const run = { status: 'failed', steps: [{ text: 'Given a cart', status: 'skipped' }], failedHooks: [{ kind: 'before', message: 'Database unreachable' }] };
    const broken = { ...model, execution: { byScenario: { [model.scenarios[0]!.key]: run } } } as unknown as ReportModel;

    expect(playedThrough({ model: broken, scenario: mutant.scenario }, 'mutant')).toBe(
      'The mutant "A customer deletes the account [mutant m1]" did not pass (failed): nothing can be judged on it. It broke on: before hook — Database unreachable',
    );
  });

  it('reads what the act read from a system, an answer saying a fragment', () => {
    expect(answerRead(mutant, 'inventory:reservations', 'RESERVED')).toBeUndefined();
    expect(answerRead(mutant, 'inventory:reservations', 'SHORTAGE')).toBe('What "A customer deletes the account [mutant m1]" read from inventory:reservations does not say SHORTAGE.');
    expect(answerRead(mutant, 'catalog:products', 'x')).toBe('Nothing read from catalog:products in "A customer deletes the account [mutant m1]".');
  });

  it('says when the scenario is not in the report, or was not played', () => {
    expect(() => holeShown({ model, scenario: 'Nobody' }, 'x')).toThrow(/No scenario named "Nobody"/);
    expect(() => holeShown({ model, scenario: 'Not played' }, 'x')).toThrow(/was not played/);
  });
});

describe('what an expectation reads of the whole report', () => {
  it('finds an action by its description, and lists the others when it is missing', () => {
    expect(actionShown(model, 'Create an account')).toBeUndefined();
    expect(actionShown(model, "Read a customer's account")).toBe('No action "Read a customer\'s account" in the report; it lists Create an account.');
  });

  it('reads a case as covered, missing or n/a', () => {
    expect(caseShown(model, 'Create an account', 'nominal', 'covered')).toBeUndefined();
    expect(caseShown(model, 'Create an account', 'unauthenticated', 'missing')).toBeUndefined();
    expect(caseShown(model, 'Create an account', 'notFound', 'n/a')).toBeUndefined();
    expect(caseShown(model, 'Create an account', 'unauthenticated', 'n/a')).toBe('The case unauthenticated of "Create an account" is missing, not n/a.');
  });

  it('reads a case its access does not owe, once a scenario covers it, as observed', () => {
    const refused = { actions: [{ name: 'Cancel an order', cases: [{ kind: 'forbidden', expected: true, applies: false, covered: true }] }] } as unknown as ReportModel;

    expect(caseShown(refused, 'Cancel an order', 'forbidden', 'observed')).toBeUndefined();
  });

  // The score counts a case expected and possible (isDecidable): one possible but not expected is never « missing ».
  it('reads a case possible but not expected as its scenarios left it, never as missing nor covered', () => {
    const unexpected = {
      actions: [
        {
          name: 'Place an order',
          cases: [
            { kind: 'badRequest', expected: false, applies: true, covered: false },
            { kind: 'conflict', expected: false, applies: true, covered: true },
          ],
        },
      ],
    } as unknown as ReportModel;

    expect(caseShown(unexpected, 'Place an order', 'badRequest', 'n/a')).toBeUndefined();
    expect(caseShown(unexpected, 'Place an order', 'conflict', 'observed')).toBeUndefined();
  });

  it('reads a case its access does not owe, written by a scenario that proved nothing, as written', () => {
    const written = { actions: [{ name: 'Cancel an order', cases: [{ kind: 'forbidden', expected: true, applies: false, covered: false, written: true, proof: 'notPlayed' }] }] } as unknown as ReportModel;

    expect(caseShown(written, 'Cancel an order', 'forbidden', 'written')).toBeUndefined();
    expect(caseShown(written, 'Cancel an order', 'forbidden', 'n/a')).toBe('The case forbidden of "Cancel an order" is written, not n/a.');
  });

  it('reads a dependency and whether its failure is tested', () => {
    expect(dependencyShown(model, 'Create an account', 'db:customers')).toBeUndefined();
    expect(dependencyShown(model, 'Create an account', 'db:customers', { failureTested: true })).toMatch(/is not tested/);
    expect(dependencyShown(model, 'Create an account', 'db:customers', { failureSuggested: true })).toBe('The failure of db:customers is not suggested for "Create an account".');
    expect(noDependencyShown(model, 'Create an account', 'db:customers')).toMatch(/still a dependency/);
  });

  it('reads the role of a dependency, an unqualified one said so', () => {
    expect(dependencyShown(model, 'Create an account', 'db:customers', { role: 'read' })).toBe('db:customers is unqualified for "Create an account", not read.');
  });

  it('measures how far a figure moved between two runs', () => {
    expect(changeShown(14, 13, -1)).toBeUndefined();
    expect(changeShown(14, 14, -1)).toBe('The figure moved by 0 (14 → 14), not by -1.');
    expect(changeShown('a', 1, 0)).toMatch(/not a number/);
  });
});

describe('what an expectation reads of the rights, the events and the questions', () => {
  const withMore = {
    ...model,
    actions: [
      { name: 'Track a parcel', cases: [], dependencies: [], rights: [{ actor: 'customer', grant: 'allowed', reason: null }, { actor: 'merchant', grant: 'refused', reason: null }] },
      {
        name: 'Stop the shipment',
        cases: [],
        dependencies: [],
        rights: [],
        eventCases: [
          { kind: 'nominal', expected: true, covered: true },
          { kind: 'inputDown', expected: true, covered: false },
          { kind: 'ignored', expected: false, covered: false },
          { kind: 'eventRejected', expected: false, covered: true },
        ],
      },
      {
        name: 'Cancel an order',
        cases: [],
        dependencies: [],
        rights: [],
        uiCases: [
          { kind: 'nominal', expected: true, covered: true },
          { kind: 'unauthenticated', expected: true, covered: false },
          { kind: 'businessRefusal', expected: false, covered: true },
        ],
      },
    ],
    events: [{ id: 'OrderCancelled', useCases: ['Stop the shipment'] }],
    synthesis: { questions: [{ action: 'Track a parcel', kind: 'case', caseKind: 'unauthenticated' }, { action: 'Hand over', kind: 'dependency', system: 'carrier:labels', family: 'partner' }] },
  } as unknown as ReportModel;

  it('reads a right as allowed, refused, or unknown when no scenario plays the actor there', () => {
    expect(rightShown(withMore, 'Track a parcel', 'customer', 'allowed')).toBeUndefined();
    expect(rightShown(withMore, 'Track a parcel', 'merchant', 'refused')).toBeUndefined();
    expect(rightShown(withMore, 'Track a parcel', 'visitor', 'unknown')).toBeUndefined();
    expect(rightShown(withMore, 'Track a parcel', 'visitor', 'refused')).toBe('The right of visitor on "Track a parcel" is unknown, not refused.');
  });

  it('reads a right no run proved by what it expects and why, when asked', () => {
    const unproven = { actor: 'clerk', grant: 'unproven', reason: null, expected: { grant: 'refused', reason: 'role' }, unproven: 'failed' };
    const report = { ...withMore, actions: [{ ...withMore.actions[0]!, name: 'Archive an order', rights: [unproven] }] } as unknown as ReportModel;

    expect(rightShown(report, 'Archive an order', 'clerk', 'unproven', undefined, { expected: 'refused', because: 'failed' })).toBeUndefined();
    expect(rightShown(report, 'Archive an order', 'clerk', 'unproven', undefined, { expected: 'allowed', because: 'failed' })).toBe(
      'The right of clerk on "Archive an order" expects refused because failed, not allowed because failed.',
    );
  });

  it('judges the reason of a refusal only when one is asked for', () => {
    expect(rightShown(withMore, 'Track a parcel', 'merchant', 'refused', null)).toBeUndefined();
    expect(rightShown(withMore, 'Track a parcel', 'merchant', 'refused', 'auth')).toBe(
      'The right of merchant on "Track a parcel" is refused for the reason none, not auth.',
    );
  });

  it('reads a screen case of a use case as covered, missing, observed when a scenario covers it unexpected, or n/a', () => {
    expect(screenCaseShown(withMore, 'Cancel an order', 'nominal', 'covered')).toBeUndefined();
    expect(screenCaseShown(withMore, 'Cancel an order', 'unauthenticated', 'missing')).toBeUndefined();
    expect(screenCaseShown(withMore, 'Cancel an order', 'businessRefusal', 'observed')).toBeUndefined();
    expect(screenCaseShown(withMore, 'Cancel an order', 'outage', 'n/a')).toBeUndefined();
    expect(screenCaseShown(withMore, 'Cancel an order', 'businessRefusal', 'n/a')).toBe('The screen case businessRefusal of the use case Cancel an order is observed, not n/a.');
    expect(screenCaseShown(withMore, 'Track a parcel', 'nominal', 'covered')).toBe('No use case Track a parcel of the screen in the report; it lists Cancel an order.');
  });

  it('reads an event case of a use case as covered, missing, observed when a scenario covers it unexpected, or n/a', () => {
    expect(eventCaseShown(withMore, 'Stop the shipment', 'nominal', 'covered')).toBeUndefined();
    expect(eventCaseShown(withMore, 'Stop the shipment', 'inputDown', 'missing')).toBeUndefined();
    expect(eventCaseShown(withMore, 'Stop the shipment', 'ignored', 'n/a')).toBeUndefined();
    expect(eventCaseShown(withMore, 'Stop the shipment', 'eventRejected', 'observed')).toBeUndefined();
    expect(eventCaseShown(withMore, 'Track a parcel', 'nominal', 'covered')).toBe(
      'No use case Track a parcel triggered by a message in the report; it lists Stop the shipment.',
    );
  });

  it('finds a question of the synthesis by the fields given, and lists the others when it is missing', () => {
    expect(questionAsked(withMore, { action: 'Hand over', kind: 'dependency', system: 'carrier:labels' })).toBeUndefined();
    expect(questionAsked(withMore, { action: 'Hand over', system: 'db:shipments' })).toBe(
      'No question {"action":"Hand over","system":"db:shipments"} in the synthesis; it asks Track a parcel · case unauthenticated, Hand over · dependency carrier:labels.',
    );
  });
});

describe('the holes a mutation causes', () => {
  function withHoles(name: string, holes: readonly { system: string; systemKey?: string }[], cases: readonly string[] = []) {
    const report = {
      project: 'p',
      scenarios: [{ scenario: name, key: name, inputs: [], effects: [], stateChanges: [], gherkin: [], cases }],
      execution: { byScenario: { [name]: { status: 'passed', silentEffects: holes } } },
      actions: [],
    } as unknown as ReportModel;
    return { model: report, scenario: name };
  }

  it('reads a call to a partner by the key a step names it with', () => {
    const subject = withHoles('S', [{ system: 'inventory:reservations → reserveStock', systemKey: 'inventory:reservations' }]);

    expect(holesOf(subject)).toEqual(['inventory:reservations → reserveStock', 'inventory:reservations:reserveStock', 'inventory:reservations']);
    expect(holeShown(subject, 'inventory:reservations:reserveStock')).toBeUndefined();
  });

  it('counts only the holes the control does not show, so that a hole left on purpose proves nothing', () => {
    const control = withHoles('S [control m1]', [{ system: 'db:catalog.priceHistory' }]);

    expect(newHoleShownFor(withHoles('S [mutant m1]', [{ system: 'db:catalog.priceHistory' }, { system: 'db:catalog.products' }]), control, 'db:catalog')).toBeUndefined();
    expect(newHoleShownFor(withHoles('S [mutant m1]', [{ system: 'db:catalog.priceHistory' }]), control, 'db:catalog')).toBe(
      'No new unasserted effect on db:catalog in "S [mutant m1]"; it shows none beyond its control.',
    );
  });

  it('says that a status landing in no case cannot uncover one', () => {
    expect(caseLost(withHoles('S [mutant m1]', []), withHoles('S [control m1]', [], ['undetermined']))).toBe(
      'The status of "S [control m1]" lands in no case (undetermined): removing it cannot uncover one.',
    );
  });
});

describe('what an expectation reads of the Context section of an action', () => {
  const withContexts = {
    ...model,
    actions: [
      {
        name: 'Track the parcel of an order',
        cases: [],
        dependencies: [],
        rights: [],
        contexts: [
          { roles: ['customer'], access: [], resourceScope: [], scopeRelation: 'inScope', outcomes: [{ code: '200', grant: 'allowed', reason: null }] },
          { roles: ['customer'], access: [], resourceScope: [], scopeRelation: 'outOfScope', outcomes: [{ code: '404', grant: 'refused', reason: null }] },
        ],
      },
    ],
  } as unknown as ReportModel;

  it('finds a line by its place against the scope, its code and how it reads', () => {
    expect(contextShown(withContexts, 'Track the parcel of an order', { scope: 'in scope', code: '200', grant: 'allowed' })).toBeUndefined();
    expect(contextShown(withContexts, 'Track the parcel of an order', { scope: 'out of scope', code: '404', grant: 'refused' })).toBeUndefined();
  });

  it('says what the section shows when the line is not there', () => {
    expect(contextShown(withContexts, 'Track the parcel of an order', { scope: 'out of scope', code: '200', grant: 'allowed' })).toBe(
      'No context "out of scope → 200 allowed" for "Track the parcel of an order"; it shows inScope → 200 allowed, outOfScope → 404 refused.',
    );
  });
});

describe('a mutant meant to stop before its end', () => {
  it('is judged once it failed, and refused when it passed', () => {
    expect(stoppedEarly({ model, scenario: 'A customer deletes the account [control m1]' })).toBeUndefined();
    expect(stoppedEarly({ model, scenario: 'A customer deletes the account [mutant m1]' })).toBe(
      'The mutant "A customer deletes the account [mutant m1]" passed: it was meant to stop before its end.',
    );
  });
});

describe('what an expectation reads of a scenario an event triggered', () => {
  const reacted = {
    project: 'p',
    scenarios: [{ scenario: 'A new customer is welcomed', key: 'k' }],
    execution: { byScenario: { k: { status: 'passed', otherReactions: [{ system: 'cache:notified.notified', systemKey: 'cache:notified' }] } } },
  } as unknown as ReportModel;

  it('reads what no phrase checked as another reaction, by its system or a part of it', () => {
    expect(otherReactionShown({ model: reacted, scenario: 'A new customer is welcomed' }, 'cache:notified')).toBeUndefined();
    expect(otherReactionShown({ model: reacted, scenario: 'A new customer is welcomed' }, 'mail:outbox')).toBe(
      'No other reaction on mail:outbox in "A new customer is welcomed"; the report shows cache:notified.notified, cache:notified.',
    );
  });
});

describe('what the run saw that nothing declares', () => {
  const touched = {
    project: '@demo-shop/orders',
    scenarios: [
      { scenario: 'Support refunds a cancelled order', key: 'r.feature:11|Support refunds a cancelled order' },
      { scenario: 'Support cannot refund an order still confirmed', key: 'r.feature:26|Support cannot refund an order still confirmed' },
    ],
    execution: {
      byScenario: {
        'r.feature:11|Support refunds a cancelled order': {
          status: 'passed',
          undeclaredCalls: [{ method: 'POST', path: '/refunds', count: 1 }],
          undeclaredTables: [{ database: 'default', table: 'refund_log', countChange: 1 }],
        },
        'r.feature:26|Support cannot refund an order still confirmed': { status: 'passed' },
      },
    },
  } as unknown as ReportModel;

  it('reads a route called and a table written that nothing declares, by method and path or by table', () => {
    expect(undeclaredShown({ model: touched, scenario: 'Support refunds a cancelled order' }, 'POST /refunds')).toBeUndefined();
    expect(undeclaredShown({ model: touched, scenario: 'Support refunds a cancelled order' }, 'refund_log')).toBeUndefined();
  });

  it('says what the scenario shows instead', () => {
    expect(undeclaredShown({ model: touched, scenario: 'Support cannot refund an order still confirmed' }, 'POST /refunds')).toBe(
      'Nothing undeclared named POST /refunds in "Support cannot refund an order still confirmed"; the report shows none.',
    );
  });

  it('lists across the suite every scenario with what it touched that nothing declares', () => {
    expect(undeclaredEverywhere(touched)).toEqual(['Support refunds a cancelled order: POST /refunds, refund_log']);
  });
});

describe('a system named as the report shows it', () => {
  it('is the table of a facet shown beside it, as a table some of whose facets a phrase read is', () => {
    expect(showsSystem('db:audit.events', 'db:audit.events / db:audit.events.created')).toBe(true);
    expect(showsSystem('db:orders', 'db:audit.events / db:audit.events.created')).toBe(false);
  });

  it('is the operation of an API shown with its arrow', () => {
    expect(showsSystem('inventory:reservations:reserveStock', 'inventory:reservations → reserveStock')).toBe(true);
  });
});

describe('the scenarios of a run that did not pass', () => {
  const runWith = (byScenario: Record<string, unknown>) => ({ execution: { byScenario } }) as unknown as ReportModel;

  it('names each one, a variant by its way, with its status and the step that broke', () => {
    const run = runWith({
      'cart.feature:4|A customer adds a product': { status: 'passed' },
      'cart.feature:9|A customer empties the cart': { status: 'failed', steps: [{ text: 'Given a cart', status: 'passed' }, { text: 'Then the cart is empty', status: 'failed', message: 'Expected 0 lines' }] },
      'cart.feature:4|A customer adds a product · via the catalog': { status: 'undefined', steps: [{ text: 'When the customer picks it', status: 'undefined' }] },
    });

    expect(scenariosNotPassed(run)).toEqual([
      { key: 'cart.feature:9|A customer empties the cart', status: 'failed', brokenStep: 'Then the cart is empty — Expected 0 lines' },
      { key: 'cart.feature:4|A customer adds a product · via the catalog', status: 'undefined', brokenStep: 'When the customer picks it' },
    ]);
  });

  it('names no step when none broke, as when a hook failed before the first one', () => {
    const run = runWith({ 'cart.feature:9|A customer empties the cart': { status: 'failed', steps: [{ text: 'Given a cart', status: 'skipped' }] } });

    expect(scenariosNotPassed(run)).toEqual([{ key: 'cart.feature:9|A customer empties the cart', status: 'failed' }]);
  });
});
