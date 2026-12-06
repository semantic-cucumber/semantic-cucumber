import { describe, expect, it } from 'vitest';
import type { SequenceStep } from '../../../src/model/sequence/diagram';
import type { DeclaredEndpoint } from '../../../src/model/sequence/declared-endpoints';
import type { ScenarioEffects } from '../../../src/model/sequence/runtime-effects';
import { buildSequenceView, participantLabel, type SequenceViewInput } from '../../../src/model/sequence/sequence-view';

let nextStart = 0;
function step(overrides: Partial<SequenceStep>): SequenceStep {
  nextStart += 10;
  return {
    spanId: `s${nextStart}`,
    category: 'other',
    name: 'op',
    startUnixNano: String(nextStart),
    endUnixNano: String(nextStart + 1),
    status: 'unset',
    depth: 0,
    attributes: {},
    ...overrides,
  };
}

const entry = (overrides: Partial<SequenceStep> = {}): SequenceStep =>
  step({ category: 'http.in', name: 'POST', attributes: { 'http.request.method': 'POST', 'url.path': '/v1/orders' }, ...overrides });

const noEffects: ScenarioEffects = { observed: [], consumed: [], silent: [] };

const signedInCustomer: DeclaredEndpoint = {
  system: 'customers:directory',
  backend: 'customers',
  view: 'directory',
  method: 'GET',
  path: '/users/:id',
  description: 'Read a customer',
};

function view(steps: SequenceStep[], overrides: Partial<SequenceViewInput> = {}) {
  return buildSequenceView({
    sequence: { traceId: 't', steps, lifelines: [] },
    effects: noEffects,
    requests: [],
    endpoints: [signedInCustomer],
    project: 'orders-api',
    actor: 'customer',
    action: 'Create an order',
    ...overrides,
  });
}

describe('sequence view — participants', () => {
  it('puts the actor left of the SUT, then the dependencies in order of appearance', () => {
    const start = entry({ startUnixNano: '0', endUnixNano: '100' });
    const result = view([
      start,
      step({ category: 'db', name: 'SELECT', target: 'shop', startUnixNano: '10' }),
      step({ category: 'http.out', name: 'GET', attributes: { 'url.path': '/users/7' }, startUnixNano: '20' }),
    ]);

    expect(result?.participants).toEqual([
      { name: 'customer', label: 'Customer', kind: 'actor' },
      { name: 'orders-api', label: 'orders-api', kind: 'sut' },
      { name: 'shop', label: 'Shop', kind: 'db' },
      { name: 'customers', label: 'Customers', kind: 'api' },
    ]);
  });

  it('puts the broker on the left when an event triggers the scenario, without an actor column', () => {
    const result = view([
      step({ category: 'messaging.consume', name: 'ProductsUpdated', attributes: { 'messaging.system': 'kafka' } }),
    ]);

    expect(result?.participants.map((participant) => participant.name)).toEqual(['kafka', 'orders-api']);
  });

  it('leaves on the right a broker the SUT consumes again after an HTTP entry', () => {
    const result = view([
      entry({ startUnixNano: '0', endUnixNano: '100' }),
      step({ category: 'messaging.publish', name: 'AddressAdded', attributes: { 'messaging.system': 'kafka' }, startUnixNano: '10' }),
      step({ category: 'messaging.consume', name: 'AddressAdded', attributes: { 'messaging.system': 'kafka' }, startUnixNano: '200' }),
    ]);

    expect(result?.participants.map((participant) => participant.name)).toEqual(['customer', 'orders-api', 'kafka']);
  });

  it('puts a socket.io push on its own lifeline, labelled by the pushed event', () => {
    const result = view([
      step({
        category: 'messaging.publish',
        name: 'send /',
        attributes: { 'messaging.system': 'socket.io', 'messaging.socket.io.event_name': 'productsUpdated' },
      }),
    ]);

    expect(result?.participants[1]).toEqual({ name: 'socket.io', label: 'socket.io', kind: 'bus' });
    expect(result?.messages[0]?.label).toBe('productsUpdated');
  });

  it('recognizes a mail by the effect that recorded the call, and names its recipients', () => {
    const mail = {
      system: 'mail:outbox → checkoutReport',
      systemKey: 'mail:outbox',
      samples: [JSON.stringify({ method: 'POST', url: '/v3/send', body: { to: [{ email: 'ana@x.io' }] } })],
    };
    const result = view([step({ category: 'http.out', name: 'POST', attributes: { 'url.path': '/v3/send' } })], {
      effects: { ...noEffects, silent: [mail] },
    });

    expect(result?.participants[1]).toEqual({ name: 'mail', label: 'Mail', kind: 'mail' });
    expect(result?.messages[0]?.label).toBe('checkoutReport → ana@x.io');
    expect(result?.messages[0]?.detail).toEqual({ kind: 'effects', effects: [{ channel: 'silent', index: 0 }] });
  });

  it('leaves unnamed the caller of a scenario without actor, in no language, and names the unknown application SUT', () => {
    const result = view([entry()], { actor: undefined, project: null });

    expect(result?.participants).toEqual([
      { name: '', label: '', kind: 'actor' },
      { name: 'SUT', label: 'SUT', kind: 'sut' },
    ]);
  });
});

describe('sequence view — technical calls', () => {
  it('keeps out of the use case an outgoing call tied to no system, without hiding it', () => {
    const token = step({ category: 'http.out', name: 'POST', target: 'http://auth:8080/oauth/token' });
    const result = view([entry({ startUnixNano: '0', endUnixNano: '100' }), token]);

    expect(result?.messages.map((message) => message.category)).toEqual(['http.in']);
    expect(result?.technical).toEqual([{ step: 1, path: '/oauth/token' }]);
  });

  it('returns a view without exchanges when everything is technical', () => {
    const result = view([step({ category: 'http.out', name: 'POST', target: 'http://auth/oauth/token' })]);

    expect(result?.messages).toEqual([]);
    expect(result?.technical).toHaveLength(1);
  });

  it('returns no view for an empty sequence', () => {
    expect(view([])).toBeUndefined();
  });
});

describe('sequence view — lines of the drawing', () => {
  it('defers the entry’s return below all it contains, and sticks a leaf call’s return to it', () => {
    const result = view([
      entry({ startUnixNano: '0', endUnixNano: '100' }),
      step({ category: 'db', name: 'SELECT', target: 'shop', startUnixNano: '10' }),
      step({ category: 'messaging.publish', name: 'Created', attributes: { 'messaging.system': 'kafka' }, startUnixNano: '20' }),
      step({ category: 'messaging.consume', name: 'Created', attributes: { 'messaging.system': 'kafka' }, startUnixNano: '300' }),
    ]);

    expect(result?.rows).toEqual([
      { kind: 'call', message: 0 },
      { kind: 'roundtrip', message: 1 },
      { kind: 'oneway', message: 2 },
      { kind: 'return', message: 0 },
      { kind: 'oneway', message: 3 },
    ]);
  });

  it('labels the entry by the scenario’s action and a database access by its verb and table', () => {
    const result = view([
      entry({ startUnixNano: '0', endUnixNano: '100' }),
      step({ category: 'db', name: 'x', target: 'shop', attributes: { 'db.query.text': 'INSERT INTO orders (a) VALUES (?)' }, startUnixNano: '10' }),
    ]);

    expect(result?.messages.map((message) => message.label)).toEqual(['Create an order', 'INSERT orders']);
  });

  it('labels a declared call by its operation’s description', () => {
    const result = view([step({ category: 'http.out', name: 'GET', attributes: { 'url.path': '/api/users/7' } })]);

    expect(result?.messages[0]?.label).toBe('Read a customer');
  });
});

describe('sequence view — what the click shows', () => {
  it('shows the exchange the library captured for the entry, matched by method and path', () => {
    const result = view([entry()], {
      requests: [
        { method: 'GET', path: '/v1/orders' },
        { method: 'POST', path: '/v1/orders' },
      ],
    });

    expect(result?.messages[0]?.detail).toEqual({ kind: 'entry', request: 1 });
  });

  it('shows the message on the wire for an event, with its direction and topic', () => {
    const result = view([
      step({
        category: 'messaging.consume',
        name: 'Created',
        attributes: { 'messaging.system': 'kafka', 'messaging.message.body': '{}', 'messaging.destination.name': 'orders' },
      }),
    ]);

    expect(result?.messages[0]?.detail).toEqual({ kind: 'message', direction: 'received', topic: 'orders' });
  });

  it('shows the exact values of an INSERT rather than the table’s change-set', () => {
    const result = view([
      step({
        category: 'db',
        name: 'INSERT',
        target: 'shop',
        attributes: { 'db.query.text': 'INSERT INTO orders (id) VALUES (?)', 'db.query.parameters': '["s-1"]' },
      }),
    ]);

    expect(result?.messages[0]?.detail).toEqual({ kind: 'rows', rows: [{ id: 's-1' }] });
  });

  it('falls back on the span attributes, with the declared operation recognized', () => {
    const result = view([step({ category: 'http.out', name: 'GET', attributes: { 'url.path': '/users/7' } })]);

    expect(result?.messages[0]?.detail).toEqual({
      kind: 'span',
      declared: { system: 'customers:directory', description: 'Read a customer' },
    });
  });
});

describe('label of a participant', () => {
  it('capitalizes a proper name and leaves a technical identifier as it is', () => {
    expect(participantLabel('customers')).toBe('Customers');
    expect(participantLabel('orders-api')).toBe('orders-api');
    expect(participantLabel('db:shipping')).toBe('db:shipping');
  });
});

describe('sequence view — each write says what checked it', () => {
  const insertAudit = (orderId: string) =>
    step({
      category: 'db',
      name: 'INSERT',
      target: 'shop',
      attributes: { 'db.query.text': 'INSERT INTO audit.order_events (order_id, event) VALUES (?, ?)', 'db.query.parameters': JSON.stringify([orderId, 'CANCELLED']) },
    });
  const effects: ScenarioEffects = {
    observed: [{ system: 'db:orders.orders.updated', samples: ['{"before":{"id":"o-2"},"after":{"id":"o-2","status":"CANCELLED"}}'] }, { system: 'bus:orders', samples: ['{"type":"OrderCancelled"}'] }],
    consumed: [],
    silent: [{ system: 'db:audit.events', samples: ['{"order_id":"o-2","event":"CANCELLED"}'] }],
  };
  const cancellation = (written: SequenceStep) =>
    view(
      [
        entry(),
        step({ category: 'db', name: 'SELECT', target: 'shop', attributes: { 'db.query.text': 'SELECT id FROM orders WHERE id = ?' } }),
        step({ category: 'db', name: 'UPDATE', target: 'shop', attributes: { 'db.query.text': 'UPDATE orders SET status = ? WHERE id = ?' } }),
        written,
        step({ category: 'messaging.publish', name: 'send shop.orders', attributes: { 'messaging.system': 'kafka', 'messaging.destination.name': 'shop.orders' } }),
      ],
      { effects },
    );

  it('reads an INSERT by the rows it wrote, whatever the view calls its table: silent when no phrase checked them', () => {
    const insert = cancellation(insertAudit('o-2'))?.messages.find((message) => message.label.startsWith('INSERT'));

    expect(insert).toMatchObject({ label: 'INSERT audit.order_events', effect: 'silent', detail: { kind: 'rows' } });
  });

  it('reads an UPDATE by its table, and a publication by its topic: observed', () => {
    const messages = cancellation(insertAudit('o-2'))?.messages ?? [];

    expect(messages.find((message) => message.label === 'UPDATE orders')?.effect).toBe('observed');
    expect(messages.find((message) => message.label === 'send shop.orders')?.effect).toBe('observed');
  });

  it('gives no reading to a read, nor to the entry', () => {
    const messages = cancellation(insertAudit('o-2'))?.messages ?? [];

    expect(messages.find((message) => message.label === 'SELECT orders')?.effect).toBeUndefined();
    expect(messages[0]?.effect).toBeUndefined();
  });

  it('gives none to a write no effect of the run explains', () => {
    const insert = cancellation(insertAudit('o-9'))?.messages.find((message) => message.label.startsWith('INSERT'));

    expect(insert?.effect).toBeUndefined();
  });
});

describe('the answer of the application', () => {
  it('carries the status the application answered the request of the scenario', () => {
    const answered = entry({ attributes: { 'http.request.method': 'GET', 'url.path': '/v1/report/s1', 'http.response.status_code': 404 } });

    expect(view([answered])?.messages[0]?.answered).toBe(404);
  });

  it('says no status when the trace has none', () => {
    expect(view([entry()])?.messages[0]).not.toHaveProperty('answered');
  });
});
