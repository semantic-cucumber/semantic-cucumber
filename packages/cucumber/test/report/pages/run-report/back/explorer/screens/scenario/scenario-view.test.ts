import { Window } from '../../../../../../page-window';
import { afterEach, describe, expect, it } from 'vitest';
import type { CheckResult } from '../../../../../../../../src/model/check';
import { buildReportModel } from '../../../../../../../../src/model/judgements/project/model';
import { renderFromModel } from '../../../../../../../../src/report/pages/run-report/document/render-report';
import { scenarioKey } from '../../../../../../../../src/vocabulary/scenario-identity';

const result = { models: [], actions: [], featureFiles: 1, stepFiles: 1 } as unknown as CheckResult;

const NAME = 'Ship a split order in two parcels from the north warehouse once every wishlist item is back in stock again';
const FEATURE = 'features/order/grant.feature';

const grant = {
  scenario: NAME,
  key: scenarioKey(FEATURE, 5, NAME),
  label: `${NAME.slice(0, 79)}…`,
  feature: FEATURE,
  domain: 'order',
  line: 5,
  actors: ['customer'],
  startedBy: { actors: ['customer'] },
  roles: [],
  actions: ['Start a shipment'],
  events: [],
  emittedEvents: [],
  outcomes: ['200'],
  inputs: [{ system: 'customers:delivery-addresses', family: 'partner', ops: ['Read the order'], failing: false }],
  effects: [
    { system: 'customers:profiles', family: 'partner', label: 'Grant an access', op: 'grant' },
    { system: 'mail:outbox', family: 'mail', label: 'Send the welcome mail', op: 'welcome' },
  ],
  stateChanges: [],
  absences: [],
  semanticSteps: 3,
  steps: 3,
  gherkin: [
    { text: 'the order "o1" exists', role: 'context', semantic: true, systems: [{ key: 'customers:delivery-addresses:read', family: 'partner' }] },
    { text: 'the customer starts a shipment', role: 'action', semantic: true },
    { text: 'an access has been granted', role: 'outcome', semantic: true, systems: [{ key: 'customers:profiles:grant', family: 'partner' }] },
  ],
};

const execution = {
  summary: { passed: 1, failed: 0, pending: 0, skipped: 0, other: 0, total: 1, variants: 0, durationMs: 1400 },
  byScenario: {
    [grant.key]: {
      status: 'passed',
      durationMs: 1400,
      requests: [{ method: 'POST', path: '/v1/shipments' }],
      observedEffects: [{ system: 'customers:profiles:grant', systemKey: 'customers:profiles', change: { kind: 'entries', count: 1 }, samples: ['{"orderId":"o1"}'] }],
    },
  },
};

const windows: Window[] = [];
afterEach(async () => {
  await Promise.all(windows.splice(0).map((window) => window.happyDOM.close()));
});

async function scenarioView(run: unknown = execution, model: Record<string, unknown> = {}) {
  const window = new Window({ url: `http://localhost/report.html#tab=explorer&explore=scenario&scenario=grant.feature:5&view=box` });
  windows.push(window);
  window.document.write(renderFromModel({ ...buildReportModel(result), scenarios: [grant], execution: run, ...model, scenariosWithOneAct: model.scenarios ?? [grant] } as never));
  await window.happyDOM.waitUntilComplete();
  const document = window.document;
  const clean = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
  const text = (selector: string) => clean(document.querySelector(selector)?.textContent);
  const hover = (element: unknown) => (element as { dispatchEvent(event: unknown): boolean } | null | undefined)?.dispatchEvent(new window.Event('mouseenter'));
  return { document, text, hover };
}

describe('the Scenario view of the Explorer', () => {
  it("says of another service's band how many of its scenarios it sums, on its service and on its reactions", async () => {
    const window = new Window({ url: `http://localhost/report.html#tab=explorer&explore=scenario&scenario=grant.feature:5&view=box` });
    windows.push(window);
    const crossLinks = [
      { eventId: 'AddressAdded', fromService: 'api', toService: 'mail', fromIndex: 0, toIndex: 1, toScenarios: 2, toEffects: [{ family: 'mail', label: 'mail:outbox' }], toReceived: [] },
    ];
    const model = { ...buildReportModel(result), project: 'api', scenarios: [{ ...grant, emittedEvents: ['AddressAdded'] }], scenariosWithOneAct: [{ ...grant, emittedEvents: ['AddressAdded'] }], execution };
    window.document.write(renderFromModel(model as never, { crossLinks } as never));
    await window.happyDOM.waitUntilComplete();
    const subs = Array.from(window.document.querySelectorAll('.uc-xflow .xc-sub')).map((sub) => (sub.textContent ?? '').trim());

    expect(subs).toContain('2 scenarios · zoom ⤢');
    expect(subs).toContain('reaction of its 2 scenarios');
  });

  it('draws a webhook actor as the web, a globe, rather than as a server', async () => {
    const { document, text } = await scenarioView(execution, { actorKinds: { customer: 'webhook' } });

    expect(document.querySelector('.uc-actorcard svg')?.getAttribute('class')).toBe('globe');
    expect(text('.uc-actorcard .uc-card-type')).toBe('Webhook');
  });

  it('heads the scenario with its action, its whole name, where it is written and who plays it', async () => {
    const { text } = await scenarioView();

    expect(text('#ucHead .eyebrow')).toBe('Order · USE CASE');
    expect(text('#ucHead .scn-title')).toBe('Start a shipment');
    expect(text('#ucHead .scn-lede')).toBe(NAME);
    expect(text('#ucHead .scn-where')).toBe(`${FEATURE}:5 · played by Customer`);
  });

  it('sums up what the scenario read and wrote, a mock it never called and a declared write the run did not see left out', async () => {
    const { text } = await scenarioView();

    expect(text('.uc-in .uc-card')).toContain('not consumed');
    expect(text('#ucHead .scn-verdict b')).toBe('0 → 1');
    expect(text('#ucHead .scn-status')).toBe('passed · 1.4 s');
  });

  describe('the writes the run saw that other handlers of the message may have made', () => {
    const reaction = (system: string) => ({ system, change: { kind: 'entries', count: 1 }, samples: ['{}'] });
    const reacting = (observed: boolean) => ({
      ...execution,
      byScenario: { [grant.key]: { status: 'passed', durationMs: 1400, ...(observed ? { observedEffects: execution.byScenario[grant.key]?.observedEffects } : {}), otherReactions: [reaction('db:shop.history'), reaction('db:shop.settings')] } },
    });

    it('counts them as potential outputs rather than saying nothing was written', async () => {
      const { text, document } = await scenarioView(reacting(false));

      expect(text('#ucHead .scn-verdict b')).toBe('0 → 2?');
      expect(text('#ucHead .scn-verdict-l')).toBe('inputs read → potential outputs');
      expect(document.querySelector('#ucHead .scn-verdict b sup.scn-potential')?.getAttribute('title')).toBe('2 writes observed, which other handlers of the message may have made');
    });

    it('adds them to the effects of the use case, told apart', async () => {
      const { text } = await scenarioView(reacting(true));

      expect(text('#ucHead .scn-verdict b')).toBe('0 → 1 + 2?');
      expect(text('#ucHead .scn-verdict-l')).toBe('inputs read → effects written + potential outputs');
    });
  });

  it('counts among the inputs read a dependency the act consumed', async () => {
    const consumed = { system: 'customers:delivery-addresses:read', change: { kind: 'entries', count: 1 }, samples: ['{"id":"o1"}'] };
    const run = { ...execution, byScenario: { [grant.key]: { ...execution.byScenario[grant.key], consumedQueries: [consumed] } } };

    expect((await scenarioView(run)).text('#ucHead .scn-verdict b')).toBe('1 → 1');
  });

  it('shows the route the run sent in the use case, and none when no run measured it', async () => {
    expect((await scenarioView()).text('#ucCore .uc-core-sub')).toBe('POST /v1/shipments');
    expect((await scenarioView(null)).text('#ucCore .uc-core-sub')).toBe('');
  });

  it('leaves the status to the header, not to the use case', async () => {
    const { document } = await scenarioView();

    expect(document.querySelector('#ucCore .uc-status')).toBeNull();
  });

  it('unfolds the steps under the diagram, each pointing at what it touches', async () => {
    const { document, text } = await scenarioView();
    const lines = [...document.querySelectorAll('#ucScript .gk-line')];

    expect((document.getElementById('ucScript') as unknown as { hidden: boolean }).hidden).toBe(false);
    expect(lines.map((line) => line.querySelector('.gk-syss')?.textContent?.replace(/\s+/g, ' ').trim() ?? '')).toEqual([
      '→ customers:delivery-addresses · read',
      '→ use case',
      '→ customers:profiles · grant',
    ]);
    expect(text('#ucScript .scn-section-h')).toBe('The scenario, as written');
  });

  it('lights the node a step touches when the step is hovered, and the step when its node is', async () => {
    const { document, hover } = await scenarioView();
    const [given, when] = [...document.querySelectorAll('#ucScript .gk-line')];
    const lit = () => [...document.querySelectorAll('.lit')].map((element) => element.getAttribute('data-system') || element.id || element.className);

    hover(given);
    expect(lit()).toEqual(['customers:delivery-addresses', 'gk-line gk-linked lit']);

    hover(document.querySelector('.uc-out .uc-card[data-system="customers:profiles"]'));
    expect(lit()).toContain('customers:profiles');

    hover(when);
    expect(lit()).toContain('ucCore');
  });

  it('names the operation on the tile of each query the act read, two of one partner told apart', async () => {
    const endpoint = (operation: string, description: string) => ({ key: `customers:addresses:${operation}`, operation, description, kind: 'query', method: 'GET', path: '/orders/:orderId' });
    const apis = [{ system: 'customers:addresses', backend: 'customers', view: 'addresses', variable: 'addressApi', family: 'partner', endpoints: [endpoint('readCustomer', 'Read an order as a merchandiser'), endpoint('listCustomerAddresses', 'List the users of an order')] }];
    const read = (operation: string) => ({ system: `customers:addresses:${operation}`, change: { kind: 'entries', count: 1 }, samples: ['{}'] });
    const run = { ...execution, byScenario: { [grant.key]: { ...execution.byScenario[grant.key], consumedQueries: [read('readCustomer'), read('listCustomerAddresses')] } } };
    const { document } = await scenarioView(run, { apis });

    const tiles = [...document.querySelectorAll('.uc-card-read')];
    expect(tiles.map((tile) => tile.querySelector('.uc-card-op')?.textContent)).toEqual(['readCustomer', 'listCustomerAddresses']);
    expect(tiles.map((tile) => tile.querySelector('.uc-card-view')?.textContent)).toEqual(['addresses', 'addresses']);
    expect(tiles[0]?.querySelector('.uc-card-op')?.getAttribute('title')).toBe('Read an order as a merchandiser');
  });
});

describe('a real-time push in the Box of a back', () => {
  it('names the tile by the message pushed, and calls it a real-time push', async () => {
    const pushing = { ...grant, effects: [{ system: 'live', family: 'push', label: 'Real-time push' }] };
    const run = { ...execution, byScenario: { [grant.key]: { status: 'passed', durationMs: 1, observedEffects: [{ system: 'live:orderShipped', systemKey: 'live:orderShipped', change: { kind: 'entries', count: 1 }, samples: ['{}'] }] } } };
    const { document } = await scenarioView(run, { scenarios: [pushing] });
    const tile = document.querySelector('#usecaseBox .uc-card[data-system="live"]');

    expect(tile?.querySelector('.uc-card-name')?.textContent).toBe('orderShipped');
    expect(tile?.querySelector('.uc-card-lbl')?.textContent).toBe('Real-time push');
  });
});

describe('the Box of a scenario a message triggers', () => {
  const WELCOMED = 'A new customer is welcomed';
  const welcomed = {
    ...grant,
    scenario: WELCOMED,
    key: scenarioKey('features/notification/account-mails.feature', 7, WELCOMED),
    label: WELCOMED,
    feature: 'features/notification/account-mails.feature',
    domain: 'notification',
    line: 7,
    actors: [],
    startedBy: { event: 'CustomerRegistered' },
    actions: ['Welcome the customer'],
    events: ['CustomerRegistered'],
    outcomes: [],
    inputs: [],
    effects: [{ system: 'mail:outbox', family: 'mail', label: 'Send the welcome mail', op: 'welcome' }],
    gherkin: [],
  };
  const run = {
    summary: { passed: 1, failed: 0, pending: 0, skipped: 0, other: 0, total: 1, variants: 0, durationMs: 900 },
    byScenario: {
      [welcomed.key]: {
        status: 'passed',
        durationMs: 900,
        receivedEvents: [{ id: 'CustomerRegistered', samples: ['{"customerId":"c1"}'] }],
        observedEffects: [{ system: 'mail:outbox:welcome', systemKey: 'mail:outbox', change: { kind: 'entries', count: 1 }, samples: ['{"to":"grace@shop.test"}'] }],
        otherReactions: [{ system: 'cache:notified', systemKey: 'cache:notified', change: { kind: 'entries', count: 1 }, samples: ['{"key":"notified:welcome:c1"}'] }],
      },
    },
  };

  async function eventBox(extra: Record<string, unknown> = {}, { laidOut = false } = {}) {
    const window = new Window({ url: 'http://localhost/report.html#tab=explorer&explore=scenario&scenario=account-mails.feature:7&view=box' });
    windows.push(window);
    // happy-dom lays nothing out: the wires are drawn only on a stage that has a size.
    if (laidOut) window.HTMLElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, right: 200, bottom: 60, width: 200, height: 60, x: 0, y: 0 }) as never;
    const played = { ...run, byScenario: { [welcomed.key]: { ...run.byScenario[welcomed.key], ...extra } } };
    window.document.write(renderFromModel({ ...buildReportModel(result), scenarios: [welcomed], scenariosWithOneAct: [welcomed], execution: played } as never));
    await window.happyDOM.waitUntilComplete();
    const document = window.document;
    const clean = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
    return { document, clean };
  }

  it('names the use case its message triggers at its core', async () => {
    const { document, clean } = await eventBox();

    expect(clean(document.querySelector('#ucCore .uc-core-name')?.textContent)).toBe('Welcome the customer');
  });

  it('shows what no phrase checked as observed, never as unasserted', async () => {
    const { document, clean } = await eventBox();

    expect(document.querySelectorAll('.uc-out .uc-card-obs')).toHaveLength(0);
    expect([...document.querySelectorAll('.uc-out .uc-card-other')].map((tile) => clean(tile.textContent))).toEqual([expect.stringContaining('observed')]);
  });

  it('draws the wire to what no phrase checked dashed, a question mark on it asking who produced it', async () => {
    const { document, clean } = await eventBox({}, { laidOut: true });
    await new Promise((settled) => setTimeout(settled, 50));

    expect(document.querySelectorAll('#ucWires path.wire-other')).toHaveLength(1);
    const question = document.querySelector('#ucWires .wire-question');
    expect(clean(question?.querySelector('text')?.textContent)).toBe('?');
    expect(clean(question?.querySelector('title')?.textContent)).toBe("Produced by this use case's handler, or by another one?");
    expect(question?.getAttribute('aria-label')).toBe("Produced by this use case's handler, or by another one?");
  });

  // Who produced it is no question for a scenario not migrated yet: its When did, only its check is unknown.
  it('draws the wire to what moved while the scenario is not migrated yet dashed, without asking who produced it', async () => {
    const deleted = { system: 'db:orders.order', systemKey: 'db:orders.order', change: { kind: 'countChange', delta: -1 }, samples: [] };
    const { document } = await eventBox({ otherReactions: [], effectsWhileNotMigrated: [deleted] }, { laidOut: true });
    await new Promise((settled) => setTimeout(settled, 50));

    expect(document.querySelectorAll('.uc-out .uc-card-notmig')).toHaveLength(1);
    expect(document.querySelectorAll('#ucWires path.wire-other')).toHaveLength(1);
    expect(document.querySelectorAll('#ucWires .wire-question')).toHaveLength(0);
  });

  it('brings the note forward when its question mark is clicked', async () => {
    const { document } = await eventBox({}, { laidOut: true });
    await new Promise((settled) => setTimeout(settled, 50));

    document.querySelector('#ucWires .wire-question')?.dispatchEvent(new document.defaultView!.MouseEvent('click', { bubbles: true }));

    expect(document.querySelector('.uc-restricted')?.classList.contains('uc-restricted-on')).toBe(true);
  });

  it('shows a table no view declares that the reaction wrote among the other reactions of the message', async () => {
    const { document, clean } = await eventBox({ undeclaredTables: [{ database: 'default', table: 'welcome_log', countChange: 1 }] });

    const tile = document.querySelector('.uc-out .uc-card-other.uc-card-undeclared');
    expect(clean(tile?.textContent)).toContain('welcome_log');
  });

  it('asks whether other handlers listen to the message, then lists what that costs its Then steps and its unchecked effects', async () => {
    const { document, clean } = await eventBox();

    expect(clean(document.querySelector('.uc-restricted strong')?.textContent)).toBe('Do you have several handlers wired to this message?');
    expect(clean(document.querySelector('.uc-restricted')?.textContent)).toContain('If so:');
    expect([...document.querySelectorAll('.uc-restricted li')].map((item) => clean(item.textContent))).toEqual([
      'the effects the Thens check may come from a handler other than the use case\'s, with no way to tell their origin for certain.',
      'the effects your Then steps do not check, shown for information, may come from another handler: they are not necessarily gaps in your scenario.',
    ]);
  });

  it('says in one sentence what several handlers cost its Then steps, when the run saw no unchecked effect', async () => {
    const { document, clean } = await eventBox({ otherReactions: [] });

    expect(document.querySelectorAll('.uc-restricted li')).toHaveLength(0);
    expect(clean(document.querySelector('.uc-restricted')?.textContent)).toBe(
      'Do you have several handlers wired to this message? If several handlers process this message, the effects the Thens check may come from a handler other than the use case\'s. The information available does not tell their origin for certain.',
    );
  });

  it('counts a table no view declares among the unchecked effects of the note', async () => {
    const { document } = await eventBox({ otherReactions: [], undeclaredTables: [{ database: 'default', table: 'welcome_log', countChange: 1 }] });

    expect(document.querySelectorAll('.uc-restricted li')).toHaveLength(2);
  });
});

describe('a mail box the scenario puts down, in the Box', () => {
  const failures = [{ system: 'mail:outbox', family: 'mail' }];
  const mailTiles = (document: { querySelectorAll(selector: string): ArrayLike<{ className: string; textContent: string | null }> }) =>
    Array.from(document.querySelectorAll('.uc-out .uc-card[data-system="mail:outbox"]'));

  it('shows it down among the outputs, though the act wrote nothing to it', async () => {
    const mailDown = { ...grant, effects: [grant.effects[0]], failures };
    const { document } = await scenarioView(execution, { scenarios: [mailDown] });

    const [tile] = mailTiles(document);
    expect(tile?.className).toContain('uc-card-down');
    expect(tile?.textContent).toContain('down');
  });

  it('says on its tile a mail box put down that the act never met (d27)', async () => {
    const mailDown = { ...grant, effects: [grant.effects[0]], failures: [{ system: 'mail:outbox', family: 'mail', outage: 'missed' }] };
    const { document } = await scenarioView(execution, { scenarios: [mailDown] });

    expect(mailTiles(document)[0]?.textContent).toContain('down · never met');
  });

  it('draws the output it expects of the mail box down, not a second tile', async () => {
    const { document } = await scenarioView(execution, { scenarios: [{ ...grant, failures }] });

    const tiles = mailTiles(document);
    expect(tiles).toHaveLength(1);
    expect(tiles[0]?.className).toContain('uc-card-down');
  });

  it('adds no tile when the run already shows the write that failed on the mail box', async () => {
    const mailDown = { ...grant, effects: [grant.effects[0]], failures };
    const attempt = { system: 'mail:outbox → welcome', systemKey: 'mail:outbox', change: { kind: 'entries', count: 1 }, samples: ['{}'] };
    const run = { ...execution, byScenario: { [grant.key]: { ...execution.byScenario[grant.key], silentEffects: [attempt] } } };
    const { document } = await scenarioView(run, { scenarios: [mailDown] });

    expect(document.querySelectorAll('.uc-out .uc-card-down')).toHaveLength(0);
    expect(document.querySelectorAll('.uc-out .uc-card[data-system="mail:outbox → welcome"]')).toHaveLength(1);
  });
});

describe('the tables no view declares, in the Box', () => {
  const writing = (undeclaredTables: unknown) => ({
    ...execution,
    byScenario: { [grant.key]: { ...execution.byScenario[grant.key], undeclaredTables } },
  });

  it('shows among the outputs a table the act wrote that no view declares, with its remedy', async () => {
    const { document } = await scenarioView(writing([{ database: 'default', table: 'customer_addresses', countChange: 1 }]));

    const tile = document.querySelector('.uc-out .uc-card-undeclared');
    const text = (tile?.textContent ?? '').replace(/\s+/g, ' ');
    expect(text).toContain('customer_addresses');
    expect(text).toContain('Declare a view on this table to check what the service writes there');
  });

  it('never shows it as an unasserted effect, the library seeing no row of it', async () => {
    const { document } = await scenarioView(writing([{ database: 'default', table: 'customer_addresses', countChange: 1 }]));

    expect(document.querySelector('.uc-out .uc-card-undeclared.uc-card-obs')).toBeNull();
    expect(document.querySelectorAll('.uc-out .uc-card-obs')).toHaveLength(0);
  });
});

describe('the external API calls on no declared route, in the Box', () => {
  const calling = (undeclaredCalls: unknown) => ({
    ...execution,
    byScenario: { [grant.key]: { ...execution.byScenario[grant.key], undeclaredCalls } },
  });

  // 121: listed apart rather than among the outputs, whether it reads or writes being unknown.
  it('shows a route the act called that no operation declares, with its remedy, outside the outputs', async () => {
    const { document } = await scenarioView(calling([{ method: 'GET', path: '/setups/s1', count: 2 }]));

    const text = (document.querySelector('details.uc-undeclared')?.textContent ?? '').replace(/\s+/g, ' ');
    expect(text).toContain('GET /setups/s1');
    expect(text).toContain('Declare an operation for each route called to tell reads from writes');
    expect(document.querySelectorAll('.uc-out .uc-card-obs')).toHaveLength(0);
  });
});

describe('the calls a static mapping of the suite served, in the Box', () => {
  const relying = {
    ...execution,
    byScenario: {
      [grant.key]: {
        ...execution.byScenario[grant.key],
        staticCalls: [
          { operation: 'inventory:reserve', method: 'POST', path: '/reservations', count: 1 },
          { operation: 'customers:sessions:me', method: 'GET', path: '/customers/me', count: 1 },
          { method: 'GET', path: '/products/mug', count: 2 },
        ],
      },
    },
  };

  it('lists them apart, by operation where one declares the route, with the advice to keep static mappings to plumbing, a call made by mistake named too', async () => {
    const { document, text } = await scenarioView(relying);
    const lines = Array.from(document.querySelectorAll('details.uc-static li'), (line) => (line.textContent ?? '').replace(/\s+/g, ' ').trim());

    expect(text('details.uc-static summary')).toBe('4 calls served by static mappings');
    expect(lines).toEqual(['inventory · reserve POST /reservations called once', 'customers:sessions · me GET /customers/me called once', 'GET /products/mug called 2 times']);
    expect(text('details.uc-static .uc-static-why')).toBe(
      'This scenario uses static mappings. Ideally they are kept to plumbing, not business preparation. If not, write dedicated Givens so your scenarios reflect your business logic. A call served here may also be one the service should not make.',
    );
  });

  it('opens what a call sent and received in the side panel', async () => {
    const sample = JSON.stringify({ method: 'POST', url: '/reservations', bodyText: '', responseStatus: 200, responseBodyText: '{"outcome":"RESERVED"}' });
    const withPayload = {
      ...execution,
      byScenario: { [grant.key]: { ...execution.byScenario[grant.key], staticCalls: [{ operation: 'inventory:reserve', method: 'POST', path: '/reservations', count: 1, samples: [sample] }] } },
    };
    const { document } = await scenarioView(withPayload);

    (document.querySelector('details.uc-static li') as unknown as HTMLElement).click();

    expect(document.getElementById('ucPayloadBody')?.textContent).toContain('RESERVED');
  });

  it('says nothing when no static mapping served the act', async () => {
    const { document } = await scenarioView(execution);

    expect(document.querySelector('details.uc-static')).toBeNull();
  });
});

describe('the Box of a draft', () => {
  // The analysis names the act of a classic When by its raw request.
  const draft = { ...grant, actors: [], startedBy: undefined, actions: ['GET /v1/orders'], gherkin: [{ text: 'a client calls GET /v1/orders', role: 'action', semantic: false }] };
  const incompleteness = (requests: unknown) => ({
    measuredWithRun: true,
    total: 1,
    complete: 0,
    counts: { noUseCase: 1, classicGiven: 0, classicThen: 0, undefinedStep: 0, severalActs: 0, unassertedEffect: 0, uncalledMock: 0, missedOutage: 0, unmockedQuery: 0 },
    scenarios: [{ key: grant.key, problems: [{ kind: 'noUseCase', line: 7 }], requests }],
  });

  it('shows the request of its When as its trigger, and the use case of its route, rather than an unknown actor', async () => {
    const { document, text } = await scenarioView(execution, { scenarios: [draft], incompleteness: incompleteness([{ method: 'GET', path: '/v1/orders', useCase: 'List the orders' }]) });

    expect(text('.uc-actorcard-request .uc-request')).toBe('GET /v1/orders');
    expect(text('.uc-actorcard-request .uc-request-use-case')).toBe('Use case of this route: List the orders');
    expect(document.querySelector('.uc-actors .uc-empty')).toBeNull();
  });

  it('says when no use case has the route of the request', async () => {
    const { text } = await scenarioView(execution, { scenarios: [draft], incompleteness: incompleteness([{ method: 'POST', path: '/orders/batch' }]) });

    expect(text('.uc-actorcard-request .uc-request-use-case')).toBe('No use case has this route: declare it, then play it in the When.');
  });
});

describe('a state change the run saw written', () => {
  // The run names the table with its created rows; the declared change names the table alone, its key.
  const closed = { ...grant, stateChanges: [{ system: 'db:shipping', family: 'database', label: 'shipment', key: 'db:shipping.shipment' }] };
  const written = {
    ...execution,
    byScenario: {
      [grant.key]: {
        ...execution.byScenario[grant.key],
        observedEffects: [
          {
            system: 'db:shipping.shipment / db:shipping.shipment.created',
            systemKey: 'db:shipping.shipment',
            change: { kind: 'entries', count: 2 },
            samples: ['{"action":"DISPATCH_SHIPMENT"}'],
          },
        ],
      },
    },
  };

  it('shows it produced, its payload at hand, rather than not produced', async () => {
    const { document } = await scenarioView(written, { scenarios: [closed] });
    const tile = Array.from(document.querySelectorAll('.uc-out .uc-card')).find((card) => card.textContent?.includes('shipment'));

    expect(tile?.textContent).not.toContain('not produced');
    expect(tile?.className).not.toContain('uc-card-np');
  });
});

describe('the API calls nothing declares', () => {
  const called = {
    ...execution,
    byScenario: {
      [grant.key]: {
        ...execution.byScenario[grant.key],
        undeclaredCalls: [
          { method: 'GET', path: '/carrier/v1/labels', count: 2 },
          { method: 'DELETE', path: '/orders/o1/lines/l1', count: 1 },
        ],
      },
    },
  };

  it('keeps them out of the outputs: whether they read or write, nothing says', async () => {
    const { document } = await scenarioView(called);

    expect(document.querySelector('.uc-out .uc-card-undeclared')).toBeNull();
  });

  it('lists them in a section folded by default, its title counting their routes', async () => {
    const { document, text } = await scenarioView(called);
    const section = document.querySelector('details.uc-undeclared');
    const lines = Array.from(section?.querySelectorAll('li') ?? [], (line) => (line.textContent ?? '').replace(/\s+/g, ' ').trim());

    expect(section?.hasAttribute('open')).toBe(false);
    expect(text('details.uc-undeclared summary')).toBe('2 undeclared API calls detected');
    expect(lines).toEqual(['GET /carrier/v1/labels called 2 times', 'DELETE /orders/o1/lines/l1 called once']);
  });
});


describe('the system sheet keeps its context', () => {
  async function systemSheet() {
    const window = new Window({ url: 'http://localhost/report.html#tab=explorer&explore=systems' });
    windows.push(window);
    window.document.write(renderFromModel({ ...buildReportModel(result), scenarios: [grant], scenariosWithOneAct: [grant], execution } as never));
    await window.happyDOM.waitUntilComplete();
    const document = window.document;
    const click = (element: unknown) => (element as { click(): void }).click();
    click(document.querySelector('#systemCards [data-system]'));
    click(document.querySelector('#systemDlg .system-sheet__scenario'));
    return { document, click };
  }
  const isOpen = (document: { getElementById(id: string): unknown }) => (document.getElementById('systemDlg') as { open: boolean }).open;

  it('shows a scenario of the system inside the sheet, under a trail back to the system', async () => {
    const { document } = await systemSheet();

    expect(isOpen(document)).toBe(true);
    expect(document.querySelector('#systemDlg .trail-crumbs')?.textContent).toContain('›');
    expect(document.querySelector('#systemDlg .trail-level #usecaseBox')).not.toBeNull();
    expect(document.querySelector('#exploreSystems')?.hasAttribute('hidden')).toBe(false);
  });

  it('gives the Box back to the explorer once the trail goes back to the system', async () => {
    const { document, click } = await systemSheet();
    click(document.querySelector('#systemDlg .trail-crumbs .trail-step'));

    expect(document.querySelector('#systemDlg #usecaseBox')).toBeNull();
    expect(document.querySelector('#exploreScenario #usecaseBox')).not.toBeNull();
  });

  it('opens the scenario in the explorer only when asked', async () => {
    const { document, click } = await systemSheet();
    click(document.querySelector('#systemDlg .trail-leave'));

    expect(isOpen(document)).toBe(false);
    expect(document.querySelector('#exploreScenario')?.hasAttribute('hidden')).toBe(false);
  });
});

describe('the scenarios the Explorer offers for their unchecked effects', () => {
  const left = (status: string) => ({
    ...execution,
    byScenario: { [grant.key]: { ...execution.byScenario[grant.key], status, silentEffects: [{ system: 'db:audit.events', systemKey: 'db:audit', change: { kind: 'entries', count: 1 }, samples: [] }] } },
  });

  it('lists a scenario that passed and left an effect no phrase checks', async () => {
    const { document } = await scenarioView(left('passed'));

    expect(document.querySelector('.uc-opt[data-src="silent"]')).not.toBeNull();
  });

  it('leaves out a scenario that failed: it stopped before the phrase that would have checked its effect, as the console says', async () => {
    const { document } = await scenarioView(left('failed'));

    expect(document.querySelector('.uc-opt[data-src="silent"]')).toBeNull();
  });
});
