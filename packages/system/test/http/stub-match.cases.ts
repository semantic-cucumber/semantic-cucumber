import type { StubDefinition } from '../../src/http/external-api.driver';

/** A call the application makes: what a stub reads of it. */
export interface StubbedCall {
  readonly method: string;
  readonly path: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: unknown;
}

/**
 * Whether a stub answers a call: the table played against the browser's interception and against a real WireMock,
 * which must agree. `served` is WireMock's behaviour, as its documentation describes it.
 */
export const STUB_CASES: readonly {
  readonly why: string;
  readonly match: StubDefinition['match'];
  readonly where?: StubDefinition['where'];
  readonly call: StubbedCall;
  readonly served: boolean;
}[] = [
  {
    why: 'a body equal to the expected one',
    match: { method: 'POST', path: '/orders', body: { equals: { sku: 'KB-01', quantity: 1 } } },
    call: { method: 'POST', path: '/orders', body: { quantity: 1, sku: 'KB-01' } },
    served: true,
  },
  {
    why: 'a body with another value than the expected one',
    match: { method: 'POST', path: '/orders', body: { equals: { sku: 'KB-01', quantity: 1 } } },
    call: { method: 'POST', path: '/orders', body: { sku: 'KB-01', quantity: 2 } },
    served: false,
  },
  {
    why: 'a body with one field more than the expected one',
    match: { method: 'POST', path: '/orders', body: { equals: { sku: 'KB-01' } } },
    call: { method: 'POST', path: '/orders', body: { sku: 'KB-01', gift: true } },
    served: false,
  },
  {
    why: 'a body whose array lists the expected values in another order',
    match: { method: 'POST', path: '/batches', body: { equals: { skus: ['KB-01', 'KB-02'] } } },
    call: { method: 'POST', path: '/batches', body: { skus: ['KB-02', 'KB-01'] } },
    served: true,
  },
  {
    why: 'a body that carries the motif on an item of a nested array',
    match: { method: 'POST', path: '/orders', body: { contains: [{ sku: 'KB-01', quantity: 2 }] } },
    call: { method: 'POST', path: '/orders', body: { order: { items: [{ sku: 'MS-07', quantity: 1 }, { sku: 'KB-01', quantity: 2 }] } } },
    served: true,
  },
  {
    why: 'a body that spreads the motif over two items',
    match: { method: 'POST', path: '/orders', body: { contains: [{ sku: 'KB-01', quantity: 2 }] } },
    call: { method: 'POST', path: '/orders', body: { items: [{ sku: 'KB-01', quantity: 1 }, { sku: 'MS-07', quantity: 2 }] } },
    served: false,
  },
  {
    why: 'the expected header',
    match: { method: 'GET', path: '/catalog', headers: { 'X-Api-Version': '2' } },
    call: { method: 'GET', path: '/catalog', headers: { 'X-Api-Version': '2' } },
    served: true,
  },
  {
    why: 'the expected header, its name written in lower case',
    match: { method: 'GET', path: '/catalog', headers: { 'X-Api-Version': '2' } },
    call: { method: 'GET', path: '/catalog', headers: { 'x-api-version': '2' } },
    served: true,
  },
  {
    why: 'the expected header with another value',
    match: { method: 'GET', path: '/catalog', headers: { 'X-Api-Version': '2' } },
    call: { method: 'GET', path: '/catalog', headers: { 'X-Api-Version': '1' } },
    served: false,
  },
  {
    why: 'no expected header',
    match: { method: 'GET', path: '/catalog', headers: { 'X-Api-Version': '2' } },
    call: { method: 'GET', path: '/catalog' },
    served: false,
  },
  {
    why: 'a parameter inside a segment, and another extension',
    match: { method: 'GET', path: '/files/:name.json' },
    call: { method: 'GET', path: '/files/report.txt' },
    served: false,
  },
  {
    why: 'a parameter inside a segment, and the extension it names',
    match: { method: 'GET', path: '/files/:name.json' },
    call: { method: 'GET', path: '/files/report.json' },
    served: true,
  },
  {
    why: 'a bound path parameter the application sends encoded',
    match: { method: 'GET', path: '/customers/:email' },
    where: { email: 'alice@demo-shop.test' },
    call: { method: 'GET', path: '/customers/alice%40demo-shop.test' },
    served: true,
  },
  {
    why: 'a bound path parameter of another value',
    match: { method: 'GET', path: '/customers/:email' },
    where: { email: 'alice@demo-shop.test' },
    call: { method: 'GET', path: '/customers/bob%40demo-shop.test' },
    served: false,
  },
  {
    why: 'a bound name the path names only as part of another, sent as the query it is',
    match: { method: 'GET', path: '/orders/:orderId' },
    where: { order: 'A' },
    call: { method: 'GET', path: '/orders/B?order=A' },
    served: true,
  },
  {
    why: 'a bound name the path names only as part of another, and no such query',
    match: { method: 'GET', path: '/orders/:orderId' },
    where: { order: 'A' },
    call: { method: 'GET', path: '/orders/B' },
    served: false,
  },
  {
    why: 'a bound query parameter of another value',
    match: { method: 'GET', path: '/orders' },
    where: { status: 'open' },
    call: { method: 'GET', path: '/orders?status=closed' },
    served: false,
  },
];
