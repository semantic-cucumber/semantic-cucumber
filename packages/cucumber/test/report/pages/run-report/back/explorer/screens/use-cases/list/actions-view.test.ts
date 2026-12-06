import { Window } from 'happy-dom';
import { afterEach, describe, expect, it } from 'vitest';
import type { CheckResult } from '../../../../../../../../../src/model/check';
import { buildReportModel } from '../../../../../../../../../src/model/judgements/project/model';
import { renderFromModel } from '../../../../../../../../../src/report/pages/run-report/document/render-report';
import { scenarioKey } from '../../../../../../../../../src/vocabulary/scenario-identity';

const commenting = (line: number) => {
  const feature = 'test/integration/features/checkout/comment.feature';
  const scenario = `A customer comments ${line}`;
  return {
    feature, scenario, line, key: scenarioKey(feature, line, scenario), actors: ['customer'], actions: ['Comment the checkout of an order'], outcomes: ['200'],
    entities: [], facts: [], roles: [], rolesExplicit: false, scope: [], scopeExplicit: false, scopeKind: null, authentications: [], writes: [], dependencies: [],
    steps: 2, semanticSteps: 2,
  };
};
// The scenarios the card counts: those that play the use case.
const result = { models: [commenting(3), commenting(8), commenting(13)], actions: [], featureFiles: 1, stepFiles: 1 } as unknown as CheckResult;

const comment = {
  name: 'Comment the checkout of an order',
  constant: 'commentCheckout',
  domain: 'checkout',
  branches: [{ outcomes: ['200', '403'], scenarios: 3 }],
  rights: [{ actor: 'customer', grant: 'allowed' }],
  contexts: [],
  effects: [{ family: 'mail', system: 'mail:outbox', label: 'Mail' }],
  cases: [
    { kind: 'nominal', expected: true, covered: true, outcomes: ['200'], scenarios: 2 },
    { kind: 'forbidden', expected: true, covered: true, outcomes: ['403'], scenarios: 1 },
    { kind: 'notFound', expected: true, covered: false, outcomes: [], scenarios: 0 },
    { kind: 'conflict', expected: true, applies: false, covered: false, outcomes: [], scenarios: 0 },
  ],
  dependencies: [{ system: 'customers:profiles', ops: ['readOrder'], failureTested: false }],
};
const listOrders = {
  ...comment,
  name: 'List the orders',
  constant: 'listOrders',
  effects: [],
  dependencies: [],
  cases: [
    { kind: 'nominal', expected: true, covered: true, outcomes: ['200'], scenarios: 1, trigger: 'v1', triggerRoutes: ['GET /v1/orders'] },
    { kind: 'unauthenticated', expected: true, covered: false, outcomes: [], scenarios: 0, trigger: 'v1', triggerRoutes: ['GET /v1/orders'] },
    { kind: 'nominal', expected: true, covered: false, outcomes: [], scenarios: 0, trigger: 'v2', triggerRoutes: ['GET /v2/orders'] },
    { kind: 'unauthenticated', expected: true, covered: false, outcomes: [], scenarios: 0, trigger: 'v2', triggerRoutes: ['GET /v2/orders'] },
  ],
};
// A 400 alone does not say whether the request was malformed or refused for a business reason: shown, never scored.
const addToWishlist = {
  ...comment,
  name: 'Add a product to the wishlist',
  constant: 'addToWishlist',
  dependencies: [],
  cases: [
    { kind: 'nominal', expected: true, covered: true, applies: true, outcomes: ['200'], scenarios: 1 },
    { kind: 'unauthenticated', expected: true, covered: false, applies: true, outcomes: [], scenarios: 0 },
    { kind: 'notFound', expected: true, covered: false, applies: false, outcomes: [], scenarios: 0 },
    { kind: 'badRequest', expected: false, covered: true, applies: true, outcomes: ['400'], scenarios: 1 },
  ],
};
const unnamed = { ...comment, name: 'Purge the archive', constant: null, domain: 'housekeeping', effects: [], dependencies: [] };
const raw = { ...comment, name: 'POST /v1/purge/archive-a', constant: null, domain: 'housekeeping', effects: [], dependencies: [] };
const cancelOnDeletion = {
  ...comment,
  name: 'Cancel the shipments of a deleted customer',
  constant: 'cancelOnDeletion',
  rights: [],
  effects: [],
  dependencies: [],
  eventCases: [
    { kind: 'nominal', expected: true, covered: true, scenarios: 2 },
    { kind: 'inputDown', expected: true, covered: false, scenarios: 0 },
  ],
};

const readOrder = { key: 'customers:profiles:readCustomer', kind: 'query', operation: 'readOrder', method: 'GET', path: '/orders/:orderId', description: 'Read an order' };
const apis = [{ system: 'customers:profiles', family: 'partner', backend: 'customers', view: 'profiles', endpoints: [readOrder] }];

const windows: Window[] = [];
afterEach(async () => {
  await Promise.all(windows.splice(0).map((window) => window.happyDOM.close()));
});

async function explorer(view: string, played: Record<string, unknown> = {}) {
  const window = new Window({ url: `http://localhost/report.html#tab=explorer&explore=${view}` });
  windows.push(window);
  const built = buildReportModel(result);
  window.document.write(
    renderFromModel({ ...built, actions: [comment, unnamed, cancelOnDeletion, listOrders, addToWishlist], apis, ...played, scenariosWithOneAct: played.scenarios ?? built.scenariosWithOneAct } as never),
  );
  await window.happyDOM.waitUntilComplete();
  const document = window.document;
  const clean = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
  const card = (name: string) => [...document.querySelectorAll('#searchResults .act-card')].find((element) => element.querySelector('h4')?.textContent === name);
  return { window, document, clean, card };
}

describe('the Actions view of the Explorer', () => {
  it('groups the action cards under their domain, named as in the Summary', async () => {
    const { document } = await explorer('actions');

    expect([...document.querySelectorAll('#searchResults .catalog-domain h2')].map((title) => title.textContent)).toEqual(['Checkout', 'Housekeeping']);
  });

  it('shows on a card the action, its constant, its scenarios as a figure, what it answers and who performs it', async () => {
    const { clean, card } = await explorer('actions');
    const shown = card('Comment the checkout of an order');

    expect(clean(shown?.querySelector('.catalog-card__subtitle')?.textContent)).toBe('commentCheckout');
    expect(clean(shown?.querySelector('.catalog-card__figure')?.textContent)).toBe('3scenarios');
    expect([...(shown?.querySelectorAll('.badges > *') ?? [])].map((badge) => badge.textContent)).toEqual(['200', '403', 'Mail']);
    expect(clean(shown?.querySelector('.act-actors')?.textContent)).toBe('Actor: customer');
  });

  it('warns on a card whose action has no business name', async () => {
    const { card } = await explorer('actions');

    expect(card('Purge the archive')?.querySelector('.badge--warning')?.textContent).toBe('to name');
  });

  it('leads from the use cases to the scenarios playing none, counted as the view it opens counts them (d09)', async () => {
    const purging = { ...commenting(20), scenario: 'An archive is purged', key: scenarioKey('test/integration/features/checkout/comment.feature', 20, 'An archive is purged'), actions: ['POST /v1/purge/archive-a'], gherkin: [{ text: 'a customer calls POST /v1/purge/archive-a', role: 'action', semantic: true, line: 21, operation: 'ActorPerforms' }] };
    const model = buildReportModel({ ...result, models: [...result.models, purging] } as unknown as CheckResult, { http: { routes: [{ method: 'POST', path: '/v1/purge/:archiveId' }] } });
    const window = new Window({ url: 'http://localhost/report.html#tab=explorer&explore=actions' });
    windows.push(window);
    window.document.write(renderFromModel(model));
    await window.happyDOM.waitUntilComplete();
    const document = window.document;
    const clean = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

    expect(clean(document.getElementById('searchCount')?.textContent)).toBe('1 use case · 1 scenario without a use case');
    (document.querySelector('#searchCount .no-use-case') as unknown as { click(): void }).click();

    expect((document.getElementById('exploreIncomplete') as unknown as { hidden: boolean }).hidden).toBe(false);
    expect(clean(document.getElementById('incExplain')?.textContent)).toMatch(/^These scenarios play no declared use case\./);
  });

  it('keeps out of the use cases the requests a model frozen before d09 holds among them', async () => {
    const { document, clean, card } = await explorer('actions', { actions: [comment, raw], rawRequests: undefined, http: { total: 1, covered: 0, percent: 0, excluded: 0, untested: [], orphans: [], actionsWithoutRoute: 0, routes: [{ method: 'POST', path: '/v1/purge/:archiveId' }] } });

    expect(card('POST /v1/purge/archive-a')).toBeUndefined();
    expect(clean(document.getElementById('searchCount')?.textContent)).toBe('1 use case');
  });

  it('opens the action sheet from the keyboard, headed by its domain, its name, its constant and three figures', async () => {
    const { window, document, clean, card } = await explorer('actions');

    card('Comment the checkout of an order')?.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter' }));

    expect(clean(document.querySelector('#detailBody .eyebrow')?.textContent)).toBe('Use case · Checkout');
    expect(clean(document.querySelector('#detailBody h3')?.textContent)).toBe('Comment the checkout of an order');
    expect(clean(document.querySelector('#detailBody .sheet-meta')?.textContent)).toBe('commentCheckout');
    expect([...document.querySelectorAll('#detailBody .sheet-figures > div')].map((figure) => clean(figure.textContent))).toEqual([
      '3scenarios',
      '2 / 3expected cases covered2 covered · 1 not coveredoutside the score: 1 not applicable',
      '0 / 1dependency failures tested',
    ]);
  });

  it('lists the event cases of a use case a request and a message trigger, after its HTTP cases, and counts them', async () => {
    const { window, document, clean, card } = await explorer('actions');

    card('Cancel the shipments of a deleted customer')?.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter' }));

    const rows = [...document.querySelectorAll('#detailBody table.cases tbody tr')].map((row) => clean(row.querySelector('td')?.textContent));
    expect(rows.slice(-2)).toEqual(['nominal · by event', 'dependency down · by event']);
    expect(clean(document.querySelectorAll('#detailBody .sheet-figures > div')[1]?.textContent)).toBe('3 / 5expected cases covered3 covered · 2 not coveredoutside the score: 1 not applicable');
  });
});

describe('the expected cases a use case sheet counts', () => {
  it('keeps a 400 out of the score, as the coverage score does, and says beside it only the case that cannot happen', async () => {
    const { window, document, clean, card } = await explorer('actions');

    card('Add a product to the wishlist')?.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter' }));

    expect(clean(document.querySelectorAll('#detailBody .sheet-figures > div')[1]?.textContent)).toBe('1 / 2expected cases covered1 covered · 1 not coveredoutside the score: 1 not applicable');
  });

  it('counts a case a scenario writes but this run did not prove apart from those not covered, as the case list names it', async () => {
    const notPlayed = { ...addToWishlist, cases: addToWishlist.cases.map((entry) => (entry.kind === 'unauthenticated' ? { ...entry, written: true, proof: 'notPlayed' } : entry)) };
    const { window, document, clean, card } = await explorer('actions', { actions: [notPlayed] });

    card('Add a product to the wishlist')?.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter' }));

    expect(clean(document.querySelectorAll('#detailBody .sheet-figures > div')[1]?.textContent)).toBe(
      '1 / 2expected cases covered1 covered · 1 written, not provenoutside the score: 1 not applicable',
    );
  });
});

describe('the authentications a case is played with, on a use case sheet', () => {
  it('marks them with the key of a 401, not the lock of a 403', async () => {
    const authenticating = { ...comment, cases: [{ kind: 'unauthenticated', expected: true, covered: true, outcomes: ['401'], scenarios: 2, authentications: ['no credentials'] }] };
    const { window, document, clean, card } = await explorer('actions', { actions: [authenticating] });

    card('Comment the checkout of an order')?.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter' }));

    expect(clean(document.querySelector('#detailBody .auth')?.textContent)).toBe('🔑 no credentials');
  });
});

describe('the cases of a use case several triggers serve', () => {
  it('groups the cases under each trigger and its routes, and counts them all', async () => {
    const { window, document, clean, card } = await explorer('actions');

    card('List the orders')?.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter' }));

    const rows = [...document.querySelectorAll('#detailBody table.cases tbody tr')].map((row) => clean(row.querySelector('th, td')?.textContent));
    expect(rows).toEqual(['v1 GET /v1/orders', 'nominal', 'unauthenticated', 'v2 GET /v2/orders', 'nominal', 'unauthenticated']);
    expect(clean(document.querySelectorAll('#detailBody .sheet-figures > div')[1]?.textContent)).toBe('1 / 4expected cases covered');
  });
});

describe('the APIs view of the Explorer', () => {
  it('heads an endpoint with its direction, its operation, its route and what it does', async () => {
    const { document, clean } = await explorer('apis');

    expect(clean(document.querySelector('#apiDetail .eyebrow')?.textContent)).toBe('input · query');
    expect(clean(document.querySelector('#apiDetail .api-d-op')?.textContent)).toBe('readOrder');
    expect(clean(document.querySelector('#apiDetail .api-d-route')?.textContent)).toBe('GET /orders/:orderId');
    expect(clean(document.querySelector('#apiDetail .api-d-desc')?.textContent)).toBe('Read an order');
  });
});

describe('what the scenarios of a use case touch that nothing declares', () => {
  const scenario = (line: number, name: string, actions: readonly string[]) => ({
    scenario: name,
    key: scenarioKey('features/checkout.feature', line, name),
    label: name,
    feature: 'features/checkout.feature',
    domain: 'checkout',
    line,
    actors: ['customer'],
    roles: [],
    actions,
    events: [],
    emittedEvents: [],
    outcomes: ['200'],
    inputs: [],
    effects: [],
    stateChanges: [],
    absences: [],
    semanticSteps: 2,
    steps: 2,
    gherkin: [],
  });
  const first = scenario(3, 'comments an order', ['Comment the checkout of an order']);
  const second = scenario(9, 'comments again', ['Comment the checkout of an order']);
  const elsewhere = scenario(15, 'purges', ['POST /v1/purge']);
  const played = {
    scenarios: [first, second, elsewhere],
    execution: {
      summary: { passed: 3, failed: 0, pending: 0, skipped: 0, other: 0, total: 3, variants: 0, durationMs: 30 },
      byScenario: {
        [first.key]: { status: 'passed', durationMs: 10, undeclaredTables: [{ database: 'default', table: 'order_history', countChange: 1 }], undeclaredCalls: [{ method: 'GET', path: '/setups/s1', count: 1 }] },
        [second.key]: { status: 'passed', durationMs: 10, undeclaredTables: [{ database: 'default', table: 'order_history', countChange: 0 }] },
        [elsewhere.key]: { status: 'passed', durationMs: 10, undeclaredTables: [{ database: 'default', table: 'purge_log', countChange: 1 }] },
      },
    },
  };

  async function sheet(name: string) {
    const { window, document, clean, card } = await explorer('actions', played);
    card(name)?.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter' }));
    return [...document.querySelectorAll('#detailBody .undeclared li')].map((item) => clean(item.textContent));
  }

  it('lists once each table and route its scenarios touched without a declaration, with the remedy', async () => {
    const items = await sheet('Comment the checkout of an order');

    expect(items).toHaveLength(2);
    expect(items[0]).toContain('order_history');
    expect(items[0]).toContain('Declare one to check what the service writes');
    expect(items[1]).toContain('GET /setups/s1');
    expect(items[1]).toContain('Declare one to check this call');
  });

  it('lists nothing another use case touched', async () => {
    expect((await sheet('Comment the checkout of an order')).some((item) => item.includes('purge_log'))).toBe(false);
  });

  it('shows no such section for a use case whose scenarios touched nothing undeclared', async () => {
    expect(await sheet('Cancel the shipments of a deleted customer')).toEqual([]);
  });
});

describe('the context of a use case, on its sheet (d17)', () => {
  it('names the parameters of a variable scope, never the braces of its Cucumber expression', async () => {
    const contexts = [{ roles: [], scope: ['a {customer} with access to the shop {shopId}'], rolesExplicit: false, scopeExplicit: true, scopeKind: 'access', outcomes: [{ code: '200', grant: 'allowed', reason: null }], scenarios: 1 }];
    const { window, document, clean, card } = await explorer('actions', { actions: [{ ...comment, contexts }] });
    card('Comment the checkout of an order')?.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter' }));

    expect(clean(document.querySelector('#detailBody .ctx-scope')?.textContent)).toBe('access limited to a ‹customer› with access to the shop ‹shopId›');
  });
});

describe('the failures of the dependencies, on the sheet of a use case (d27)', () => {
  it('tells a failure tested, posed and never met, posed with no run to tell, and not tested', async () => {
    const dependencies = [
      { system: 'carrier:labels', family: 'partner', ops: ['printLabel'], failureTested: true },
      { system: 'inventory:reservations', family: 'partner', ops: ['reserveStock'], failureTested: false, failurePosed: 'missed' },
      { system: 'mail:outbox', family: 'mail', ops: ['welcome'], failureTested: false, failurePosed: 'unverified' },
      { system: 'payments:refunds', family: 'partner', ops: ['refund'], failureTested: false },
    ];
    const { window, document, clean, card } = await explorer('actions', { actions: [{ ...comment, dependencies }] });
    card('Comment the checkout of an order')?.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter' }));
    const translate = (system: string) => clean([...document.querySelectorAll('#detailBody li')].find((item) => item.textContent?.includes(system))?.textContent);

    expect(translate('carrier:labels')).toMatch(/^✓ failure tested — carrier:labels/);
    expect(translate('inventory:reservations')).toMatch(/^failure posed, never met — inventory:reservations/);
    expect(translate('mail:outbox')).toMatch(/^failure posed, unverified — mail:outbox/);
    expect(translate('payments:refunds')).toMatch(/^not tested — payments:refunds/);
  });
});

describe('the dependency failures a use case owes, on its sheet (d21)', () => {
  it('counts only the systems whose failure is owed, a push channel and its own database left out', async () => {
    const dependencies = [
      { system: 'carrier:labels', family: 'partner', ops: ['printLabel'], failureTested: true },
      { system: 'mail:outbox', family: 'mail', ops: ['welcome'], failureTested: false },
      { system: 'push:customers', family: 'push', ops: ['orderShipped'], failureTested: false },
      { system: 'db:orders', family: 'database', ops: ['ordersDb'], failureTested: false },
    ];
    const { window, document, clean, card } = await explorer('actions', { actions: [{ ...comment, dependencies }] });
    card('Comment the checkout of an order')?.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter' }));
    const text = clean(document.getElementById('detailBody')?.textContent);

    expect(text).toContain('1 / 2dependency failures tested');
    expect(clean(document.querySelector('#detailBody details.depline summary')?.textContent)).toContain('1/2');
  });

  async function summaryOf(dependencies: unknown[]) {
    const { window, document, clean, card } = await explorer('actions', { actions: [{ ...comment, dependencies }] });
    card('Comment the checkout of an order')?.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter' }));
    return { figures: clean(document.getElementById('detailBody')?.textContent), summary: clean(document.querySelector('#detailBody details.depline summary')?.textContent) };
  }

  it('takes a dependency of unknown family for an external API, its failure owed', async () => {
    const { summary } = await summaryOf([{ system: 'customers:profiles', ops: ['readOrder'], failureTested: false }, { system: 'db:orders', family: 'database', ops: ['ordersDb'], failureTested: true }]);

    expect(summary).toContain('Not tested');
    expect(summary).toContain('0/1');
  });

  it('says no failure missing of a use case that owes none, its dependencies still listed', async () => {
    const { figures, summary } = await summaryOf([{ system: 'db:orders', family: 'database', ops: ['ordersDb'], failureTested: false }]);

    expect(figures).not.toContain('dependency failures tested');
    expect(summary).not.toContain('Not tested');
    expect(summary).not.toContain('0/0');
    expect(figures).toContain('db:orders');
  });
});

describe('the APIs view of the Explorer (d20)', () => {
  it('says on each endpoint in how many scenarios it is mocked, apart from the calls it received', async () => {
    const mocking = (line: number) => ({
      scenario: `Reads order ${line}`, key: scenarioKey('test/integration/features/checkout/read.feature', line, `Reads order ${line}`), label: `Reads order ${line}`,
      feature: 'test/integration/features/checkout/read.feature', domain: 'checkout', line, actors: [], roles: [], actions: [], events: [], emittedEvents: [], outcomes: [], inputs: [], effects: [], stateChanges: [], absences: [], semanticSteps: 1, steps: 1,
      gherkin: [{ text: 'the order exists', role: 'context', semantic: true, line: line + 1, systems: [{ key: readOrder.key, family: 'partner' }] }],
    });
    const { document, clean } = await explorer('apis', { scenarios: [mocking(3), mocking(9)] });

    expect(clean(document.querySelector('#apiList .api-ep .api-ep-n')?.textContent)).toBe('stubbed in 2 scenarios');
  });

  it('counts apart the scenarios that check the endpoint is never called: they mock nothing', async () => {
    const reading = (line: number, absent: boolean) => ({
      scenario: `Reads order ${line}`, key: scenarioKey('test/integration/features/checkout/read.feature', line, `Reads order ${line}`), label: `Reads order ${line}`,
      feature: 'test/integration/features/checkout/read.feature', domain: 'checkout', line, actors: [], roles: [], actions: [], events: [], emittedEvents: [], outcomes: [], inputs: [], effects: [], stateChanges: [], absences: [], semanticSteps: 1, steps: 1,
      gherkin: [{ text: absent ? 'the order is never read' : 'the order exists', role: absent ? 'outcome' : 'context', semantic: true, line: line + 1, systems: [{ key: readOrder.key, family: 'partner', ...(absent ? { absent: true } : {}) }] }],
    });
    const { document, clean } = await explorer('apis', { scenarios: [reading(3, false), reading(9, false), reading(15, true)] });

    expect(clean(document.querySelector('#apiList .api-ep .api-ep-n')?.textContent)).toBe('stubbed in 2 scenarios · absence checked in 1 scenario');
  });
});

describe('the count under an endpoint of the APIs view (d20)', () => {
  const sendReceipt = { key: 'mail:outbox:receipt', kind: 'command', operation: 'receipt', method: 'POST', path: '/mails', description: 'Send a receipt' };
  const withMail = [...apis, { system: 'mail:outbox', family: 'mail', backend: 'mail', view: 'outbox', endpoints: [sendReceipt] }];
  const entry = (line: number, steps: unknown[]) => ({
    scenario: `Scenario ${line}`, key: scenarioKey('test/integration/features/checkout/x.feature', line, `Scenario ${line}`), label: `Scenario ${line}`,
    feature: 'test/integration/features/checkout/x.feature', domain: 'checkout', line, actors: [], roles: [], actions: [], events: [], emittedEvents: [], outcomes: [], inputs: [], effects: [], stateChanges: [], absences: [], semanticSteps: 1, steps: 1,
    gherkin: steps,
  });
  const countOn = (document: Document, clean: (text: string | null | undefined) => string) => clean(document.querySelector('#apiList .api-ep .api-ep-n')?.textContent);

  it('does not read as an absence a scenario the run saw call the endpoint without any step on it', async () => {
    const called = entry(3, []);
    const { document, clean } = await explorer('apis', {
      scenarios: [called],
      execution: { summary: { passed: 1, failed: 0, pending: 0, skipped: 0, other: 0, total: 1, variants: 0, durationMs: 1 }, byScenario: { [called.key]: { status: 'passed', durationMs: 1, consumedQueries: [{ system: readOrder.key, change: { kind: 'entries', count: 1 } }] } } },
    });

    expect(countOn(document as unknown as Document, clean)).toBe('stubbed in 1 scenario');
  });

  it('says an output is checked, not mocked, by the scenarios whose steps assert it was sent', async () => {
    const checking = entry(9, [{ text: 'a receipt is sent', role: 'outcome', semantic: true, line: 10, systems: [{ key: sendReceipt.key, family: 'mail' }] }]);
    const { window, document, clean } = await explorer('apis', { apis: withMail, scenarios: [checking] });

    (document.querySelector('#apiModeSwitch [data-mode="command"]') as unknown as { click(): void }).click();

    expect(countOn(document as unknown as Document, clean)).toBe('checked in 1 scenario');
    void window;
  });

  it('counts an output checked only by a Then naming it, not one on its whole system nor a Given that makes it fail', async () => {
    const checking = entry(9, [{ text: 'a receipt is sent', role: 'outcome', semantic: true, line: 10, systems: [{ key: sendReceipt.key, family: 'mail' }] }]);
    const anyMail = entry(15, [{ text: 'a mail is sent', role: 'outcome', semantic: true, line: 16, systems: [{ key: 'mail:outbox', family: 'mail' }] }]);
    const failing = entry(21, [{ text: 'the mail service is failing', role: 'context', semantic: true, line: 22, systems: [{ key: sendReceipt.key, family: 'mail' }] }]);
    const { document, clean } = await explorer('apis', { apis: withMail, scenarios: [checking, anyMail, failing] });

    (document.querySelector('#apiModeSwitch [data-mode="command"]') as unknown as { click(): void }).click();

    expect(countOn(document as unknown as Document, clean)).toBe('checked in 1 scenario');
  });

  it('says no scenario touches an endpoint, rather than nothing', async () => {
    const { document, clean } = await explorer('apis', { scenarios: [] });

    expect(countOn(document as unknown as Document, clean)).toBe('no scenario');
  });
});


describe('the contexts of a use case sheet', () => {
  it('names a context whose roles a scenario withdrew, rather than leaving it blank', async () => {
    const context = (roles: string[], code: string, grant: string, reason: string | null) => ({ actor: 'merchandiser', roles, scope: [], rolesExplicit: true, scopeExplicit: false, scopeKind: null, outcomes: [{ code, grant, reason }], scenarios: 1 });
    const withContexts = { ...comment, contexts: [context(['merchandiser'], '200', 'allowed', null), context([], '403', 'refused', 'role')] };
    const { window, document, clean, card } = await explorer('actions', { actions: [withContexts] });
    card('Comment the checkout of an order')?.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter' }));

    expect([...document.querySelectorAll('#detailBody table.ctx td.ctx-who .ctx-role')].map((cell) => clean(cell.textContent))).toEqual(['merchandiser', 'no role']);
  });

  it('names on each context the type of actor its codes were answered to', async () => {
    const context = (actor: string, code: string, grant: string, reason: string | null) => ({ actor, roles: ['reader'], scope: [], rolesExplicit: true, scopeExplicit: false, scopeKind: null, outcomes: [{ code, grant, reason }], scenarios: 1 });
    const withContexts = { ...comment, contexts: [context('client', '200', 'allowed', null), context('partner', '403', 'refused', 'role')] };
    const { window, document, clean, card } = await explorer('actions', { actions: [withContexts] });
    card('Comment the checkout of an order')?.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter' }));

    expect([...document.querySelectorAll('#detailBody table.ctx td.ctx-who .ctx-actor')].map((cell) => clean(cell.textContent))).toEqual(['client', 'partner']);
  });
});

describe('the access of an actor, on the Rights tab', () => {
  it('heads the use cases of the actor chosen with its access as the tests observed it, not as every use case it could play', async () => {
    const window = new Window({ url: 'http://localhost/report.html#tab=rights' });
    windows.push(window);
    window.document.write(renderFromModel({ ...buildReportModel(result), actions: [comment], actorKinds: { customer: 'human' } } as never));
    await window.happyDOM.waitUntilComplete();

    expect(window.document.querySelector('#actorView .rights-h')?.textContent).toBe('The rights of the actor Customer, according to your scenarios');
  });
});
