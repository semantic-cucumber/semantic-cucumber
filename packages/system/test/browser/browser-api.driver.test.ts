import { afterEach, describe, expect, it } from 'vitest';
import { BrowserApiDriver, type BrowserNetwork, type InterceptedRequest, type InterceptedResponse } from '../../src/browser/browser-api.driver';
import { forgetCaches } from '../../src/http/caches';
import { Operation, type Query } from '../../src/http/operations/operation';
import { ExternalApiSystem } from '../../src/http/operations/operation-composite';
import { useDrivers } from '../../src/drivers/driver-registry';
import { STUB_CASES } from '../http/stub-match.cases';

function fakeNetwork() {
  let handler: ((request: InterceptedRequest) => InterceptedResponse | null) | undefined;
  const network: BrowserNetwork = {
    async route(handle) {
      handler = handle;
    },
    routeWebSocket: () => ({ send: async () => {}, onMessage: () => {} }),
  };
  const send = (request: Partial<InterceptedRequest> & { method: string; url: string }): InterceptedResponse | null =>
    handler!({ headers: {}, body: '', ...request });
  return { network, send };
}

afterEach(() => forgetCaches());

describe('BrowserApiDriver', () => {
  it('serves the response of the stub that matches method + path', async () => {
    const net = fakeNetwork();
    const driver = BrowserApiDriver.of(net.network);

    await driver.stub({ name: 'getTasks', match: { method: 'GET', path: '/api/tasks' }, response: { status: 200, body: [{ id: 1 }] } });

    expect(net.send({ method: 'GET', url: 'http://localhost:4300/api/tasks' })).toEqual({
      status: 200,
      body: JSON.stringify([{ id: 1 }]),
      contentType: 'application/json',
    });
  });

  it('answers a mock given no body without a body, rather than an invented {}', async () => {
    const net = fakeNetwork();
    const driver = BrowserApiDriver.of(net.network);

    await driver.stub({ name: 'catalogDown', match: { method: 'GET', path: '/api/products' }, response: { status: 503 } });

    expect(net.send({ method: 'GET', url: 'http://localhost:4300/api/products' })).toEqual({ status: 503, body: '' });
  });

  // A scenario that places no mock, played alone or first, would otherwise read no call at all: a zero, not a gap.
  it('keeps in the journal a call the page makes before any mock is placed', async () => {
    const net = fakeNetwork();
    const driver = BrowserApiDriver.of(net.network);
    await driver.startRecordingCalls();

    expect(net.send({ method: 'GET', url: 'http://localhost:4300/api/catalog/categories/lamps/products' })).toBeNull();

    expect((await driver.everything()).map(({ method, url }) => `${method} ${url}`)).toEqual(['GET http://localhost:4300/api/catalog/categories/lamps/products']);
  });

  it('lets through (null) a call no stub matches', async () => {
    const net = fakeNetwork();
    const driver = BrowserApiDriver.of(net.network);
    await driver.stub({ name: 'getTasks', match: { method: 'GET', path: '/api/tasks' }, response: { status: 200 } });

    expect(net.send({ method: 'POST', url: 'http://localhost:4300/api/tasks' })).toBeNull();
  });

  it('records the received calls, readable through recorded and everything', async () => {
    const net = fakeNetwork();
    const driver = BrowserApiDriver.of(net.network);
    await driver.stub({ name: 'getTasks', match: { method: 'GET', path: '/api/tasks' }, response: { status: 200, body: [] } });

    net.send({ method: 'GET', url: 'http://localhost:4300/api/tasks' });

    expect(await driver.recorded('getTasks')).toEqual([
      { url: 'http://localhost:4300/api/tasks', method: 'GET', body: undefined, bodyText: '', headers: {}, responseStatus: 200, responseBody: [], responseBodyText: '[]' },
    ]);
    expect(await driver.everything()).toHaveLength(1);
  });

  it('keeps the headers the page sent the call with, under lowercase names', async () => {
    const net = fakeNetwork();
    const driver = BrowserApiDriver.of(net.network);
    await driver.stub({ name: 'getTasks', match: { method: 'GET', path: '/api/tasks' }, response: { status: 200, body: [] } });

    net.send({ method: 'GET', url: 'http://localhost:4300/api/tasks', headers: { Authorization: 'Bearer page-token' } });
    net.send({ method: 'GET', url: 'http://localhost:4300/api/unmocked', headers: { 'X-Trace': 't-1' } });

    const [served, unmocked] = await driver.everything();
    expect(served!.headers).toEqual({ authorization: 'Bearer page-token' });
    expect(unmocked!.headers).toEqual({ 'x-trace': 't-1' });
  });

  it('binds a :param through where and tells two resources apart', async () => {
    const net = fakeNetwork();
    const driver = BrowserApiDriver.of(net.network);
    await driver.stub({ name: 'task', match: { method: 'GET', path: '/api/tasks/:id' }, where: { id: '2' }, response: { status: 200 } });

    expect(net.send({ method: 'GET', url: 'http://localhost:4300/api/tasks/2' })).not.toBeNull();
    expect(net.send({ method: 'GET', url: 'http://localhost:4300/api/tasks/3' })).toBeNull();
  });

  it('binds a query param through where and tells two searches apart', async () => {
    const net = fakeNetwork();
    const driver = BrowserApiDriver.of(net.network);
    await driver.stub({ name: 'search', match: { method: 'GET', path: '/api/people' }, where: { q: 'ali' }, response: { status: 200, body: [{ name: 'Alice' }] } });

    expect(net.send({ method: 'GET', url: 'http://localhost:4300/api/people?q=ali' })).not.toBeNull();
    expect(net.send({ method: 'GET', url: 'http://localhost:4300/api/people?q=bob' })).toBeNull();
    expect(net.send({ method: 'GET', url: 'http://localhost:4300/api/people' })).toBeNull();
  });

  it('tells query param and path param apart in the same where', async () => {
    const net = fakeNetwork();
    const driver = BrowserApiDriver.of(net.network);
    await driver.stub({ name: 'orderSearch', match: { method: 'GET', path: '/api/orders/:orderId/people' }, where: { orderId: '7', q: 'ali' }, response: { status: 200 } });

    expect(net.send({ method: 'GET', url: 'http://localhost:4300/api/orders/7/people?q=ali' })).not.toBeNull();
    expect(net.send({ method: 'GET', url: 'http://localhost:4300/api/orders/7/people?q=bob' })).toBeNull();
    expect(net.send({ method: 'GET', url: 'http://localhost:4300/api/orders/9/people?q=ali' })).toBeNull();
  });

  it('matches on a contains body constraint', async () => {
    const net = fakeNetwork();
    const driver = BrowserApiDriver.of(net.network);
    await driver.stub({
      name: 'createDone',
      match: { method: 'POST', path: '/api/tasks', body: { matches: [{ status: 'Done' }] } },
      response: { status: 201 },
    });

    expect(net.send({ method: 'POST', url: 'http://localhost:4300/api/tasks', body: JSON.stringify({ title: 'x', status: 'Done' }) })).not.toBeNull();
    expect(net.send({ method: 'POST', url: 'http://localhost:4300/api/tasks', body: JSON.stringify({ title: 'x', status: 'To do' }) })).toBeNull();
  });

  it('returns the last placed body for the prev accumulation', async () => {
    const net = fakeNetwork();
    const driver = BrowserApiDriver.of(net.network);
    await driver.stub({ name: 'getTasks', match: { method: 'GET', path: '/api/tasks' }, response: { status: 200, body: [{ id: 1 }] } });

    expect(driver.placed('getTasks')).toEqual([{ id: 1 }]);
  });

  it('forgets stubs and journal between scenarios (rememberCache)', async () => {
    const net = fakeNetwork();
    const driver = BrowserApiDriver.of(net.network);
    await driver.stub({ name: 'getTasks', match: { method: 'GET', path: '/api/tasks' }, response: { status: 200, body: [] } });
    net.send({ method: 'GET', url: 'http://localhost:4300/api/tasks' });

    await forgetCaches();

    expect(await driver.everything()).toEqual([]);
    expect(net.send({ method: 'GET', url: 'http://localhost:4300/api/tasks' })).toBeNull();
  });
});

// The doc promises the stub "matched as WireMock matches": one table, played here and against a real WireMock.
describe('the browser’s interception answers the calls WireMock answers', () => {
  for (const { why, match, where, call, served } of STUB_CASES) {
    it(`${served ? 'serves' : 'leaves'} a call with ${why}`, async () => {
      const net = fakeNetwork();
      const driver = BrowserApiDriver.of(net.network);
      await driver.stub({ name: 'stub', match, ...(where !== undefined ? { where } : {}), response: { status: 200 } });

      const answer = net.send({
        method: call.method,
        url: `http://localhost:4300${call.path}`,
        headers: call.headers ?? {},
        body: call.body === undefined ? '' : JSON.stringify(call.body),
      });

      expect(answer !== null).toBe(served);
    });
  }

  // WireMock keeps a call no stub matched in its journal: the back sees it among the calls on a route.
  it('keeps a call no stub answers in the journal of every call, with no response', async () => {
    const net = fakeNetwork();
    const driver = BrowserApiDriver.of(net.network);
    await driver.stub({ name: 'placeOrder', match: { method: 'POST', path: '/orders', body: { equals: { quantity: 1 } } }, response: { status: 201 } });

    net.send({ method: 'POST', url: 'http://localhost:4300/orders', body: '{"quantity":2}' });

    expect(await driver.recorded('placeOrder')).toEqual([]);
    expect(await driver.everything()).toEqual([{ url: 'http://localhost:4300/orders', method: 'POST', body: { quantity: 2 }, bodyText: '{"quantity":2}', headers: {} }]);
  });

  it('serves the bytes of a file under its type', async () => {
    const net = fakeNetwork();
    const driver = BrowserApiDriver.of(net.network);
    const bytes = new Uint8Array([0xff, 0xd8, 0xff]);

    await driver.stub({ name: 'thumbnail', match: { method: 'GET', path: '/api/thumbnails/:id' }, response: { status: 200, file: { name: 'fixtures/beach.jpg', contentType: 'image/jpeg', bytes } } });

    expect(net.send({ method: 'GET', url: 'http://localhost:4300/api/thumbnails/7' })).toEqual({ status: 200, body: bytes, contentType: 'image/jpeg' });
  });

  it('records a call answered by a file with the file it got, never its bytes', async () => {
    const net = fakeNetwork();
    const driver = BrowserApiDriver.of(net.network);
    await driver.stub({
      name: 'thumbnail',
      match: { method: 'GET', path: '/api/thumbnails/:id' },
      response: { status: 200, file: { name: 'fixtures/beach.jpg', contentType: 'image/jpeg', bytes: new Uint8Array([1, 2, 3]) } },
    });

    net.send({ method: 'GET', url: 'http://localhost:4300/api/thumbnails/7' });

    expect(await driver.recorded('thumbnail')).toEqual([
      {
        url: 'http://localhost:4300/api/thumbnails/7',
        method: 'GET',
        body: undefined,
        bodyText: '',
        headers: {},
        responseStatus: 200,
        responseFile: { name: 'fixtures/beach.jpg', contentType: 'image/jpeg', size: 3 },
      },
    ]);
  });
});

describe('two mocks of equal priority that both answer a request, as a real WireMock orders them', () => {
  const path = '/api/orders/:orderId';
  const general = (status: number) => ({ name: 'readOrder', match: { method: 'GET', path }, response: { status } });
  const forOrder42 = { name: 'readOrder:42', match: { method: 'GET', path }, where: { orderId: '42' }, response: { status: 503 } };

  async function statusOfOrder42(...stubs: Parameters<BrowserApiDriver['stub']>[0][]) {
    const net = fakeNetwork();
    const driver = BrowserApiDriver.of(net.network);
    for (const stub of stubs) await driver.stub(stub);
    return net.send({ method: 'GET', url: 'http://localhost:4300/api/orders/42' })?.status;
  }

  it('serves the filtered one posed after the general one', async () => {
    expect(await statusOfOrder42(general(200), forOrder42)).toBe(503);
  });

  it('serves the general one posed after the filtered one', async () => {
    expect(await statusOfOrder42(forOrder42, general(200))).toBe(200);
  });

  it('takes a mock posed again under its name for the last posed', async () => {
    expect(await statusOfOrder42(general(200), forOrder42, general(201))).toBe(201);
  });

  it('keeps the place of a mock that only touches up the one of its name', async () => {
    expect(await statusOfOrder42(general(200), forOrder42, { ...general(201), keepsPlace: true })).toBe(503);
  });

  it('serves the higher priority, however late the other was posed', async () => {
    expect(await statusOfOrder42({ ...forOrder42, priority: 1 }, { ...general(200), priority: 2 })).toBe(503);
  });
});

describe('a whole API put down after a mock of one of its resources', () => {
  it('answers the outage for that resource too', async () => {
    const net = fakeNetwork();
    useDrivers({ http: BrowserApiDriver.of(net.network) });
    const api = ExternalApiSystem.create({
      name: 'shop',
      operations: { readOrder: Operation.query({ description: 'Read an order', match: { method: 'GET', path: '/api/orders/:orderId' } }) },
    });
    await api.readOrder.succeedsWith(200);
    await api.readOrder.whenParams({ orderId: '42' }).succeedsWith(200);

    await api.unavailable();

    expect(net.send({ method: 'GET', url: 'http://localhost:4300/api/orders/42' })?.status).toBe(503);
  });
});

describe('a general answer touched up after the mock of one resource', () => {
  const touches = [
    ['merges', (readOrder: Query) => readOrder.merges(200, { currency: 'EUR' })],
    ['succeedsWith built on the previous body', (readOrder: Query) => readOrder.succeedsWith(200, (previous) => previous)],
  ] as const;

  for (const [verb, touch] of touches) {
    it(`leaves that resource as it was mocked: ${verb}`, async () => {
      const net = fakeNetwork();
      useDrivers({ http: BrowserApiDriver.of(net.network) });
      const api = ExternalApiSystem.create({
        name: 'shop',
        operations: { readOrder: Operation.query({ description: 'Read an order', match: { method: 'GET', path: '/api/orders/:orderId' } }) },
      });
      await api.readOrder.succeedsWith(200, {});
      await api.readOrder.whenParams({ orderId: '42' }).failsWith(404);

      await touch(api.readOrder as unknown as Query);

      expect(net.send({ method: 'GET', url: 'http://localhost:4300/api/orders/42' })?.status).toBe(404);
    });
  }
});
