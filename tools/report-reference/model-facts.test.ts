import { describe, expect, it } from 'vitest';
import type { ReportModel } from '../../packages/cucumber/src/model/judgements/project/model';
import { modelFacts } from './model-facts';

const branch = {
  actor: 'customer',
  facts: [] as string[],
  roles: [] as string[],
  rolesExplicit: false,
  scope: [] as string[],
  scopeExplicit: false,
  scopeKind: null,
  outcomes: ['200', '400'],
  scenarios: 2,
  played: [{ feature: 'features/order-history.feature', scenario: 'added', key: 'order-history.feature:5|added' }],
  authentications: [] as string[],
};

const caseEntry = { expected: true, facts: [], authentications: [], outcomes: [], scenarios: 0 };

function model(overrides: Partial<Record<keyof ReportModel, unknown>> = {}): ReportModel {
  return {
    project: 'orders',
    corpus: { features: 3, scenarios: 12, actions: 4, scenariosWithoutModel: 0, inheritedScenarios: 5, unnamedActions: 1 },
    actions: [],
    events: [],
    synthesis: { questions: [] },
    execution: null,
    ...overrides,
  } as unknown as ReportModel;
}

describe('modelFacts', () => {
  it('states what a front shows of its pages, so that the reference holds a front too', () => {
    const page = { variable: 'CartPage', kind: 'page', route: '/cart', role: 'cart', regions: [], targets: [], scenarios: ['cart.feature:4|adds'] };
    expect(modelFacts(model({ pages: [page] }))).toContain('page CartPage · /cart crossed by 1');
  });

  it('states the corpus counters', () => {
    expect(modelFacts(model())).toContain('corpus inheritedScenarios · 5');
  });

  it('states how many use cases test only the nominal case, a count a home track shows', () => {
    expect(modelFacts(model({ synthesis: { questions: [], onlyNominal: 21 } }))).toContain('synthesis onlyNominal · 21');
    expect(modelFacts(model()).filter((fact) => fact.startsWith('synthesis '))).toEqual([]);
  });

  it('states an action by its rights, branches, cases, dependencies and effects', () => {
    const facts = modelFacts(
      model({
        actions: [
          {
            name: 'Add a warehouse',
            rights: [
              { actor: 'customer', grant: 'allowed', reason: null },
              { actor: 'visitor', grant: 'refused', reason: 'auth' },
            ],
            branches: [branch, { ...branch, actor: 'customer', roles: ['restricted'], authentications: ['no credentials'], outcomes: ['401'] }],
            cases: [
              { ...caseEntry, kind: 'nominal', covered: true, applies: true },
              { ...caseEntry, kind: 'badRequest', expected: false, covered: true, applies: true },
              { ...caseEntry, kind: 'forbidden', covered: false, applies: true },
              { ...caseEntry, kind: 'notFound', covered: false, applies: false },
              { ...caseEntry, kind: 'unauthenticated', covered: true, applies: false },
            ],
            dependencies: [
              { system: 'accounts:public/order', family: 'partner', failureTested: false, ops: ['readOrders'] },
              { system: 'accounts:public/profile', family: 'partner', failureTested: false, failureSuggested: true, ops: ['readProfile'] },
            ],
            effects: [{ system: 'mail:outbox', label: 'Send a report mail', operation: 'report', family: 'mail', icon: '✉️', generic: false }],
          },
        ],
      }),
    );

    expect(facts).toEqual(
      expect.arrayContaining([
        'right Add a warehouse · customer: allowed',
        'right Add a warehouse · visitor: refused (auth)',
        'branch Add a warehouse · customer → 200, 400',
        'branch Add a warehouse · customer [roles restricted; auth no credentials] → 401',
        'case Add a warehouse · nominal: covered',
        'case Add a warehouse · badRequest: covered',
        'case Add a warehouse · forbidden: uncovered',
        'case Add a warehouse · notFound: not applicable',
        'case Add a warehouse · unauthenticated: observed',
        'dependency Add a warehouse · accounts:public/order: failure untested',
        'dependency Add a warehouse · accounts:public/profile: failure untested · suggested',
        'effect Add a warehouse · mail:outbox report',
      ]),
    );
  });

  it('states a right and a context code no run proved by what they expect and why', () => {
    const unproven = { grant: 'unproven', reason: null, expected: { grant: 'refused', reason: 'role' }, unproven: 'failed' };
    const contexts = [{ actor: 'clerk', roles: ['reader'], scope: [], rolesExplicit: true, scopeExplicit: false, scopeKind: null, outcomes: [{ code: '403', ...unproven }], scenarios: 1 }];
    const action = { name: 'Archive an order', rights: [{ actor: 'clerk', ...unproven }], branches: [], cases: [], dependencies: [], effects: [], contexts };

    const facts = modelFacts(model({ actions: [action] }));

    expect(facts).toContain('right Archive an order · clerk: unproven, expected refused (role), failed');
    expect(facts).toContain('context Archive an order · clerk · roles reader → 403: unproven, expected refused (role), failed');
  });

  it('states the access signal of a use case, and the trigger it was seen on', () => {
    const signalled = { name: 'Cancel an order', rights: [], branches: [], cases: [], dependencies: [], effects: [], contexts: [], accessSignal: 'openWithoutToken' };
    const throughTrigger = { ...signalled, name: 'List the orders', accessTrigger: { name: 'v2', routes: ['GET /v2/orders'] } };

    const facts = modelFacts(model({ actions: [signalled, throughTrigger] }));

    expect(facts).toContain('access Cancel an order · openWithoutToken');
    expect(facts).toContain('access List the orders · openWithoutToken through v2');
  });

  it('states each context of a use case by its roles, scope and relation, and the grant of each code', () => {
    const contexts = [
      { actor: 'clerk', roles: ['reader'], scope: [], rolesExplicit: true, scopeExplicit: false, scopeKind: null, outcomes: [{ code: '403', grant: 'refused', reason: 'role' }], scenarios: 1 },
      {
        actor: 'customer',
        roles: [],
        scope: ['another account'],
        rolesExplicit: false,
        scopeExplicit: true,
        scopeKind: 'ownership',
        scopeRelation: 'outOfScope',
        outcomes: [{ code: '204', grant: 'possibleLeak', reason: null }],
        scenarios: 1,
      },
    ];
    const action = { name: 'Remove a warehouse', rights: [], branches: [], cases: [], dependencies: [], effects: [], contexts };

    const facts = modelFacts(model({ actions: [action] }));

    expect(facts).toContain('context Remove a warehouse · clerk · roles reader → 403: refused (role)');
    expect(facts).toContain('context Remove a warehouse · customer · scope another account (ownership); out of scope → 204: possibleLeak');
  });

  it('states written a case its access does not owe that a scenario writes and the run does not prove', () => {
    const facts = modelFacts(
      model({
        actions: [
          {
            name: 'Add a warehouse',
            rights: [],
            branches: [],
            cases: [{ ...caseEntry, kind: 'forbidden', covered: false, applies: false, written: true, proof: 'notPlayed' }],
            dependencies: [],
            effects: [],
          },
        ],
      }),
    );

    expect(facts).toContain('case Add a warehouse · forbidden: written');
  });

  it('states the cases of each trigger of a use case apart', () => {
    const facts = modelFacts(
      model({
        actions: [
          {
            name: 'List the inbox',
            rights: [],
            branches: [],
            cases: [
              { ...caseEntry, kind: 'nominal', covered: true, applies: true, trigger: 'V2' },
              { ...caseEntry, kind: 'nominal', covered: false, applies: true, trigger: 'deprecated' },
            ],
            dependencies: [],
            effects: [],
          },
        ],
      }),
    );

    expect(facts).toEqual(expect.arrayContaining(['case List the inbox · V2 · nominal: covered', 'case List the inbox · deprecated · nominal: uncovered']));
  });

  it('states the use cases of an event, their event cases and the questions of the synthesis', () => {
    const facts = modelFacts(
      model({
        events: [{ id: 'ShipmentCreated', topic: 'shipping', domain: 'shipping', scenarios: 1, reactions: [], covered: true, useCases: ['Notify the customer'] }],
        actions: [
          {
            name: 'Notify the customer',
            rights: [],
            branches: [],
            cases: [],
            eventCases: [{ kind: 'nominal', expected: true, covered: true, scenarios: 1 }],
            dependencies: [],
            effects: [],
          },
        ],
        synthesis: {
          questions: [
            { action: 'Add a warehouse', kind: 'dependency', system: 'accounts:public/order', family: 'partner' },
            { action: 'Close a shipment', kind: 'case', caseKind: 'forbidden' },
          ],
        },
      }),
    );

    expect(facts).toEqual(
      expect.arrayContaining([
        'event ShipmentCreated · triggers Notify the customer',
        'case Notify the customer · event nominal: covered',
        'question Add a warehouse · dependency accounts:public/order',
        'question Close a shipment · case forbidden',
      ]),
    );
  });

  it('states each scenario run by its status, its unmeasured effects and its stubs never called', () => {
    const facts = modelFacts(
      model({
        execution: {
          byScenario: {
            'warehouse.feature:3|created': {
              status: 'passed',
              durationMs: 31.5,
              traceId: 'b926a4222f1f264366a625ba1bc105dd',
              silentEffects: [{ system: 'db:shipping.shipment', change: { kind: 'countChange', delta: 2 }, samples: ['{"id":"84ef"}'] }],
              uncalledStubs: ['carrier:tracking-api:findParcel'],
            },
          },
        },
      }),
    );

    expect(facts).toEqual(
      expect.arrayContaining([
        'scenario warehouse.feature:3|created · passed',
        'unmeasured warehouse.feature:3|created · db:shipping.shipment (count +2)',
        'uncalled warehouse.feature:3|created · carrier:tracking-api:findParcel',
      ]),
    );
  });

  // Durations, trace ids and samples change at every run: a reference holding them would never match.
  it('keeps nothing that changes from one run to the next', () => {
    const facts = modelFacts(
      model({
        execution: {
          byScenario: {
            'a.feature:3|x': { status: 'passed', durationMs: 31.5, traceId: 'b926a4222f1f', silentEffects: [{ system: 's', change: { kind: 'entries', count: 1 }, samples: ['{"secret":1}'] }] },
          },
        },
      }),
    ).join('\n');

    expect(facts).not.toMatch(/31\.5|b926a4222f1f|secret/);
  });

  it('sorts its facts, whatever the order of the model', () => {
    const facts = modelFacts(model());

    expect(facts).toEqual([...facts].sort());
  });
});
