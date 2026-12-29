import { describe, expect, it } from 'vitest';
import type { ActionEntry } from '../../../../../../../../../src/model/judgements/project/model';
import { useCaseSheetOf, type UseCaseSheetModel } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/use-cases/sheet/use-case-sheet';
import { inEnglish } from '../../../../home/in-english';

const useCase = (over: Partial<ActionEntry> & Pick<ActionEntry, 'name'>): ActionEntry =>
  ({ constant: null, domain: 'order', branches: [], rights: [], contexts: [], effects: [], cases: [], dependencies: [], ...over }) as ActionEntry;

const writtenCase = (over: Record<string, unknown>) => ({
  expected: true,
  covered: false,
  applies: true,
  outcomes: [],
  facts: [],
  authentications: [],
  scenarios: 0,
  ...over,
});

const placeOrder = useCase({
  name: 'Place an order',
  constant: 'PLACE_ORDER',
  rights: [
    { actor: 'customer', grant: 'allowed', reason: null },
    { actor: 'visitor', grant: 'refused', reason: 'auth' },
    { actor: 'billing', grant: 'refused', reason: 'role' },
    { actor: 'admin', grant: 'refused', reason: null },
    { actor: 'auditor', grant: 'inconclusive', reason: null },
  ],
  contexts: [
    {
      roles: ['clerk'],
      access: [],
      resourceScope: [],
      rolesExplicit: true,
      scopeExplicit: false,
      outcomes: [
        { code: '201', grant: 'allowed', reason: null },
        { code: '403', grant: 'refused', reason: 'role' },
      ],
      scenarios: 2,
    },
    {
      roles: [],
      access: [],
      resourceScope: ['the order {id} of {owner}'],
      rolesExplicit: false,
      scopeExplicit: true,
      scopeRelation: 'outOfScope',
      outcomes: [
        { code: '200', grant: 'possibleLeak', reason: null },
        { code: '404', grant: 'refused', reason: 'scope' },
        { code: '204', grant: 'neutralised', reason: null },
      ],
      scenarios: 2,
    },
    {
      roles: [],
      access: ['warehouse A'],
      resourceScope: [],
      rolesExplicit: false,
      scopeExplicit: true,
      scopeRelation: 'inScope',
      outcomes: [
        { code: '200', grant: 'unmeasured', reason: null },
        { code: '401', grant: 'refused', reason: 'auth' },
        { code: '409', grant: 'inconclusive', reason: null },
      ],
      scenarios: 1,
    },
    { roles: [], access: [], resourceScope: [], rolesExplicit: true, scopeExplicit: false, outcomes: [{ code: '500', grant: 'refused', reason: null }], scenarios: 1 },
    { roles: [], access: [], resourceScope: [], rolesExplicit: false, scopeExplicit: false, outcomes: [{ code: '201', grant: 'allowed', reason: null }], scenarios: 1 },
  ],
  effects: [
    { family: 'mail', label: 'Mail', system: 'mail:outbox', generic: false },
    { family: 'event', label: 'Event', system: 'bus:orders', generic: true },
  ],
  cases: [
    writtenCase({
      kind: 'nominal',
      covered: true,
      written: true,
      outcomes: ['201'],
      facts: ['an order of 3 items'],
      authentications: ['a customer token'],
      scenarios: 2,
      trigger: 'placeOrder',
      triggerRoutes: ['POST /orders', 'POST /orders'],
    }),
    writtenCase({ kind: 'badRequest', expected: false, covered: true, written: true, outcomes: ['400'], scenarios: 1, trigger: 'placeOrder', triggerRoutes: ['POST /orders'] }),
    writtenCase({ kind: 'notFound', written: false, applies: false, trigger: 'placeOrder' }),
    writtenCase({ kind: 'forbidden', written: true, proof: 'failed', outcomes: ['403'], scenarios: 1, trigger: 'placeOrderAgain', triggerRoutes: ['PUT /orders/{id}'] }),
    writtenCase({ kind: 'unauthenticated', written: true, proof: 'notPlayed', trigger: 'placeOrderAgain', triggerRoutes: ['PUT /orders/{id}'] }),
    writtenCase({ kind: 'conflict' }),
    writtenCase({ kind: 'tooManyRequests', expected: false, covered: true, written: true, outcomes: ['429'], scenarios: 1 }),
    writtenCase({ kind: 'serverError', written: false, applies: false }),
  ],
  eventCases: [
    { kind: 'nominal', expected: true, covered: true, written: true, scenarios: 1 },
    { kind: 'inputDown', expected: true, covered: false, written: true, proof: 'notPlayed', scenarios: 0 },
    { kind: 'eventRejected', expected: false, covered: false, scenarios: 0 },
    { kind: 'ignored', expected: false, covered: true, scenarios: 2 },
  ],
  dependencies: [
    { system: 'payments:api', family: 'partner', failureTested: true, ops: ['charge', 'refund'], role: 'read-written' },
    { system: 'mail:outbox', family: 'mail', failureTested: false, failurePosed: 'missed', ops: ['send'] },
    { system: 'db:orders', family: 'database', failureTested: false, ops: ['insert'], role: 'written' },
    { system: 'carrier:api', failureTested: false, failurePosed: 'unverified', ops: ['book'] } as unknown as ActionEntry['dependencies'][number],
  ],
} as unknown as ActionEntry);

const mailConfirmation = useCase({
  name: 'Mail the order confirmation',
  eventCases: [
    { kind: 'nominal', expected: true, covered: false, written: false, scenarios: 0 },
    { kind: 'ignored', expected: false, covered: false, scenarios: 0 },
  ],
} as unknown as ActionEntry);

const feature = 'features/order/place.feature';
const model: UseCaseSheetModel = {
  actions: [placeOrder, mailConfirmation],
  scenarios: [
    { key: 'place:3', feature, scenario: 'Places an order', actions: ['Place an order'] },
    { key: 'place:9', feature, scenario: 'Places an order paid later', actions: ['Place an order', 'Mail the order confirmation'] },
    { feature, scenario: 'Places an order on an event', actions: ['Place an order'] },
    { key: 'other:1', feature, scenario: 'Reads the stock', actions: ['Read the stock'] },
  ],
  execution: {
    stacks: ['orders,payments', 'orders'],
    byScenario: {
      'place:3': { undeclaredTables: [{ database: 'db:orders', table: 'audit' }], undeclaredCalls: [{ method: 'GET', path: '/rates' }], unverifiedCalls: { authentication: [], duringLoading: [{ method: 'GET', path: '/flags' }], afterOpening: [] } },
      'place:9': {
        undeclaredTables: [
          { database: 'db:orders', table: 'audit' },
          { database: 'db:billing', table: 'audit' },
        ],
        undeclaredCalls: [
          { method: 'GET', path: '/rates' },
          { method: 'POST', path: '/rates' },
        ],
        unverifiedCalls: {
          authentication: [{ method: 'POST', path: '/token' }],
          duringLoading: [{ method: 'GET', path: '/flags' }],
          afterOpening: [{ method: 'GET', path: '/inbox' }],
        },
      },
      'place.feature|Places an order on an event': { receivedEvents: [{}], undeclaredTables: [{ database: 'db:orders', table: 'outbox' }] },
      'other:1': { undeclaredCalls: [{ method: 'GET', path: '/stock' }], unverifiedCalls: { authentication: [{ method: 'GET', path: '/session' }], duringLoading: [], afterOpening: [] } },
    },
  },
};

describe('the head and the figures of the sheet of a use case', () => {
  it('tells its domain, its name, its constant, and counts its scenarios, its cases and its dependencies, the cases left out said apart', () => {
    const sheet = useCaseSheetOf(placeOrder, model);
    expect(inEnglish({ domain: sheet.domain, name: sheet.name, constant: sheet.constant, figures: sheet.figures })).toEqual({
      domain: 'order',
      name: 'Place an order',
      constant: 'PLACE_ORDER',
      figures: {
        scenarios: 3,
        coveredCases: 2,
        expectedCases: 6,
        split: { scored: ['2 covered', '3 written, not proven', '1 not covered'], leftOut: ['2 not applicable'] },
        dependencies: { tested: 1, owed: 3 },
      },
    });
  });

  it('asks to name a use case without a constant, and counts its event cases alone', () => {
    const sheet = useCaseSheetOf(mailConfirmation, model);
    expect(inEnglish({ constant: sheet.constant, figures: sheet.figures })).toEqual({ figures: { scenarios: 1, coveredCases: 0, expectedCases: 1 } });
  });

  it('says the missing cases beside the covered ones when none is unproven', () => {
    const lone = useCase({
      name: 'Cancel an order',
      cases: [writtenCase({ kind: 'nominal', covered: true }), writtenCase({ kind: 'notFound', applies: false })] as unknown as ActionEntry['cases'],
    });
    expect(inEnglish(useCaseSheetOf(lone, { actions: [lone] }).figures)).toEqual({
      scenarios: 0,
      coveredCases: 1,
      expectedCases: 1,
      split: { scored: ['1 covered', '0 not covered'], leftOut: ['1 not applicable'] },
    });
  });
});

describe('the cases of the sheet of a use case', () => {
  it('lists each case under its trigger with its status, its codes, its context and its scenarios, then its event cases', () => {
    expect(useCaseSheetOf(placeOrder, model).cases).toEqual([
      {
        trigger: { name: 'placeOrder', routes: ['POST /orders'] },
        kind: 'nominal',
        byEvent: false,
        status: 'covered',
        tone: '',
        outcomes: [{ code: '201', tone: 'ok' }],
        facts: ['an order of 3 items'],
        authentications: ['a customer token'],
        scenarios: 2,
      },
      { kind: 'badRequest', byEvent: false, status: 'observed', tone: 'obs', outcomes: [{ code: '400', tone: 'caution' }], facts: [], authentications: [], scenarios: 1 },
      { kind: 'notFound', byEvent: false, status: 'notApplicableNotFound', tone: 'obs', outcomes: [], facts: [], authentications: [], scenarios: 0 },
      {
        trigger: { name: 'placeOrderAgain', routes: ['PUT /orders/{id}'] },
        kind: 'forbidden',
        byEvent: false,
        status: 'failed',
        tone: 'row-miss',
        outcomes: [{ code: '403', tone: 'caution' }],
        facts: [],
        authentications: [],
        scenarios: 1,
      },
      { kind: 'unauthenticated', byEvent: false, status: 'notPlayed', stack: 'orders + payments', tone: 'row-miss', outcomes: [], facts: [], authentications: [], scenarios: 0 },
      { kind: 'conflict', byEvent: false, status: 'untested', tone: 'row-miss', outcomes: [], facts: [], authentications: [], scenarios: 0 },
      { kind: 'tooManyRequests', byEvent: false, status: 'observed', tone: 'obs', outcomes: [{ code: '429', tone: 'caution' }], facts: [], authentications: [], scenarios: 1 },
      { kind: 'serverError', byEvent: false, status: 'notApplicableAccess', tone: 'obs', outcomes: [], facts: [], authentications: [], scenarios: 0 },
      { kind: 'nominal', byEvent: true, status: 'covered', tone: '', outcomes: [], facts: [], authentications: [], scenarios: 1 },
      { kind: 'inputDown', byEvent: true, status: 'notPlayed', stack: 'orders + payments', tone: 'row-miss', outcomes: [], facts: [], authentications: [], scenarios: 0 },
      { kind: 'ignored', byEvent: true, status: 'observed', tone: 'obs', outcomes: [], facts: [], authentications: [], scenarios: 2 },
    ]);
  });

  it('names an event case alone when the use case has no case of a call', () => {
    expect(useCaseSheetOf(mailConfirmation, model).cases).toEqual([
      { kind: 'nominal', byEvent: false, status: 'untested', tone: 'row-miss', outcomes: [], facts: [], authentications: [], scenarios: 0 },
    ]);
  });

  it('shows a case its access does not owe, once a scenario covers it, as observed, never as not applicable', () => {
    const refused = useCase({ name: 'Cancel an order', cases: [writtenCase({ kind: 'forbidden', applies: false, covered: true, written: true, proof: 'proven', scenarios: 1 })] as unknown as ActionEntry['cases'] });

    expect(useCaseSheetOf(refused, model).cases).toEqual([
      { kind: 'forbidden', byEvent: false, status: 'observed', tone: 'obs', outcomes: [], facts: [], authentications: [], scenarios: 1 },
    ]);
  });

  it('leaves out of the score, as not applicable, only the unowed cases no scenario writes', () => {
    const refused = useCase({
      name: 'Cancel an order',
      cases: [
        writtenCase({ kind: 'nominal', covered: true, written: true, proof: 'proven', scenarios: 1 }),
        writtenCase({ kind: 'forbidden', applies: false, covered: true, written: true, proof: 'proven', scenarios: 1 }),
        writtenCase({ kind: 'notFound', applies: false }),
      ] as unknown as ActionEntry['cases'],
    });

    expect(inEnglish(useCaseSheetOf(refused, model).figures.split?.leftOut)).toEqual(['1 not applicable']);
  });

  it('tells a case its access does not owe, written but not played here, as not played, never as not applicable', () => {
    const written = useCase({ name: 'Cancel an order', cases: [writtenCase({ kind: 'forbidden', applies: false, written: true, proof: 'notPlayed', scenarios: 1 })] as unknown as ActionEntry['cases'] });

    expect(useCaseSheetOf(written, model).cases).toEqual([
      { kind: 'forbidden', byEvent: false, status: 'notPlayed', stack: 'orders + payments', tone: 'obs', outcomes: [], facts: [], authentications: [], scenarios: 1 },
    ]);
  });

  it('tells a case written but not played here when the run names no stack', () => {
    expect(useCaseSheetOf(placeOrder, { ...model, execution: { byScenario: {} } }).cases.filter((row) => row.status === 'notPlayed')).toEqual([
      { kind: 'unauthenticated', byEvent: false, status: 'notPlayed', tone: 'row-miss', outcomes: [], facts: [], authentications: [], scenarios: 0 },
      { kind: 'inputDown', byEvent: true, status: 'notPlayed', tone: 'row-miss', outcomes: [], facts: [], authentications: [], scenarios: 0 },
    ]);
  });
  it('tells a case written through a way the run did not play by that way, never by the stack', () => {
    const throughAWay = useCase({ name: 'Place an order', cases: [writtenCase({ kind: 'forbidden', written: true, proof: 'notPlayed', notPlayedThrough: ['the legacy route'], scenarios: 1 })] as unknown as ActionEntry['cases'] });

    expect(useCaseSheetOf(throughAWay, model).cases).toEqual([
      { kind: 'forbidden', byEvent: false, status: 'notPlayed', ways: ['the legacy route'], tone: 'row-miss', outcomes: [], facts: [], authentications: [], scenarios: 1 },
    ]);
  });
});

describe('the dependencies, the rights and the contexts of the sheet of a use case', () => {
  it('sums up the failures it owes and tells each dependency, a database whose outage is not asked for apart from a partner never put down', () => {
    expect(useCaseSheetOf(placeOrder, model).dependencies).toEqual({
      summary: { tested: 1, owed: 3 },
      entries: [
        { failure: 'tested', system: 'payments:api', role: 'read-written', ops: ['charge', 'refund'] },
        { failure: 'missed', system: 'mail:outbox', ops: ['send'] },
        { failure: 'notOwed', system: 'db:orders', role: 'written', ops: ['insert'] },
        { failure: 'unverified', system: 'carrier:api', ops: ['book'] },
      ],
    });
  });

  it('tells apart an outage only suggested, which it does not count among the failures it owes', () => {
    const reaction = useCase({
      name: 'Prepare the shipment',
      dependencies: [
        { system: 'customers:addresses', family: 'partner', failureTested: false, failureSuggested: true, ops: ['read'] },
        { system: 'carrier:labels', family: 'partner', failureTested: false, ops: ['create'] },
      ],
    } as unknown as ActionEntry);

    expect(useCaseSheetOf(reaction, model).dependencies).toEqual({
      summary: { tested: 0, owed: 1 },
      entries: [
        { failure: 'suggested', system: 'customers:addresses', ops: ['read'] },
        { failure: 'untested', system: 'carrier:labels', ops: ['create'] },
      ],
    });
  });

  it('marks each right with the cause of a refusal', () => {
    expect(useCaseSheetOf(placeOrder, model).rights).toEqual([
      { actor: 'customer', mark: 'allowed' },
      { actor: 'visitor', mark: 'unauthenticated' },
      { actor: 'billing', mark: 'forbidden', cause: 'rights.cause.role' },
      { actor: 'admin', mark: 'forbidden' },
      { actor: 'auditor', mark: 'inconclusive' },
    ]);
  });

  it('tells each explicit context and the verdict of each code', () => {
    expect(useCaseSheetOf(placeOrder, model).contexts).toEqual([
      {
        roles: ['clerk'],
        access: [],
        resourceScope: [],
        outcomes: [
          { code: '201', tone: 'ok', verdict: 'covers' },
          { code: '403', tone: 'caution', verdict: 'role' },
        ],
      },
      {
        roles: [],
        access: [],
        resourceScope: ['the order {id} of {owner}'],
        relation: 'outOfScope',
        outcomes: [
          { code: '200', tone: 'ok', verdict: 'possibleLeak' },
          { code: '404', tone: 'caution', verdict: 'outOfScope' },
          { code: '204', tone: 'ok', verdict: 'neutralised' },
        ],
      },
      {
        roles: [],
        access: ['warehouse A'],
        resourceScope: [],
        relation: 'inScope',
        outcomes: [
          { code: '200', tone: 'ok', verdict: 'unmeasured' },
          { code: '401', tone: 'caution', verdict: 'unauthenticated' },
          { code: '409', tone: 'caution', verdict: 'inconclusive' },
        ],
      },
      { roles: [], access: [], resourceScope: [], empty: 'noRole', outcomes: [{ code: '500', tone: 'caution', verdict: 'forbidden' }] },
      { roles: [], access: [], resourceScope: [], empty: 'dash', outcomes: [{ code: '201', tone: 'ok', verdict: 'covers' }] },
    ]);
  });

  it('tells whether the use case only reads', () => {
    expect(useCaseSheetOf(useCase({ name: 'Show an order', readOnly: true }), model).readOnly).toBe(true);
    expect(useCaseSheetOf(useCase({ name: 'Place an order', readOnly: false }), model).readOnly).toBe(false);
  });

  it('shows no dependency, no context when there is none', () => {
    const sheet = useCaseSheetOf(mailConfirmation, model);
    expect([sheet.dependencies, sheet.contexts, sheet.rights]).toEqual([undefined, undefined, []]);
  });
});

describe('the effects and what is not declared on the sheet of a use case', () => {
  it('tells the changes of its own states after its outbound writes, none of them starred', () => {
    const ordersCreated = { system: 'db:shop', label: 'orders.created', family: 'database', icon: '', key: 'db:shop.orders.created' };
    const sheet = useCaseSheetOf({ ...placeOrder, stateChanges: [ordersCreated] }, model);

    expect(sheet.effects.slice(-1)).toEqual([{ family: 'database', label: 'orders.created', system: 'db:shop', generic: false }]);
  });

  it('has effects to tell for a use case that only writes to its own database', () => {
    const productsCreated = { system: 'db:catalog', label: 'products.created', family: 'database', icon: '', key: 'db:catalog.products.created' };

    expect(useCaseSheetOf({ ...mailConfirmation, effects: [], stateChanges: [productsCreated] }, model).effects).toEqual([{ family: 'database', label: 'products.created', system: 'db:catalog', generic: false }]);
  });

  it('tells each effect, and the note of the generic ones', () => {
    const sheet = useCaseSheetOf(placeOrder, model);
    expect([sheet.effects, sheet.genericNote]).toEqual([
      [
        { family: 'mail', label: 'Mail', system: 'mail:outbox', generic: false },
        { family: 'event', label: 'Event', system: 'bus:orders', generic: true },
      ],
      true,
    ]);
  });

  it('gathers what its scenarios touched undeclared, apart from those an event reached', () => {
    expect(useCaseSheetOf(placeOrder, model).undeclared).toEqual({
      tables: [
        { database: 'db:orders', table: 'audit' },
        { database: 'db:billing', table: 'audit' },
      ],
      calls: [
        { method: 'GET', path: '/rates' },
        { method: 'POST', path: '/rates' },
      ],
    });
  });

  it('gathers apart, by kind, what its scenarios observed without verifying it', () => {
    expect(useCaseSheetOf(placeOrder, model).unverified).toEqual({
      authentication: [{ method: 'POST', path: '/token' }],
      afterOpening: [{ method: 'GET', path: '/inbox' }],
      duringLoading: [{ method: 'GET', path: '/flags' }],
    });
  });

  it('shows nothing observed without a run', () => {
    expect(useCaseSheetOf(placeOrder, { ...model, execution: null }).unverified).toEqual(undefined);
  });

  it('shows nothing undeclared without a run', () => {
    expect(useCaseSheetOf(placeOrder, { ...model, execution: null }).undeclared).toEqual(undefined);
  });
});

describe('the cases of a use case of the screen on its sheet', () => {
  const cancelOrder = useCase({
    name: 'Cancel an order',
    uiCases: [
      { kind: 'nominal', expected: true, covered: true, written: true, proof: 'proven', scenarios: 2 },
      { kind: 'unauthenticated', expected: true, covered: false, written: false, scenarios: 0 },
      { kind: 'outage', expected: true, covered: false, written: true, proof: 'notPlayed', scenarios: 1 },
    ],
  } as unknown as ActionEntry);

  it('counts them in its figure of cases, as the score does', () => {
    expect(useCaseSheetOf(cancelOrder, { actions: [cancelOrder] }).figures).toMatchObject({ coveredCases: 1, expectedCases: 3 });
  });

  it('gives each its row, without a code', () => {
    expect(useCaseSheetOf(cancelOrder, { actions: [cancelOrder] }).cases.map(({ kind, status, outcomes, scenarios }) => [kind, status, outcomes, scenarios])).toEqual([
      ['nominal', 'covered', [], 2],
      ['unauthenticated', 'untested', [], 0],
      ['outage', 'notPlayed', [], 1],
    ]);
  });
});

describe('a right and a context code no run proved, on the sheet', () => {
  const unproven = { grant: 'unproven', reason: null, expected: { grant: 'refused', reason: 'role' }, unproven: 'notPlayedThrough', notPlayedThrough: ['by the menu'] } as const;
  const cancel = useCase({
    name: 'Cancel an order',
    rights: [{ actor: 'clerk', ...unproven }],
    contexts: [{ actor: 'clerk', roles: ['reader'], access: [], resourceScope: [], rolesExplicit: true, scopeExplicit: false, outcomes: [{ code: '403', ...unproven }], scenarios: 1 }],
  });

  it('reads the verdict and the cause the right expects, and why it is not proven', () => {
    const sheet = useCaseSheetOf(cancel, { actions: [cancel] });

    expect(sheet.rights).toEqual([{ actor: 'clerk', mark: 'forbidden', cause: 'rights.cause.role', unproven: { reason: 'notPlayedThrough', ways: ['by the menu'] } }]);
    expect(sheet.contexts?.[0]?.outcomes).toEqual([{ code: '403', tone: 'caution', verdict: 'role', unproven: { reason: 'notPlayedThrough', ways: ['by the menu'] } }]);
  });
});

