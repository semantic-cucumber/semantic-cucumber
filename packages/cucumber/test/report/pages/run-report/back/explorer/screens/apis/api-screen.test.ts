import { describe, expect, it } from 'vitest';
import { apiComparisonScreenOf, sideBySide } from '../../../../../../../../src/report/pages/run-report/back/explorer/screens/apis/api-compare';
import {
  apiComparisonChoicesOf,
  apiDetailOf,
  apiListOf,
  apisScreenOf,
  type ApiCallReading,
  type ApiScenarioReading,
  type ApiScenarioRun,
  type ApiSystemReading,
  type ApiViewInput,
} from '../../../../../../../../src/report/pages/run-report/back/explorer/screens/apis/api-view';
import { inEnglish } from '../../../home/in-english';

const recorded = (call: Record<string, unknown>) => JSON.stringify(call);
const alice = recorded({ method: 'GET', url: '/users/alice', responseStatus: 200, responseBody: '{"name":"Alice"}' });
const unknown = recorded({ method: 'GET', url: '/users/bob', responseStatus: 404 });
const granted = recorded({ method: 'POST', url: '/users/alice/access', responseStatus: 201 });

const apis: ApiSystemReading[] = [
  {
    system: 'customers:directory',
    view: 'directory',
    family: 'partner',
    backend: 'customers',
    endpoints: [
      { key: 'customers:directory:getCustomer', kind: 'query', operation: 'Get a user', method: 'GET', path: '/users/{id}', description: 'Reads a user by its id' },
      { key: 'customers:directory:addAddress', kind: 'command', operation: 'Grant access', description: 'addAddress' },
    ],
  },
  {
    system: 'carrier:tracking-api',
    view: 'tracking-api',
    family: 'partner',
    endpoints: [
      { key: 'carrier:tracking-api:track', kind: 'query', operation: 'Track a parcel', method: 'GET', path: '/parcels/{id}' },
      { key: 'carrier:tracking-api:book', kind: 'command', operation: 'Book a pickup', method: 'POST', path: '/pickups' },
    ],
  },
  {
    system: 'customers:addresses',
    view: 'addresses',
    family: 'partner',
    backend: 'customers',
    endpoints: [{ key: 'customers:addresses:cancel', kind: 'command', operation: 'Cancel an order', method: 'POST', path: '/orders/{id}/cancel' }],
  },
  { system: 'mail:outbox', view: 'outbox', family: 'mail', endpoints: [{ key: 'mail:outbox:send', kind: 'command', operation: 'Send a mail' }] },
];

interface Scenario extends ApiScenarioReading {
  readonly run?: ApiScenarioRun;
}

const scenarios: Scenario[] = [
  {
    label: 'Ships an order',
    inputs: [{ system: 'customers:directory', kinds: { addAddress: 'command' } }],
    gherkin: [
      { text: 'Given the user Alice exists', role: 'context', systems: [{ key: 'customers:directory:getCustomer' }] },
      { text: 'Then the access is granted', role: 'outcome', systems: [{ key: 'customers:directory:addAddress' }] },
    ],
    run: {
      consumedQueries: [
        { system: 'customers:directory:getCustomer', samples: [alice] },
        { system: 'customers:directory:addAddress', samples: [granted] },
      ],
      observedEffects: [{ system: 'customers:directory:addAddress', samples: [granted] }],
    },
  },
  {
    scenario: 'Reads an order',
    gherkin: [
      { text: 'Given the user Alice exists', role: 'context', systems: [{ key: 'customers:directory:getCustomer' }] },
      { text: 'Then no pickup is booked', role: 'outcome', systems: [{ key: 'carrier:tracking-api:book', absent: true }] },
    ],
    run: { consumedQueries: [{ system: 'customers:directory:getCustomer', samples: [alice] }] },
  },
  {
    label: 'Tracks a lost parcel',
    gherkin: [
      { text: 'Given the user Bob is unknown', role: 'context', systems: [{ key: 'customers:directory:getCustomer' }] },
      { text: 'Given the carrier has the parcel', role: 'context', systems: [{ key: 'carrier:tracking-api' }] },
      { text: 'Then a pickup is booked', role: 'outcome', systems: [{ key: 'carrier:tracking-api:book' }] },
    ],
    run: {
      consumedQueries: [{ system: 'customers:directory:getCustomer', samples: [unknown] }],
      silentEffects: [{ system: 'carrier:tracking-api:book', samples: ['{"note":"not a call"}'] }],
    },
  },
  {
    label: 'Cancels an order',
    gherkin: [{ text: 'When the order is cancelled', role: 'action', systems: [{ key: 'customers:addresses:cancel' }] }],
  },
];

/** The status and the body of a recorded call; none for a sample that is not one. */
const responseOf = (call: ApiCallReading): string | null => {
  const sample = JSON.parse(call.samples?.[0] ?? '{}') as Record<string, unknown>;
  return typeof sample['method'] === 'string' && typeof sample['url'] === 'string' ? `${String(sample['responseStatus'])} ${String(sample['responseBody'] ?? '')}` : null;
};

const input: ApiViewInput<Scenario> = { apis, scenarios, runOf: (scenario) => scenario.run, responseOf, standingOf: () => 'played' };

describe('the list of the APIs view', () => {
  it('lists the reads: the queries and the commands a scenario reads, gathered by backend, each counted', () => {
    expect(inEnglish(apiListOf(input, 'query', null))).toEqual({
      nodes: [
        {
          title: 'customers',
          family: 'partner',
          underBackend: true,
          systems: [
            {
              view: 'directory',
              endpoints: [
                { key: 'customers:directory:getCustomer', operation: 'Get a user', route: { method: 'GET', path: '/users/{id}' }, counts: ['stubbed in 3 scenarios'], chosen: false },
                {
                  key: 'customers:directory:addAddress',
                  operation: 'Grant access',
                  route: { method: 'POST', path: '/users/alice/access' },
                  counts: ['stubbed in 1 scenario'],
                  chosen: false,
                },
              ],
            },
          ],
        },
        {
          title: 'tracking-api',
          family: 'partner',
          underBackend: false,
          systems: [
            {
              view: 'tracking-api',
              endpoints: [
                {
                  key: 'carrier:tracking-api:track',
                  operation: 'Track a parcel',
                  route: { method: 'GET', path: '/parcels/{id}' },
                  counts: ['stubbed in 1 scenario'],
                  chosen: false,
                },
              ],
            },
          ],
        },
      ],
    });
  });

  it('lists the writes, the systems of a backend gathered under it though the model keeps them apart', () => {
    expect(inEnglish(apiListOf(input, 'command', null))).toEqual({
      nodes: [
        {
          title: 'customers',
          family: 'partner',
          underBackend: true,
          systems: [
            {
              view: 'directory',
              endpoints: [
                {
                  key: 'customers:directory:addAddress',
                  operation: 'Grant access',
                  route: { method: 'POST', path: '/users/alice/access' },
                  counts: ['checked in 1 scenario'],
                  chosen: false,
                },
              ],
            },
            {
              view: 'addresses',
              endpoints: [
                { key: 'customers:addresses:cancel', operation: 'Cancel an order', route: { method: 'POST', path: '/orders/{id}/cancel' }, counts: ['no scenario'], chosen: false },
              ],
            },
          ],
        },
        {
          title: 'tracking-api',
          family: 'partner',
          underBackend: false,
          systems: [
            {
              view: 'tracking-api',
              endpoints: [
                {
                  key: 'carrier:tracking-api:book',
                  operation: 'Book a pickup',
                  route: { method: 'POST', path: '/pickups' },
                  counts: ['checked in 1 scenario', 'absence checked in 1 scenario'],
                  chosen: false,
                },
              ],
            },
          ],
        },
        {
          title: 'outbox',
          family: 'mail',
          underBackend: false,
          systems: [{ view: 'outbox', endpoints: [{ key: 'mail:outbox:send', operation: 'Send a mail', counts: ['no scenario'], chosen: false }] }],
        },
      ],
    });
  });

  it('marks the endpoint chosen with a click', () => {
    const list = apiListOf(input, 'command', 'carrier:tracking-api:book');
    expect('nodes' in list ? list.nodes.flatMap((node) => node.systems.flatMap((system) => system.endpoints.map((endpoint) => [endpoint.key, endpoint.chosen]))) : list).toEqual([
      ['customers:directory:addAddress', false],
      ['customers:addresses:cancel', false],
      ['carrier:tracking-api:book', true],
      ['mail:outbox:send', false],
    ]);
  });

  it('says so when a mode has no endpoint', () => {
    const readsOnly = { ...input, apis: [apis[1]!].map((system) => ({ ...system, endpoints: system.endpoints.filter((endpoint) => endpoint.kind === 'query') })) };
    expect(inEnglish(apiListOf(readsOnly, 'command', null))).toEqual({ empty: 'No write endpoint.' });
  });
});

describe('the sheet of an endpoint', () => {
  it('shows the first endpoint of the mode when the chosen one is not of it', () => {
    const detail = apiDetailOf(input, 'command', 'customers:directory:getCustomer');
    expect('chosen' in detail ? detail.chosen : detail).toEqual('customers:directory:addAddress');
  });

  it('gathers the mocks that put the same phrase and the same answer, each with its context', () => {
    expect(inEnglish(apiDetailOf(input, 'query', 'customers:directory:getCustomer'))).toEqual({
      chosen: 'customers:directory:getCustomer',
      nature: 'input · query',
      operation: 'Get a user',
      route: { method: 'GET', path: '/users/{id}' },
      description: 'Reads a user by its id',
      items: [
        {
          title: 'Given the user Alice exists',
          value: { system: 'customers:directory:getCustomer', samples: [alice] },
          evidence: 'captured',
          response: '200 {"name":"Alice"}',
          comparable: true,
          context: { key: 'apis.contextMany', names: ['Ships an order', 'Reads an order'] },
        },
        {
          title: 'Given the user Bob is unknown',
          value: { system: 'customers:directory:getCustomer', samples: [unknown] },
          evidence: 'captured',
          response: '404 ',
          comparable: true,
          context: { key: 'apis.contextOne', names: ['Tracks a lost parcel'] },
        },
      ],
    });
  });

  it('tells a command read as an input, its route taken from the call the run recorded', () => {
    expect(inEnglish(apiDetailOf(input, 'query', 'customers:directory:addAddress'))).toEqual({
      chosen: 'customers:directory:addAddress',
      nature: 'input · command, its answer read',
      operation: 'Grant access',
      route: { method: 'POST', path: '/users/alice/access' },
      description: 'addAddress',
      items: [
        {
          title: 'Then the access is granted',
          value: { system: 'customers:directory:addAddress', samples: [granted] },
          evidence: 'captured',
          response: '201 ',
          comparable: false,
          context: { key: 'apis.contextOne', names: ['Ships an order'] },
        },
      ],
    });
  });

  it('tells an output checked in one scenario and verified absent in another', () => {
    expect(inEnglish(apiDetailOf(input, 'command', 'carrier:tracking-api:book'))).toEqual({
      chosen: 'carrier:tracking-api:book',
      nature: 'output · command',
      operation: 'Book a pickup',
      route: { method: 'POST', path: '/pickups' },
      items: [
        {
          title: 'Then no pickup is booked',
          value: null,
          evidence: 'verifiedAbsent',
          response: null,
          comparable: false,
          context: { key: 'apis.contextOne', names: ['Reads an order'] },
        },
        {
          title: 'Given the carrier has the parcel',
          value: { system: 'carrier:tracking-api:book', samples: ['{"note":"not a call"}'] },
          evidence: 'captured',
          response: null,
          comparable: false,
          context: { key: 'apis.contextOne', names: ['Tracks a lost parcel'] },
        },
      ],
    });
  });

  it('tells an endpoint no scenario mocks', () => {
    expect(inEnglish(apiDetailOf(input, 'command', 'mail:outbox:send'))).toEqual({
      chosen: 'mail:outbox:send',
      nature: 'output · command',
      operation: 'Send a mail',
      items: [],
      noMock: 'No scenario stubs this endpoint.',
    });
  });

  it('tells a project without an endpoint', () => {
    expect(inEnglish(apiDetailOf({ ...input, apis: [] }, 'query', null))).toEqual({ empty: 'No endpoint.' });
  });

  const saidOf = (over: Partial<ApiViewInput<Scenario>>) => {
    const screen = inEnglish(apisScreenOf({ ...input, runOf: () => ({}), ...over }, 'query', 'customers:directory:getCustomer', () => ({}) as never)) as { detail: { items: { response: { said?: string } }[] } };
    return [...new Set(screen.detail.items.map((item) => item.response.said))];
  };

  it('says of a scenario the run left out that this run did not play it, or the stack that did not when the run names its stacks', () => {
    expect(saidOf({ standingOf: () => 'leftOut' })).toEqual(['scenario not played by this run']);
    expect(saidOf({ standingOf: () => 'leftOut', leftOutOnStack: 'mongo' })).toEqual(['scenario not played on mongo']);
  });

  it('says of a scenario the run skipped that no call was seen for that reason', () => {
    expect(saidOf({ standingOf: () => 'skipped' })).toEqual(['no call seen, as the scenario was skipped']);
  });

  it('tells the values were not captured when nothing ran', () => {
    const detail = apiDetailOf({ ...input, standingOf: () => 'noRun', runOf: () => undefined }, 'query', 'customers:directory:getCustomer');
    expect('items' in detail ? detail.items.map((item) => [item.title, item.evidence, item.comparable]) : detail).toEqual([
      ['Given the user Alice exists', 'notCaptured', false],
      ['Given the user Bob is unknown', 'notCaptured', false],
    ]);
  });
});

describe('the comparison of two mocks', () => {
  it('offers the other mocks that answer differently', () => {
    const items = [
      { title: 'Alice', value: null, evidence: 'captured', response: '200 a', comparable: true, context: { key: 'apis.contextOne', names: ['A'] } },
      { title: 'Bob', value: null, evidence: 'captured', response: '404 ', comparable: true, context: { key: 'apis.contextOne', names: ['B'] } },
      { title: 'Alice again', value: null, evidence: 'captured', response: '200 a', comparable: true, context: { key: 'apis.contextOne', names: ['C'] } },
      { title: 'Never called', value: null, evidence: 'verifiedAbsent', response: null, comparable: false, context: { key: 'apis.contextOne', names: ['D'] } },
      { title: 'Carol', value: null, evidence: 'captured', response: '200 c', comparable: true, context: { key: 'apis.contextOne', names: ['E'] } },
    ] as const;
    expect([apiComparisonChoicesOf(items, 0), apiComparisonChoicesOf(items, 1)]).toEqual([
      [1, 4],
      [0, 2, 4],
    ]);
  });

  it('puts the removed lines on the left and the added ones on the right, the common ones facing', () => {
    expect(sideBySide('GET /users/alice\n\n→ 200\nname\nage', 'GET /users/alice\n\n→ 404\nerror\ncode\nage')).toEqual([
      { left: 'GET /users/alice', right: 'GET /users/alice', leftTone: 'ctx', rightTone: 'ctx' },
      { left: '', right: '', leftTone: 'ctx', rightTone: 'ctx' },
      { left: '→ 200', right: '→ 404', leftTone: 'del', rightTone: 'add' },
      { left: 'name', right: 'error', leftTone: 'del', rightTone: 'add' },
      { left: '', right: 'code', leftTone: 'nil', rightTone: 'add' },
      { left: 'age', right: 'age', leftTone: 'ctx', rightTone: 'ctx' },
    ]);
  });
});

const samplesView = (samples: readonly string[] | undefined) => ({ kind: 'samples' as const, items: (samples ?? []).map((text) => ({ kind: 'raw' as const, text })) });

describe('the screen of the APIs view', () => {
  it('joins the counts of each endpoint of the list', () => {
    const list = apisScreenOf(input, 'command', null, samplesView).list;
    expect('nodes' in list ? list.nodes.flatMap((node) => node.systems.flatMap((system) => system.endpoints.map((endpoint) => [endpoint.key, endpoint.counts]))) : list).toEqual([
  ['customers:directory:addAddress', { list: [{ key: 'apis.checkedIn', params: { count: 1 } }], as: 'dots' }],
  ['customers:addresses:cancel', { list: [{ key: 'apis.noScenario' }], as: 'dots' }],
  ['carrier:tracking-api:book', { list: [{ key: 'apis.checkedIn', params: { count: 1 } }, { key: 'apis.absentIn', params: { count: 1 } }], as: 'dots' }],
  ['mail:outbox:send', { list: [{ key: 'apis.noScenario' }], as: 'dots' }],
]);
  });

  it('says each mock of the sheet: its title, its comparison, its response and its context', () => {
    expect(apisScreenOf(input, 'query', null, samplesView).detail).toEqual({
  chosen: 'customers:directory:getCustomer',
  nature: { key: 'apis.inputQuery' },
  operation: 'Get a user',
  route: { method: 'GET', path: '/users/{id}' },
  description: 'Reads a user by its id',
  noMock: null,
  items: [
    {
      title: 'Given the user Alice exists',
      sample: alice,
      compare: { key: 'apis.compareWith' },
      choices: [{ index: 1, title: 'Given the user Bob is unknown' }],
      response: { samples: { kind: 'samples', items: [{ kind: 'raw', text: alice }] } },
      context: { key: 'apis.contextMany', params: { count: 2, names: 'Ships an order, Reads an order' } },
    },
    {
      title: 'Given the user Bob is unknown',
      sample: unknown,
      compare: { key: 'apis.compareWith' },
      choices: [{ index: 0, title: 'Given the user Alice exists' }],
      response: { samples: { kind: 'samples', items: [{ kind: 'raw', text: unknown }] } },
      context: { key: 'apis.contextOne', params: { name: 'Tracks a lost parcel' } },
    },
  ],
});
  });

  it('says what proves a mock that has no value, and the sheet of an endpoint no scenario mocks', () => {
    expect([apisScreenOf(input, 'command', 'carrier:tracking-api:book', samplesView).detail, apisScreenOf(input, 'command', 'mail:outbox:send', samplesView).detail]).toEqual([
  {
    chosen: 'carrier:tracking-api:book',
    nature: { key: 'apis.outputCommand' },
    operation: 'Book a pickup',
    route: { method: 'POST', path: '/pickups' },
    noMock: null,
    items: [
      {
        title: 'Then no pickup is booked',
        compare: null,
        choices: [],
        response: { evidence: 'verifiedAbsent', said: { key: 'apis.verifiedAbsent' } },
        context: { key: 'apis.contextOne', params: { name: 'Reads an order' } },
      },
      {
        title: 'Given the carrier has the parcel',
        sample: '{"note":"not a call"}',
        compare: null,
        choices: [],
        response: { samples: { kind: 'samples', items: [{ kind: 'raw', text: '{"note":"not a call"}' }] } },
        context: { key: 'apis.contextOne', params: { name: 'Tracks a lost parcel' } },
      },
    ],
  },
  {
    chosen: 'mail:outbox:send',
    nature: { key: 'apis.outputCommand' },
    operation: 'Send a mail',
    noMock: { key: 'apis.noMock' },
    items: [],
  },
]);
  });
});

describe('the screen of the comparison of two mocks', () => {
  it('titles the comparison and sets the two exchanges side by side', () => {
    const labels = { noBody: 'no body', nonJson: 'not JSON', uncaptured: 'not captured', servedFile: 'file {name}' };
    expect(
      apiComparisonScreenOf(
        { title: 'Alice', sample: JSON.stringify({ method: 'GET', url: '/users/alice', responseStatus: 200, responseBody: '{"name":"Alice"}' }) },
        { title: 'Bob', sample: JSON.stringify({ method: 'GET', url: '/users/bob', responseStatus: 404, responseBody: 'nobody here' }) },
        labels,
      ),
    ).toEqual({
  title: 'Alice',
  headings: ['Alice', 'Bob'],
  rows: [
    { left: 'GET /users/alice', right: 'GET /users/bob', leftTone: 'del', rightTone: 'add' },
    { left: '', right: '', leftTone: 'ctx', rightTone: 'ctx' },
    { left: '→ 200', right: '→ 404', leftTone: 'del', rightTone: 'add' },
    { left: '{', right: '(not JSON)', leftTone: 'del', rightTone: 'add' },
    { left: '  "name": "Alice"', right: 'nobody here', leftTone: 'del', rightTone: 'add' },
    { left: '}', right: '', leftTone: 'del', rightTone: 'nil' },
  ],
});
  });
});
