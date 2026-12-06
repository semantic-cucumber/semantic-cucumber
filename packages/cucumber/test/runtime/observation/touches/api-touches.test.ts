import { describe, expect, it } from 'vitest';
import { type JournalMark, type RecordedRequest, type SeenRequest } from '@semantic-cucumber/system';
import { recordedRequest } from '@semantic-cucumber/system/internal';
import { CallTouches, MockTouches, type DeclaredOperation, type MockMapping } from '../../../../src/runtime/observation/touches/api-touches';

const MAX_TEXT = 65536;

/** The mappings a mock server holds; a step changes them. */
function mockServer(initial: MockMapping[]) {
  let mappings = initial;
  return {
    set: (next: MockMapping[]) => (mappings = next),
    server: { mappings: async () => mappings },
  };
}

const products: MockMapping = {
  id: 'm-2',
  name: 'product-for-order-o-1042',
  request: { method: 'POST', urlPath: '/catalog/internal/orders/o-1042/skus' },
  response: { status: 200, headers: { 'Content-Type': 'application/json' }, jsonBody: [{ id: 'sku-Desk lamp', order_id: 'o-1042' }] },
};

const me: DeclaredOperation = { systemKey: 'customers:profiles', part: 'readProfile', route: { method: 'GET', path: '/customers/me' }, reads: true };

describe('the mocks a step posted on the mock server', () => {
  it('says a mock a step posted, with the call it answers and what it answers', async () => {
    const { set, server } = mockServer([]);
    const touches = new MockTouches(server, () => [], MAX_TEXT);

    await touches.start();
    set([products]);

    expect(await touches.next()).toEqual([
      {
        kind: 'mock',
        change: 'posted',
        id: 'm-2',
        name: 'product-for-order-o-1042',
        method: 'POST',
        path: { kind: 'urlPath', value: '/catalog/internal/orders/o-1042/skus' },
        response: { status: 200, headers: { 'Content-Type': 'application/json' }, body: [{ id: 'sku-Desk lamp', order_id: 'o-1042' }] },
      },
    ]);
  });

  it('keeps what the mock matches beyond its method and path: headers, query, body', async () => {
    const { set, server } = mockServer([]);
    const touches = new MockTouches(server, () => [], MAX_TEXT);
    const restricted: MockMapping = {
      id: 'm-1',
      request: { method: 'GET', urlPath: '/customers/me', headers: { Authorization: { contains: '.eyJ' } } },
      response: { status: 200, jsonBody: { customerRoles: ['email_unconfirmed'] } },
    };

    await touches.start();
    set([restricted]);

    expect(await touches.next()).toEqual([
      {
        kind: 'mock',
        change: 'posted',
        id: 'm-1',
        method: 'GET',
        path: { kind: 'urlPath', value: '/customers/me' },
        request: { headers: { Authorization: { contains: '.eyJ' } } },
        response: { status: 200, body: { customerRoles: ['email_unconfirmed'] } },
      },
    ]);
  });

  it('says a mock a step replaced, and one it removed', async () => {
    const answering = (status: number): MockMapping => ({ id: 'm-3', request: { method: 'GET', url: '/v1/orders/o1' }, response: { status } });
    const { set, server } = mockServer([answering(200), products]);
    const touches = new MockTouches(server, () => [], MAX_TEXT);

    await touches.start();
    set([answering(404)]);

    expect(await touches.next()).toEqual([
      { kind: 'mock', change: 'replaced', id: 'm-3', method: 'GET', path: { kind: 'url', value: '/v1/orders/o1' }, response: { status: 404 } },
      {
        kind: 'mock',
        change: 'removed',
        id: 'm-2',
        name: 'product-for-order-o-1042',
        method: 'POST',
        path: { kind: 'urlPath', value: '/catalog/internal/orders/o-1042/skus' },
        response: { status: 200, headers: { 'Content-Type': 'application/json' }, body: [{ id: 'sku-Desk lamp', order_id: 'o-1042' }] },
      },
    ]);
  });

  it('names the declared operation whose route the mock answers', async () => {
    const { set, server } = mockServer([]);
    const touches = new MockTouches(server, () => [me], MAX_TEXT);

    await touches.start();
    set([{ id: 'm-1', request: { method: 'GET', urlPath: '/customers/me' }, response: { status: 200 } }]);

    expect(await touches.next()).toEqual([
      { kind: 'mock', change: 'posted', id: 'm-1', method: 'GET', path: { kind: 'urlPath', value: '/customers/me' }, response: { status: 200 }, systemKey: 'customers:profiles', part: 'readProfile' },
    ]);
  });

  it('names the declared operation of a mock written as a path pattern, as the library posts its own', async () => {
    const { set, server } = mockServer([]);
    const release: DeclaredOperation = { systemKey: 'inventory:reservations', part: 'releaseStock', route: { method: 'POST', path: '/orders/:orderId/release' }, reads: false };
    const touches = new MockTouches(server, () => [release], MAX_TEXT);

    await touches.start();
    set([{ id: 'm-4', request: { method: 'POST', urlPathPattern: '/orders/[^/]+/release' }, response: { status: 200 } }]);

    expect(await touches.next()).toEqual([
      {
        kind: 'mock',
        change: 'posted',
        id: 'm-4',
        method: 'POST',
        path: { kind: 'urlPathPattern', value: '/orders/[^/]+/release' },
        response: { status: 200 },
        systemKey: 'inventory:reservations',
        part: 'releaseStock',
      },
    ]);
  });

  it('reads a body written as text as JSON when it is, names the file of a body kept in a file, and cuts a long text', async () => {
    const { set, server } = mockServer([]);
    const touches = new MockTouches(server, () => [], 4);

    await touches.start();
    set([
      { id: 'a', request: { method: 'GET', url: '/a' }, response: { status: 200, body: '{"ok":true}' } },
      { id: 'b', request: { method: 'GET', url: '/b' }, response: { status: 200, bodyFileName: 'order.json' } },
      { id: 'c', request: { method: 'GET', url: '/c' }, response: { status: 200, body: 'plain text' } },
    ]);

    expect((await touches.next()).map((touch) => (touch.kind === 'mock' ? touch.response : undefined))).toEqual([
      { status: 200, body: { ok: true } },
      { status: 200, bodyFile: 'order.json' },
      { status: 200, body: 'plai… (10 characters)' },
    ]);
  });
});

/** A journal of calls: each step's calls are appended, or the journal is cleared. */
function callJournal() {
  let calls: RecordedRequest[] = [];
  return {
    append: (...more: (RecordedRequest | SeenRequest)[]) => (calls = [...calls, ...more.map((call) => ('body' in call ? call : recordedRequest(call)))]),
    clear: () => (calls = []),
    journal: {
      mark: async (): Promise<JournalMark> => ({ at: calls.length }),
      since: async (mark: JournalMark) => {
        if (calls.length < mark.at) throw new Error('cleared');
        return calls.slice(mark.at);
      },
    },
  };
}

const checkout = recordedRequest({
  url: '/internal/customers/by-email?first=0',
  method: 'POST',
  bodyText: '{"emails":["customer@test.com"]}',
  host: 'customers:8080',
  matched: true,
  servedBy: { id: 'm-9', name: 'customers-by-email' },
  responseStatus: 200,
  responseBodyText: '[{"id":"c-1"}]',
});

describe('the calls the mock server received during a step', () => {
  it('says each call of the step with its host, query, body, the response it got and the mock that served it, alike calls counted', async () => {
    const { append, journal } = callJournal();
    const touches = new CallTouches(journal, () => [], MAX_TEXT);

    await touches.start();
    append(checkout, checkout);

    expect(await touches.next()).toEqual([
      {
        kind: 'call',
        host: 'customers:8080',
        method: 'POST',
        path: '/internal/customers/by-email',
        query: 'first=0',
        body: { emails: ['customer@test.com'] },
        response: { status: 200, body: [{ id: 'c-1' }] },
        count: 2,
        servedBy: { id: 'm-9', name: 'customers-by-email' },
        matched: true,
        reads: false,
      },
    ]);
  });

  it('says a call a file answered with the file it got, never its bytes', async () => {
    const { append, journal } = callJournal();
    const touches = new CallTouches(journal, () => [], MAX_TEXT);

    await touches.start();
    append(recordedRequest({ url: '/api/thumbnails/7', method: 'GET', bodyText: '', responseStatus: 200, responseFile: { name: 'fixtures/beach.jpg', contentType: 'image/jpeg', size: 48213 } }));

    expect(await touches.next()).toEqual([
      { kind: 'call', method: 'GET', path: '/api/thumbnails/7', response: { status: 200, file: { name: 'fixtures/beach.jpg', contentType: 'image/jpeg', size: 48213 } }, count: 1, reads: true },
    ]);
  });

  it('says only the calls of the step, not those of the steps before', async () => {
    const { append, journal } = callJournal();
    const touches = new CallTouches(journal, () => [], MAX_TEXT);

    await touches.start();
    append(checkout);
    await touches.next();
    append({ url: '/customers/me', method: 'GET', bodyText: '', matched: false, responseStatus: 404 });

    expect(await touches.next()).toEqual([{ kind: 'call', method: 'GET', path: '/customers/me', response: { status: 404 }, count: 1, matched: false, reads: true }]);
  });

  it('says nothing of a step during which the journal was cleared, and follows the next steps', async () => {
    const { append, clear, journal } = callJournal();
    const touches = new CallTouches(journal, () => [], MAX_TEXT);

    await touches.start();
    append(checkout);
    clear();
    expect(await touches.next()).toEqual([]);
    append({ url: '/customers/me', method: 'GET', bodyText: '', matched: true });

    expect(await touches.next()).toEqual([{ kind: 'call', method: 'GET', path: '/customers/me', count: 1, matched: true, reads: true }]);
  });

  it('names the declared operation whose route the call is on', async () => {
    const { append, journal } = callJournal();
    const touches = new CallTouches(journal, () => [me], MAX_TEXT);

    await touches.start();
    append({ url: '/customers/me', method: 'GET', bodyText: '', matched: true });

    expect(await touches.next()).toEqual([{ kind: 'call', method: 'GET', path: '/customers/me', count: 1, matched: true, reads: true, systemKey: 'customers:profiles', part: 'readProfile' }]);
  });

  it('tells a read from a write by its declared operation, a query or a command, whatever its method', async () => {
    const search: DeclaredOperation = { systemKey: 'customers', part: 'findByEmail', route: { method: 'POST', path: '/internal/customers/by-email' }, reads: true };
    const { append, journal } = callJournal();
    const touches = new CallTouches(journal, () => [search], MAX_TEXT);

    await touches.start();
    append(checkout);

    expect(await touches.next()).toEqual([expect.objectContaining({ method: 'POST', reads: true, part: 'findByEmail' })]);
  });

  it('tells an undeclared call a read when its method only reads: GET, HEAD, OPTIONS', async () => {
    const { append, journal } = callJournal();
    const touches = new CallTouches(journal, () => [], MAX_TEXT);

    await touches.start();
    append({ url: '/realms/shop', method: 'GET', bodyText: '', matched: true }, { url: '/realms/shop', method: 'HEAD', bodyText: '', matched: true }, { url: '/products', method: 'DELETE', bodyText: '', matched: true });

    expect((await touches.next()).map((touch) => [touch.kind === 'call' ? touch.method : '', 'reads' in touch ? touch.reads : undefined])).toEqual([
      ['GET', true],
      ['HEAD', true],
      ['DELETE', false],
    ]);
  });
});
