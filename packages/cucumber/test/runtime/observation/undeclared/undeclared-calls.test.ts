import { describe, expect, it } from 'vitest';
import type { JournalMark, RecordedRequest } from '@semantic-cucumber/system';
import { UndeclaredCalls } from '../../../../src/runtime/observation/undeclared/undeclared-calls';
import { recordedRequest } from '@semantic-cucumber/system/internal';

/** A journal of calls the test appends to, measured like the mock server's. */
function journal() {
  const calls: RecordedRequest[] = [];
  let cleared = false;
  return {
    receive: (method: string, url: string, mountedAt?: string) => calls.push(recordedRequest({ method, url, bodyText: '', ...(mountedAt === undefined ? {} : { mountedAt }) })),
    receiveBody: (method: string, url: string, bodyText: string) => calls.push(recordedRequest({ method, url, bodyText })),
    clear: () => (cleared = true),
    calls: {
      mark: async (): Promise<JournalMark> => ({ at: calls.length }),
      since: async (mark: JournalMark): Promise<RecordedRequest[]> => {
        if (cleared) throw new Error('cleared');
        return calls.slice(mark.at);
      },
    },
  };
}

const declared = () => [{ method: 'POST', path: '/orders/:orderId/access' }];

describe('the external API calls on no declared route, during the When', () => {
  it('names each route called that no operation declares, with how many times the act called it', async () => {
    const mock = journal();
    mock.receive('GET', '/setups/before');
    const watch = new UndeclaredCalls(mock.calls, declared);

    await watch.baseline();
    mock.receive('GET', '/setups/s1');
    mock.receive('GET', '/setups/s1?full=true');
    mock.receive('POST', '/orders/o1/access');
    mock.receive('DELETE', '/setups/s1');
    await watch.snapshot();

    expect(watch.moved()).toEqual([
      { method: 'GET', path: '/setups/s1', count: 2 },
      { method: 'DELETE', path: '/setups/s1', count: 1 },
    ]);
  });

  it('names nothing where no snapshot followed the baseline', async () => {
    const mock = journal();
    const watch = new UndeclaredCalls(mock.calls, declared);

    await watch.baseline();
    mock.receive('GET', '/setups/s1');

    expect(watch.moved()).toEqual([]);
  });

  it('forgets the previous scenario at the next baseline', async () => {
    const mock = journal();
    const watch = new UndeclaredCalls(mock.calls, declared);
    await watch.baseline();
    mock.receive('GET', '/setups/s1');
    await watch.snapshot();

    await watch.baseline();

    expect(watch.moved()).toEqual([]);
  });

  it('names nothing when the journal was cleared during the act, rather than a wrong delta', async () => {
    const mock = journal();
    const watch = new UndeclaredCalls(mock.calls, declared);
    await watch.baseline();
    mock.receive('GET', '/setups/s1');
    mock.clear();

    await watch.snapshot();

    expect(watch.moved()).toEqual([]);
  });

  it('names a call that reached the root on a route its backend only declares under its mount point: sent without the prefix', async () => {
    const mock = journal();
    const routes = () => [
      { method: 'POST', path: '/oauth/token', backend: 'catalog', address: '/catalog' },
      { method: 'POST', path: '/refunds', backend: 'payments', address: '' },
    ];
    const watch = new UndeclaredCalls(mock.calls, routes);

    await watch.baseline();
    mock.receive('POST', '/oauth/token');
    mock.receive('POST', '/oauth/token', '/catalog');
    mock.receive('POST', '/refunds');
    await watch.snapshot();

    expect(watch.moved()).toEqual([{ method: 'POST', path: '/oauth/token', count: 1, expectedAt: [{ backend: 'catalog', address: '/catalog' }] }]);
  });

  it('names every backend that declares the route elsewhere, the call not saying which it was meant for', async () => {
    const mock = journal();
    const routes = () => [
      { method: 'POST', path: '/oauth/token', backend: 'catalog', address: '/catalog' },
      { method: 'POST', path: '/oauth/token', backend: 'payments', address: '/payments' },
    ];
    const watch = new UndeclaredCalls(mock.calls, routes);

    await watch.baseline();
    mock.receive('POST', '/oauth/token');
    await watch.snapshot();

    expect(watch.moved()[0]?.expectedAt).toEqual([
      { backend: 'catalog', address: '/catalog' },
      { backend: 'payments', address: '/payments' },
    ]);
  });
});

describe('the external API calls on a declared route, during the When (d20)', () => {
  const operations = () => [
    { system: 'inventory', operation: 'readStock', method: 'GET', path: '/stock/:sku' },
    { system: 'inventory', operation: 'reserve', method: 'POST', path: '/reservations' },
  ];

  it('counts the calls each operation received, whatever mock answered them, and none outside the act', async () => {
    const mock = journal();
    mock.receive('GET', '/stock/before');
    const watch = new UndeclaredCalls(mock.calls, operations);

    await watch.baseline();
    mock.receive('GET', '/stock/mug');
    mock.receive('GET', '/stock/pen?full=true');
    mock.receive('POST', '/reservations');
    mock.receive('GET', '/setups/s1');
    await watch.snapshot();

    expect(watch.declaredCalls()).toEqual([
      { operation: 'inventory:readStock', count: 2 },
      { operation: 'inventory:reserve', count: 1 },
    ]);
  });

  it('counts a call on a route several operations share under the one whose body it carries', async () => {
    const mock = journal();
    const mails = () => [
      { system: 'mail:outbox', operation: 'welcome', method: 'POST', path: '/mails', carries: (call: RecordedRequest) => call.bodyText.includes('welcome') },
      { system: 'mail:outbox', operation: 'receipt', method: 'POST', path: '/mails', carries: (call: RecordedRequest) => call.bodyText.includes('receipt') },
    ];
    const watch = new UndeclaredCalls(mock.calls, mails);

    await watch.baseline();
    mock.receiveBody('POST', '/mails', '{"template":"receipt"}');
    mock.receiveBody('POST', '/mails', '{"template":"receipt"}');
    mock.receiveBody('POST', '/mails', '{"template":"welcome"}');
    await watch.snapshot();

    expect(watch.declaredCalls()).toEqual([
      { operation: 'mail:outbox:receipt', count: 2 },
      { operation: 'mail:outbox:welcome', count: 1 },
    ]);
  });

  it('counts as undeclared a call whose body no operation of its route names, rather than under one of them', async () => {
    const mock = journal();
    const mails = () => [
      { system: 'mail:outbox', operation: 'welcome', method: 'POST', path: '/mails', carries: (call: RecordedRequest) => call.bodyText.includes('welcome') },
      { system: 'mail:outbox', operation: 'receipt', method: 'POST', path: '/mails', carries: (call: RecordedRequest) => call.bodyText.includes('receipt') },
    ];
    const watch = new UndeclaredCalls(mock.calls, mails);

    await watch.baseline();
    mock.receiveBody('POST', '/mails', '{"template":"farewell"}');
    await watch.snapshot();

    expect(watch.declaredCalls()).toEqual([]);
    expect(watch.moved()).toEqual([{ method: 'POST', path: '/mails', count: 1 }]);
  });

  it('counts a call two operations share once, on the first that declares its route', async () => {
    const mock = journal();
    const shared = () => [...operations(), { system: 'inventory', operation: 'readStockAgain', method: 'GET', path: '/stock/:sku' }];
    const watch = new UndeclaredCalls(mock.calls, shared);

    await watch.baseline();
    mock.receive('GET', '/stock/mug');
    await watch.snapshot();

    expect(watch.declaredCalls()).toEqual([{ operation: 'inventory:readStock', count: 1 }]);
  });
});


describe('the undeclared calls of a front act, said without being claimed', () => {
  it('sorts them into those that seem to authenticate, those made while a page loaded, and those after', async () => {
    const mock = journal();
    const watch = new UndeclaredCalls(mock.calls, declared);

    await watch.baseline();
    await watch.spanStarts();
    mock.receive('GET', '/.well-known/openid-configuration');
    mock.receive('GET', '/flags');
    mock.receive('POST', '/orders/o1/access');
    await watch.spanEnds();
    mock.receive('POST', '/realms/shop/protocol/openid-connect/token');
    mock.receive('GET', '/flags');
    mock.receive('GET', '/inbox');
    await watch.snapshot();

    expect(watch.unverified()).toEqual({
      authentication: [
        { method: 'GET', path: '/.well-known/openid-configuration', count: 1 },
        { method: 'POST', path: '/realms/shop/protocol/openid-connect/token', count: 1 },
      ],
      duringLoading: [{ method: 'GET', path: '/flags', count: 1 }],
      afterOpening: [
        { method: 'GET', path: '/flags', count: 1 },
        { method: 'GET', path: '/inbox', count: 1 },
      ],
    });
  });

  it('keeps every undeclared call among those of the act for a scenario of the back', async () => {
    const mock = journal();
    const watch = new UndeclaredCalls(mock.calls, declared);

    await watch.baseline();
    await watch.spanStarts();
    mock.receive('GET', '/flags');
    await watch.spanEnds();
    mock.receive('GET', '/flags');
    await watch.snapshot();

    expect(watch.moved()).toEqual([{ method: 'GET', path: '/flags', count: 2 }]);
  });

  it('forgets the spans of the previous scenario at the next baseline', async () => {
    const mock = journal();
    const watch = new UndeclaredCalls(mock.calls, declared);
    await watch.baseline();
    await watch.spanStarts();
    mock.receive('GET', '/flags');
    await watch.spanEnds();

    await watch.baseline();
    mock.receive('GET', '/flags');
    await watch.snapshot();

    expect(watch.unverified()).toEqual({ authentication: [], duringLoading: [], afterOpening: [{ method: 'GET', path: '/flags', count: 1 }] });
  });

  it('says nothing of a span whose journal could not be read', async () => {
    const mock = journal();
    const watch = new UndeclaredCalls(mock.calls, declared);
    await watch.baseline();
    await watch.spanStarts();
    mock.receive('GET', '/flags');
    mock.clear();
    await watch.spanEnds();
    await watch.snapshot();

    expect(watch.unverified()).toEqual({ authentication: [], duringLoading: [], afterOpening: [] });
  });
});

describe('the queries of the act no mock answered', () => {
  const routes = () => [
    { method: 'GET', path: '/products/:sku', system: 'catalog', operation: 'readProduct', reads: true },
    { method: 'POST', path: '/reservations', system: 'inventory', operation: 'reserve', reads: false },
  ];
  const called = (method: string, url: string, matched?: boolean): RecordedRequest =>
    recordedRequest({ method, url, bodyText: '', ...(matched === undefined ? {} : { matched }), ...(matched === false ? { responseStatus: 404 } : {}) });

  async function unmockedAmong(calls: readonly RecordedRequest[]) {
    const received: RecordedRequest[] = [];
    const watch = new UndeclaredCalls({ mark: async () => ({ at: 0 }), since: async () => received }, routes);
    await watch.baseline();
    received.push(...calls);
    await watch.snapshot();
    return watch.unmockedQueries();
  }

  it('names the declared query called and how many times, with what each call got back', async () => {
    const [query, ...others] = await unmockedAmong([called('GET', '/products/mug-old', false), called('GET', '/products/mug-old', false), called('GET', '/products/mug-blue', true)]);

    expect(others).toEqual([]);
    expect(query).toMatchObject({ operation: 'catalog:readProduct', method: 'GET', path: '/products/mug-old', count: 2 });
    expect(JSON.parse(query?.samples[0] ?? '{}')).toMatchObject({ responseStatus: 404 });
  });

  it('leaves a command no mock answered to the outputs, which already show it', async () => {
    expect(await unmockedAmong([called('POST', '/reservations', false)])).toEqual([]);
  });

  it('leaves a call on no declared route to the undeclared calls', async () => {
    expect(await unmockedAmong([called('GET', '/flags', false)])).toEqual([]);
  });

  it('tells nothing of a call whose journal does not say whether a mock answered', async () => {
    expect(await unmockedAmong([called('GET', '/products/mug-old')])).toEqual([]);
  });
});
