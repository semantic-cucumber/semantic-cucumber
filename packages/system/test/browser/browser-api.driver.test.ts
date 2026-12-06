import { afterEach, describe, expect, it } from 'vitest';
import { BrowserApiDriver, type BrowserNetwork, type InterceptedRequest, type InterceptedResponse } from '../../src/browser/browser-api.driver';
import { forgetCaches } from '../../src/http/caches';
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
    const driver = new BrowserApiDriver(net.network);

    await driver.stub({ name: 'getTasks', match: { method: 'GET', path: '/api/tasks' }, response: { status: 200, body: [{ id: 1 }] } });

    expect(net.send({ method: 'GET', url: 'http://localhost:4300/api/tasks' })).toEqual({
      status: 200,
      body: JSON.stringify([{ id: 1 }]),
      contentType: 'application/json',
    });
  });

  it('answers a mock given no body without a body, rather than an invented {}', async () => {
    const net = fakeNetwork();
    const driver = new BrowserApiDriver(net.network);

    await driver.stub({ name: 'catalogDown', match: { method: 'GET', path: '/api/products' }, response: { status: 503 } });

    expect(net.send({ method: 'GET', url: 'http://localhost:4300/api/products' })).toEqual({ status: 503, body: '' });
  });

  // A scenario that places no mock, played alone or first, would otherwise read no call at all: a zero, not a gap.
  it('keeps in the journal a call the page makes before any mock is placed', async () => {
    const net = fakeNetwork();
    const driver = new BrowserApiDriver(net.network);
    await driver.startRecordingCalls();

    expect(net.send({ method: 'GET', url: 'http://localhost:4300/api/catalog/categories/lamps/products' })).toBeNull();

    expect((await driver.everything()).map(({ method, url }) => `${method} ${url}`)).toEqual(['GET http://localhost:4300/api/catalog/categories/lamps/products']);
  });

  it('lets through (null) a call no stub matches', async () => {
    const net = fakeNetwork();
    const driver = new BrowserApiDriver(net.network);
    await driver.stub({ name: 'getTasks', match: { method: 'GET', path: '/api/tasks' }, response: { status: 200 } });

    expect(net.send({ method: 'POST', url: 'http://localhost:4300/api/tasks' })).toBeNull();
  });

  it('records the received calls, readable through recorded and everything', async () => {
    const net = fakeNetwork();
    const driver = new BrowserApiDriver(net.network);
    await driver.stub({ name: 'getTasks', match: { method: 'GET', path: '/api/tasks' }, response: { status: 200, body: [] } });

    net.send({ method: 'GET', url: 'http://localhost:4300/api/tasks' });

    expect(await driver.recorded('getTasks')).toEqual([
      { url: 'http://localhost:4300/api/tasks', method: 'GET', body: undefined, bodyText: '', headers: {}, responseStatus: 200, responseBody: [], responseBodyText: '[]' },
    ]);
    expect(await driver.everything()).toHaveLength(1);
  });

  it('keeps the headers the page sent the call with, under lowercase names', async () => {
    const net = fakeNetwork();
    const driver = new BrowserApiDriver(net.network);
    await driver.stub({ name: 'getTasks', match: { method: 'GET', path: '/api/tasks' }, response: { status: 200, body: [] } });

    net.send({ method: 'GET', url: 'http://localhost:4300/api/tasks', headers: { Authorization: 'Bearer page-token' } });
    net.send({ method: 'GET', url: 'http://localhost:4300/api/unmocked', headers: { 'X-Trace': 't-1' } });

    const [served, unmocked] = await driver.everything();
    expect(served!.headers).toEqual({ authorization: 'Bearer page-token' });
    expect(unmocked!.headers).toEqual({ 'x-trace': 't-1' });
  });

  it('binds a :param through where and tells two resources apart', async () => {
    const net = fakeNetwork();
    const driver = new BrowserApiDriver(net.network);
    await driver.stub({ name: 'task', match: { method: 'GET', path: '/api/tasks/:id' }, where: { id: '2' }, response: { status: 200 } });

    expect(net.send({ method: 'GET', url: 'http://localhost:4300/api/tasks/2' })).not.toBeNull();
    expect(net.send({ method: 'GET', url: 'http://localhost:4300/api/tasks/3' })).toBeNull();
  });

  it('binds a query param through where and tells two searches apart', async () => {
    const net = fakeNetwork();
    const driver = new BrowserApiDriver(net.network);
    await driver.stub({ name: 'search', match: { method: 'GET', path: '/api/people' }, where: { q: 'ali' }, response: { status: 200, body: [{ name: 'Alice' }] } });

    expect(net.send({ method: 'GET', url: 'http://localhost:4300/api/people?q=ali' })).not.toBeNull();
    expect(net.send({ method: 'GET', url: 'http://localhost:4300/api/people?q=bob' })).toBeNull();
    expect(net.send({ method: 'GET', url: 'http://localhost:4300/api/people' })).toBeNull();
  });

  it('tells query param and path param apart in the same where', async () => {
    const net = fakeNetwork();
    const driver = new BrowserApiDriver(net.network);
    await driver.stub({ name: 'orderSearch', match: { method: 'GET', path: '/api/orders/:orderId/people' }, where: { orderId: '7', q: 'ali' }, response: { status: 200 } });

    expect(net.send({ method: 'GET', url: 'http://localhost:4300/api/orders/7/people?q=ali' })).not.toBeNull();
    expect(net.send({ method: 'GET', url: 'http://localhost:4300/api/orders/7/people?q=bob' })).toBeNull();
    expect(net.send({ method: 'GET', url: 'http://localhost:4300/api/orders/9/people?q=ali' })).toBeNull();
  });

  it('matches on a contains body constraint', async () => {
    const net = fakeNetwork();
    const driver = new BrowserApiDriver(net.network);
    await driver.stub({
      name: 'createDone',
      match: { method: 'POST', path: '/api/tasks', body: { contains: [{ status: 'Done' }] } },
      response: { status: 201 },
    });

    expect(net.send({ method: 'POST', url: 'http://localhost:4300/api/tasks', body: JSON.stringify({ title: 'x', status: 'Done' }) })).not.toBeNull();
    expect(net.send({ method: 'POST', url: 'http://localhost:4300/api/tasks', body: JSON.stringify({ title: 'x', status: 'To do' }) })).toBeNull();
  });

  it('returns the last placed body for the prev accumulation', async () => {
    const net = fakeNetwork();
    const driver = new BrowserApiDriver(net.network);
    await driver.stub({ name: 'getTasks', match: { method: 'GET', path: '/api/tasks' }, response: { status: 200, body: [{ id: 1 }] } });

    expect(driver.placed('getTasks')).toEqual([{ id: 1 }]);
  });

  it('forgets stubs and journal between scenarios (rememberCache)', async () => {
    const net = fakeNetwork();
    const driver = new BrowserApiDriver(net.network);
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
      const driver = new BrowserApiDriver(net.network);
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
    const driver = new BrowserApiDriver(net.network);
    await driver.stub({ name: 'placeOrder', match: { method: 'POST', path: '/orders', body: { equals: { quantity: 1 } } }, response: { status: 201 } });

    net.send({ method: 'POST', url: 'http://localhost:4300/orders', body: '{"quantity":2}' });

    expect(await driver.recorded('placeOrder')).toEqual([]);
    expect(await driver.everything()).toEqual([{ url: 'http://localhost:4300/orders', method: 'POST', body: { quantity: 2 }, bodyText: '{"quantity":2}', headers: {} }]);
  });

  it('serves the bytes of a file under its type', async () => {
    const net = fakeNetwork();
    const driver = new BrowserApiDriver(net.network);
    const bytes = new Uint8Array([0xff, 0xd8, 0xff]);

    await driver.stub({ name: 'thumbnail', match: { method: 'GET', path: '/api/thumbnails/:id' }, response: { status: 200, file: { name: 'fixtures/beach.jpg', contentType: 'image/jpeg', bytes } } });

    expect(net.send({ method: 'GET', url: 'http://localhost:4300/api/thumbnails/7' })).toEqual({ status: 200, body: bytes, contentType: 'image/jpeg' });
  });

  it('records a call answered by a file with the file it got, never its bytes', async () => {
    const net = fakeNetwork();
    const driver = new BrowserApiDriver(net.network);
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
