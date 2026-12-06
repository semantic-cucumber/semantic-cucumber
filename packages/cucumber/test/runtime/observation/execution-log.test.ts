import { describe, expect, it } from 'vitest';
import type { AnyObservable, ConsumedMovement, Movement } from '../../../src/runtime/observation/observation';
import { recordedRequest } from '@semantic-cucumber/system/internal';
import { executionLog, projectMovement } from '../../../src/runtime/observation/execution-log';

const named = (name: string): AnyObservable => ({ name }) as AnyObservable;

describe('projectMovement', () => {
  it('samples the messages a journal kept as they were sent, not what the view decoded of them', () => {
    const decoded = ['p1'];
    Object.defineProperty(decoded, Symbol.for('@semantic-cucumber/journal-sent'), { value: [{ data: { sku: 'p1' } }] });

    const effects = projectMovement({ system: named('push:client:productRemoved'), delta: decoded });

    expect(effects[0]?.samples).toEqual(['{"data":{"sku":"p1"}}']);
  });

  it('renders a journal as its count and its real entries as payloads', () => {
    const requests = [{ method: 'POST', url: '/access', body: '{"order":42}' }];
    const effects = projectMovement({ system: named('CUSTOMERS'), delta: requests });

    expect(effects).toEqual([
      { system: 'CUSTOMERS', systemKey: 'CUSTOMERS', change: { kind: 'entries', count: 1 }, samples: ['{"method":"POST","url":"/access","body":"{\\"order\\":42}"}'] },
    ]);
  });

  // An operation's `systemKey` is its parent system's canonical identity, unlike its `name` which appends the
  // operation. The leaf carries the root: it is the join key to the declaration, not the label.
  it('carries the root systemKey of a system that exposes one, not its operation name', () => {
    const operation = { name: 'customers:sessions:me', systemKey: 'customers:sessions' } as unknown as AnyObservable;
    const effects = projectMovement({ system: operation, delta: [{ method: 'GET', url: '/me' }] });

    expect(effects[0]?.system).toBe('customers:sessions:me');
    expect(effects[0]?.systemKey).toBe('customers:sessions');
  });

  // The run trace and the model are written from the samples: a token kept here is a token in a file.
  it('keeps the credentials of a received call out of its sample', () => {
    const call = recordedRequest({ url: '/v1/orders', method: 'GET', bodyText: '', headers: { Authorization: 'Bearer service-token', Accept: 'application/json' } });
    const effects = projectMovement({ system: named('orders-api'), delta: [call] });
    const sample = effects[0]?.samples[0] ?? '';

    expect(sample).not.toContain('service-token');
    expect(JSON.parse(sample).headers).toEqual({ authorization: '<redacted>', accept: 'application/json' });
  });

  it('masks the value under a sensitive name, in a body serialised as JSON and in a row alike', () => {
    const call = { method: 'POST', url: '/sessions', bodyText: '{"email":"alice@demo-shop.test","password":"correct horse"}', body: { email: 'alice@demo-shop.test', password: 'correct horse' } };
    const sample = projectMovement({ system: named('customers'), delta: [call] })[0]?.samples[0] ?? '';

    expect(sample).not.toContain('correct horse');
    expect(JSON.parse(sample).body).toEqual({ email: 'alice@demo-shop.test', password: '<redacted>' });
    expect(JSON.parse(JSON.parse(sample).bodyText)).toEqual({ email: 'alice@demo-shop.test', password: '<redacted>' });
  });

  it('masks the value of a cookie named after a secret, and a JSON web token wherever it stands', () => {
    const token = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJjLTEifQ.c2lnbmF0dXJl';
    const samples = projectMovement({ system: named('dom:cookies'), delta: [{ name: 'session', value: 'opaque' }, { name: 'theme', value: 'dark' }, { name: 'last', value: token }, JSON.stringify({ jwt: token })] })[0]?.samples ?? [];

    expect(samples).toEqual(['{"name":"session","value":"<redacted>"}', '{"name":"theme","value":"dark"}', '{"name":"last","value":"<redacted>"}', '{"jwt":"<redacted>"}']);
  });

  // A base64 PDF in the body overflowed the limit, and truncating the whole sample left invalid JSON.
  it('bounds a large body without breaking the sample JSON', () => {
    const body = JSON.stringify({ templateId: 4242, attachments: [{ content: 'A'.repeat(50000) }] });
    const effects = projectMovement({ system: named('mail:outbox'), delta: [{ method: 'POST', url: '/mail', body }] });
    const sample = effects[0]?.samples[0] ?? '';

    const parsed = JSON.parse(sample);
    expect(parsed.method).toBe('POST');
    const innerBody = JSON.parse(parsed.body);
    expect(innerBody.templateId).toBe(4242);
    expect(innerBody.attachments[0].content).toMatch(/…$/);
    expect(innerBody.attachments[0].content.length).toBeLessThan(50000);
  });

  // The capture is shown as proof next to the projected object.
  it('attaches to the leaf the capture a DOM observable exposes', () => {
    const toast = { name: 'dom:layout::toasts', capture: () => 'data:image/png;base64,ZZZ' } as unknown as AnyObservable;
    const effects = projectMovement({ system: toast, delta: [{ status: 'success', title: 'ok' }] });

    expect(effects[0]?.capture).toBe('data:image/png;base64,ZZZ');
  });

  it('attaches no capture for an observable that exposes none', () => {
    const effects = projectMovement({ system: named('db:shipping'), delta: [{ id: 1 }] });

    expect(effects[0]?.capture).toBeUndefined();
  });

  it('flattens a composite into one effect per unread leaf', () => {
    const delta = { byLeaf: { addAddress: ['a'], removeAddress: ['b', 'c'] } };
    const effects = projectMovement({ system: named('CUSTOMERS'), delta });

    expect(effects.map((e) => e.system)).toEqual(['CUSTOMERS / addAddress', 'CUSTOMERS / removeAddress']);
    expect(effects.map((e) => e.change)).toEqual([{ kind: 'entries', count: 1 }, { kind: 'entries', count: 2 }]);
  });

  // Empty facets would drown the real one under "0 entries".
  it('flattens only the leaves that moved', () => {
    const delta = { byLeaf: { 'db:t.created': [{ id: 1 }], 'db:t.removed': [], 'db:t.updated': [] } };
    const effects = projectMovement({ system: named('db:t'), delta });

    expect(effects).toEqual([{ system: 'db:t / db:t.created', systemName: 'db:t.created', systemKey: 'db:t', change: { kind: 'entries', count: 1 }, samples: ['{"id":1}'] }]);
  });

  it('shortens a leaf that repeats its composite prefix', () => {
    const delta = { byLeaf: { 'mail:outbox:report': ['a'], 'mail:outbox:shipmentShare': ['b'] } };
    const effects = projectMovement({ system: named('mail:outbox'), delta });

    expect(effects.map((e) => e.system)).toEqual(['mail:outbox → report', 'mail:outbox → shipmentShare']);
  });

  it('keeps beside the label of a leaf it shortens the real name the leaf is declared by', () => {
    const delta = { byLeaf: { 'inventory:reservations:reserveStock': [{ method: 'POST', url: '/reservations' }] } };
    const [effect] = projectMovement({ system: named('inventory:reservations'), delta });

    expect(effect).toMatchObject({ system: 'inventory:reservations → reserveStock', systemName: 'inventory:reservations:reserveStock', systemKey: 'inventory:reservations' });
  });

  // An asserted DB write shows its rows: they are the ground truth of the output.
  it('summarizes a state delta AND shows the created and updated rows', () => {
    const delta = { created: [{ id: 1 }], updated: [{ before: { s: 'a' }, after: { s: 'b' } }], removed: [] };
    const effects = projectMovement({ system: named('base'), delta });

    expect(effects).toEqual([
      {
        system: 'base',
        systemKey: 'base',
        change: { kind: 'state', created: 1, updated: 1, removed: 0 },
        samples: ['{"id":1}', '{"before":{"s":"a"},"after":{"s":"b"}}'],
      },
    ]);
  });

  // A fingerprint gap knows only the count: a removal reads "fewer", not the "0 entries" of its emptied slice.
  it('says "fewer" for a fingerprint gap removal, without showing rows', () => {
    const effects = projectMovement({ system: named('db:shipping'), delta: { countChange: -3, rows: [] } });

    expect(effects).toEqual([{ system: 'db:shipping', systemKey: 'db:shipping', change: { kind: 'countChange', delta: -3 }, samples: [] }]);
  });

  it('says "more" for a fingerprint gap addition, and shows the current rows', () => {
    const delta = { countChange: 2, rows: [{ id: 1 }, { id: 2 }] };
    const effects = projectMovement({ system: named('db:shipping'), delta });

    expect(effects).toEqual([
      { system: 'db:shipping', systemKey: 'db:shipping', change: { kind: 'countChange', delta: 2 }, samples: ['{"id":1}', '{"id":2}'] },
    ]);
  });

  it('says "content changed" for a fingerprint gap with a stable count', () => {
    const effects = projectMovement({ system: named('db:shipping'), delta: { countChange: 0, rows: [{ id: 1 }] } });

    expect(effects[0]?.change).toEqual({ kind: 'contentChanged' });
  });

  it('bounds the number of copied entries', () => {
    const many = Array.from({ length: 50 }, (_, i) => ({ i }));
    const effects = projectMovement({ system: named('kafka'), delta: many });

    expect(effects).toHaveLength(1);
    expect(effects[0]?.change).toEqual({ kind: 'entries', count: 50 });
    expect(effects[0]?.samples).toHaveLength(20);
  });
});

describe('executionLog', () => {
  it('keeps only the scenarios that carry an effect, with their feature', () => {
    executionLog.reset();
    const movement: Movement = { system: named('CUSTOMERS'), delta: [{ x: 1 }] };

    executionLog.record({ feature: 'features/access.feature', scenario: 'un scénario', line: 3 }, [movement]);
    executionLog.record({ feature: 'features/access.feature', scenario: 'un scénario muet', line: 3 }, []);

    expect(executionLog.snapshot()).toEqual([
      {
        feature: 'features/access.feature',
        scenario: 'un scénario',
        line: 3,
        effects: [{ system: 'CUSTOMERS', systemKey: 'CUSTOMERS', change: { kind: 'entries', count: 1 }, samples: ['{"x":1}'] }],
      },
    ]);
    executionLog.reset();
  });

  // What an inherited scenario moved is kept, but the report does not warn about it.
  it('keeps an inherited scenario out of the warnings, while still recording it', () => {
    executionLog.reset();
    const movement: Movement = { system: named('customers:orders'), delta: [{ x: 1 }] };

    executionLog.record({ feature: 'features/order.feature', scenario: 'hérité', line: 3 }, [movement], true);
    executionLog.record({ feature: 'features/order.feature', scenario: 'sémantique', line: 9 }, [movement]);

    expect(executionLog.snapshot().map((record) => [record.scenario, record.inherited])).toEqual([['hérité', true], ['sémantique', undefined]]);
    expect(executionLog.snapshotWarnings().map((record) => record.scenario)).toEqual(['sémantique']);
    executionLog.reset();
  });

  // The calls arrive step by step, the run keeps one list per scenario.
  it('joins the calls of a scenario handed over by several steps, once each', () => {
    executionLog.reset();
    const scenario = { feature: 'features/order.feature', scenario: 'deux When', line: 3 };

    executionLog.recordSutCalls(scenario, [{ method: 'GET', path: '/v1/order' }]);
    executionLog.recordSutCalls(scenario, [{ method: 'GET', path: '/v1/order' }, { method: 'POST', path: '/v1/order' }]);

    expect(executionLog.snapshotSutCalls()).toEqual([{ ...scenario, calls: [{ method: 'GET', path: '/v1/order' }, { method: 'POST', path: '/v1/order' }] }]);
    executionLog.reset();
  });

  // What the steps send to the service arrives step by step too.
  it('joins what the steps of a scenario sent to the service, once per id, kind and step', () => {
    executionLog.reset();
    const scenario = { feature: 'features/live.feature', scenario: 'muted', line: 31 };

    executionLog.recordSentMessages(scenario, [{ id: 'mute', kind: 'push', step: 'given' }]);
    executionLog.recordSentMessages(scenario, [{ id: 'mute', kind: 'push', step: 'given' }, { id: 'OrderShipped', kind: 'bus', step: 'when' }]);

    expect(executionLog.snapshotSentMessages()).toEqual([{ ...scenario, sent: [{ id: 'mute', kind: 'push', step: 'given' }, { id: 'OrderShipped', kind: 'bus', step: 'when' }] }]);
    executionLog.reset();

    executionLog.recordSentMessages(scenario, [{ id: 'mute', kind: 'push', step: 'given', payload: '{"orderId":"o-1"}' }]);
    executionLog.recordSentMessages(scenario, [{ id: 'mute', kind: 'push', step: 'given', payload: '{"orderId":"o-2"}' }]);
    expect(executionLog.snapshotSentMessages()[0]?.sent.map((sent) => sent.payload)).toEqual(['{"orderId":"o-1"}', '{"orderId":"o-2"}']);
    executionLog.reset();
    expect(executionLog.snapshotSentMessages()).toEqual([]);
  });

  it('keeps the seeded state apart, with its payloads', () => {
    executionLog.reset();
    const movement: Movement = { system: named('db:shipping'), delta: { created: [{ id: 7 }], updated: [], removed: [] } };

    executionLog.recordSeeded({ feature: 'features/shipping.feature', scenario: 'un scénario', line: 3 }, [movement]);

    expect(executionLog.snapshotSeeded()).toEqual([
      {
        feature: 'features/shipping.feature',
        scenario: 'un scénario',
        line: 3,
        states: [{ system: 'db:shipping', systemKey: 'db:shipping', change: { kind: 'state', created: 1, updated: 0, removed: 0 }, samples: ['{"id":7}'] }],
      },
    ]);
    expect(executionLog.snapshot()).toEqual([]);
    executionLog.reset();
  });

  it('keeps the observed effects apart, with their payloads', () => {
    executionLog.reset();
    const movement: Movement = { system: named('CUSTOMERS'), delta: [{ order: 42 }] };

    executionLog.recordObserved({ feature: 'features/access.feature', scenario: 'un scénario', line: 3 }, [movement]);

    expect(executionLog.snapshotObserved()).toEqual([
      {
        feature: 'features/access.feature',
        scenario: 'un scénario',
        line: 3,
        effects: [{ system: 'CUSTOMERS', systemKey: 'CUSTOMERS', change: { kind: 'entries', count: 1 }, samples: ['{"order":42}'] }],
      },
    ]);
    expect(executionLog.snapshot()).toEqual([]);
    executionLog.reset();
  });

  it('keeps the consumed queries apart, with their payloads', () => {
    executionLog.reset();
    const movement: ConsumedMovement = { system: named('query:deliveryAddresses.readOrders'), delta: [{ order: 'S1' }], kind: 'query' };

    executionLog.recordConsumed({ feature: 'features/shipping.feature', scenario: 'un scénario', line: 3 }, [movement]);

    expect(executionLog.snapshotConsumed()).toEqual([
      {
        feature: 'features/shipping.feature',
        scenario: 'un scénario',
        line: 3,
        queries: [{ system: 'query:deliveryAddresses.readOrders', systemKey: 'query:deliveryAddresses.readOrders', change: { kind: 'entries', count: 1 }, samples: ['{"order":"S1"}'] }],
      },
    ]);
    expect(executionLog.snapshot()).toEqual([]);
    executionLog.reset();
  });

  it('marks a consumed command as one, that the Box shows it among the outputs', () => {
    executionLog.reset();
    const command: ConsumedMovement = { system: named('inventory:reservations:releaseStock'), delta: [{ orderId: 'o-1' }], kind: 'command' };

    executionLog.recordConsumed({ feature: 'features/cancel.feature', scenario: 'cancel', line: 3 }, [command]);

    expect(executionLog.snapshotConsumed()[0]?.queries.map((query) => query.kind)).toEqual(['command']);
    executionLog.reset();
  });

  it('keeps the triggering event apart, with its serialized message and the content the step gave it', () => {
    executionLog.reset();

    executionLog.recordReceivedEvents({ feature: 'features/product.feature', scenario: 'un scénario', line: 3 }, [
      { id: 'ProductUpdated', message: { type: 'ProductUpdated', payload: { id: 'sku-1' } }, payload: { id: 'sku-1' } },
    ]);

    expect(executionLog.snapshotReceived()).toEqual([
      {
        feature: 'features/product.feature',
        scenario: 'un scénario',
        line: 3,
        events: [
          {
            id: 'ProductUpdated',
            samples: ['{"type":"ProductUpdated","payload":{"id":"sku-1"}}'],
            contents: ['{"id":"sku-1"}'],
          },
        ],
      },
    ]);
    expect(executionLog.snapshot()).toEqual([]);
    executionLog.reset();
  });

  it('groups by id the messages of an event published several times', () => {
    executionLog.reset();

    executionLog.recordReceivedEvents({ feature: 'features/product.feature', scenario: 'un scénario', line: 3 }, [
      { id: 'ProductUpdated', message: { type: 'ProductUpdated', payload: { id: 'a' } }, payload: { id: 'a' } },
      { id: 'ProductUpdated', message: { type: 'ProductUpdated', payload: { id: 'b' } }, payload: { id: 'b' } },
    ]);

    expect(executionLog.snapshotReceived()[0]?.events).toEqual([
      {
        id: 'ProductUpdated',
        samples: [
          '{"type":"ProductUpdated","payload":{"id":"a"}}',
          '{"type":"ProductUpdated","payload":{"id":"b"}}',
        ],
        contents: ['{"id":"a"}', '{"id":"b"}'],
      },
    ]);
    executionLog.reset();
  });

  it('keeps nothing when no event was received', () => {
    executionLog.reset();

    executionLog.recordReceivedEvents({ feature: 'features/product.feature', scenario: 'un scénario muet', line: 3 }, []);

    expect(executionLog.snapshotReceived()).toEqual([]);
    executionLog.reset();
  });

  // The payload of the diagram's http.in arrow.
  it('keeps the serialized entry exchange, attached to its trace', () => {
    executionLog.reset();

    executionLog.recordRequest(
      'trace-1',
      'POST',
      '/v1/shipment',
      { orderId: 'S1' },
      { status: 200, body: { id: 42 } },
    );

    expect(executionLog.snapshotRequests()).toEqual([
      {
        traceId: 'trace-1',
        exchange: {
          method: 'POST',
          path: '/v1/shipment',
          request: '{"orderId":"S1"}',
          response: '{"status":200,"body":{"id":42}}',
        },
      },
    ]);
    executionLog.reset();
  });

  it('adds no request body when there is none', () => {
    executionLog.reset();

    executionLog.recordRequest('trace-2', 'GET', '/v1/health', undefined, { status: 200, body: 'ok' });

    expect(executionLog.snapshotRequests()[0]?.exchange).toEqual({
      method: 'GET',
      path: '/v1/health',
      response: '{"status":200,"body":"ok"}',
    });
    executionLog.reset();
  });
});

describe('executionLog — parcours', () => {
  const keyframe = {
    moment: 'gesture' as const,
    url: 'http://localhost:4300/tasks',
    viewport: { width: 1280, height: 720 },
    scroll: { x: 0, y: 0 },
    snapshot: {},
    step: 1,
  };

  it('keeps the frames of a scenario under its scenario identity', () => {
    executionLog.reset();
    executionLog.recordReplay({ feature: 'features/create.feature', scenario: 'crée', line: 3 }, [keyframe]);
    expect(executionLog.snapshotReplay()).toEqual([{ feature: 'features/create.feature', scenario: 'crée', line: 3, keyframes: [keyframe] }]);
  });

  it('ignores an empty journey', () => {
    executionLog.reset();
    executionLog.recordReplay({ feature: 'f', scenario: 's', line: 3 }, []);
    expect(executionLog.snapshotReplay()).toEqual([]);
  });

  it('keeps a single asset store for the run, forgotten on reset', () => {
    executionLog.reset();
    const assets = { byUrl: {}, contents: {}, missing: ['http://a/x'] };
    executionLog.recordReplayAssets(assets);
    expect(executionLog.snapshotReplayAssets()).toEqual(assets);

    executionLog.reset();
    expect(executionLog.snapshotReplayAssets()).toBeUndefined();
  });
});

describe('the stubs never called, in the execution log', () => {
  it('keeps them by scenario until the log is reset', () => {
    const scenario = { feature: 'order-history.feature', scenario: 'lists the order history', line: 12 };
    executionLog.reset();

    executionLog.recordUncalled(scenario, ['query:customers.findCustomerByEmail']);
    executionLog.recordUncalled(scenario, []);

    expect(executionLog.snapshotUncalled()).toEqual([{ ...scenario, stubs: ['query:customers.findCustomerByEmail'] }]);
    executionLog.reset();
    expect(executionLog.snapshotUncalled()).toEqual([]);
  });
});

describe('executionLog — the tables no view declares', () => {
  it('keeps per scenario the undeclared tables its act wrote, and nothing for a scenario that wrote none', () => {
    const scenario = { feature: 'order-history.feature', scenario: 'adds a warehouse', line: 4 };
    executionLog.reset();

    executionLog.recordUndeclaredTables(scenario, [{ database: 'default', table: 'order_history', countChange: 1 }]);
    executionLog.recordUndeclaredTables({ ...scenario, line: 9 }, []);

    expect(executionLog.snapshotUndeclaredTables()).toEqual([{ ...scenario, tables: [{ database: 'default', table: 'order_history', countChange: 1 }] }]);
    executionLog.reset();
    expect(executionLog.snapshotUndeclaredTables()).toEqual([]);
  });
});

describe('executionLog — the external API calls on no declared route', () => {
  it('keeps per scenario the undeclared calls its act made, and nothing for a scenario that made none', () => {
    const scenario = { feature: 'order.feature', scenario: 'reads a setup', line: 4 };
    executionLog.reset();

    executionLog.recordUndeclaredCalls(scenario, [{ method: 'GET', path: '/setups/s1', count: 1 }]);
    executionLog.recordUndeclaredCalls({ ...scenario, line: 9 }, []);

    expect(executionLog.snapshotUndeclaredCalls()).toEqual([{ ...scenario, calls: [{ method: 'GET', path: '/setups/s1', count: 1 }] }]);
    executionLog.reset();
    expect(executionLog.snapshotUndeclaredCalls()).toEqual([]);
  });

  it('keeps the act calls a static mapping served, forgotten at reset', () => {
    const scenario = { feature: 'order.feature', scenario: 'reserves', line: 4 };
    executionLog.reset();

    executionLog.recordStaticCalls(scenario, [{ operation: 'inventory:reserve', method: 'POST', path: '/reservations', count: 1, samples: [] }]);

    expect(executionLog.snapshotStaticCalls()).toEqual([{ ...scenario, calls: [{ operation: 'inventory:reserve', method: 'POST', path: '/reservations', count: 1, samples: [] }] }]);
    executionLog.reset();
    expect(executionLog.snapshotStaticCalls()).toEqual([]);
  });
});

describe('executionLog — the other reactions of an event', () => {
  it('keeps them apart from the unasserted effects the report warns about', () => {
    executionLog.reset();
    const scenario = { feature: 'f.feature', scenario: 'A new customer is welcomed', line: 3 };

    executionLog.recordOtherReactions(scenario, [{ system: named('mail:outbox'), delta: ['welcome'] }]);

    expect(executionLog.snapshotOtherReactions().map((record) => record.effects.map((effect) => effect.system))).toEqual([['mail:outbox']]);
    expect(executionLog.snapshotWarnings()).toEqual([]);
    executionLog.reset();
    expect(executionLog.snapshotOtherReactions()).toEqual([]);
  });
});

describe('executionLog — what each step touched, with run --observe', () => {
  it('keeps per scenario the steps the observation followed', () => {
    const scenario = { feature: 'checkout.feature', scenario: 'pays for a product', line: 10 };
    const observed = {
      steps: [{ line: 11, text: 'the order "o1" has no owner', phase: 'given' as const, fromBackground: false, touched: [] }],
    };
    executionLog.reset();

    executionLog.recordStepObservation(scenario, observed);

    expect(executionLog.snapshotStepObservations()).toEqual([{ ...scenario, observed }]);
    executionLog.reset();
    expect(executionLog.snapshotStepObservations()).toEqual([]);
  });
});

describe('whether the run records the calls to the application', () => {
  it('keeps what the infra told until the log is reset', () => {
    executionLog.recordSutCallsUnrecorded(true);
    expect(executionLog.snapshotSutCallsUnrecorded()).toBe(true);

    executionLog.reset();
    expect(executionLog.snapshotSutCallsUnrecorded()).toBe(false);
  });
});

describe('the scenarios a bus was still late for', () => {
  const cancel = { feature: 'features/ordering/cancel.feature', scenario: 'A customer cancels', line: 4 };
  const refund = { feature: 'features/ordering/cancel.feature', scenario: 'A refund is paid', line: 9 };

  it('names each scenario a bus was late for, in the order they were played', () => {
    executionLog.reset();
    executionLog.recordLateOnTheBus(cancel);
    executionLog.recordLateOnTheBus(refund);

    expect(executionLog.snapshotLateOnTheBus().map((late) => late.scenario)).toEqual(['A customer cancels', 'A refund is paid']);
  });

  it('forgets a bus late in an attempt played again, and only for that scenario', () => {
    executionLog.reset();
    executionLog.beginAttempt(refund, 'trace-1');
    executionLog.recordLateOnTheBus(refund);
    executionLog.beginAttempt(cancel, 'trace-2');
    executionLog.recordLateOnTheBus(cancel);
    executionLog.beginAttempt(cancel, 'trace-3');

    expect(executionLog.snapshotLateOnTheBus().map((late) => late.scenario)).toEqual(['A refund is paid']);
  });
});
