import { afterEach, describe, expect, it } from 'vitest';
import { Systems, pushMessage } from '@semantic-cucumber/system';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { Drivers, useDrivers } from '@semantic-cucumber/system/internal';
import { forgetDrivers } from '@semantic-cucumber/system/internal';
import { projectMovement } from '../../../../src/runtime/observation/execution-log';
import { arrowProofsFor } from '../../../../src/model/judgements/application/arrow-proof';
import type { ReportModel } from '../../../../src/model/judgements/project/model';
import { WATCH_VIEW } from '@semantic-cucumber/system/internal';

type Received = { readonly title: string; readonly useCase: string; readonly messages?: readonly object[] };

const published = (...messages: object[]) => ({ system: 'bus:inventory', samples: messages.map((message) => JSON.stringify({ type: 'OrderConfirmed', payload: message })) });

function producer(effects: readonly { readonly system: string; readonly samples: readonly string[] }[]): ReportModel {
  return { project: 'inventory', scenarios: [{ key: 'a.feature:3|A' }], execution: { byScenario: { 'a.feature:3|A': { observedEffects: effects } } } } as unknown as ReportModel;
}

function consumer(received: readonly Received[], eventId = 'OrderConfirmed'): ReportModel {
  const key = (index: number) => `b.feature:${index}|${received[index]!.title}`;
  return {
    project: 'notifications',
    scenarios: received.map((scenario, index) => ({ key: key(index), scenario: scenario.title, events: [eventId], actions: [scenario.useCase] })),
    execution: {
      byScenario: Object.fromEntries(
        received.flatMap((scenario, index) =>
          scenario.messages === undefined
            ? []
            : [
                [
                  key(index),
                  {
                    receivedEvents: [
                      {
                        id: eventId,
                        samples: scenario.messages.map((message) => JSON.stringify({ type: eventId, payload: message })),
                        contents: scenario.messages.map((message) => JSON.stringify(message)),
                      },
                    ],
                  },
                ],
              ],
        ),
      ),
    },
  } as unknown as ReportModel;
}

/** A receiver fed one message, with the content its step gave `deliver` when the run kept it. */
function fedWith(message: object, content?: object): ReportModel {
  const received = consumer([{ title: 'Fed', useCase: 'Feed' }]) as unknown as { execution: { byScenario: Record<string, unknown> } };
  const event = { id: 'OrderConfirmed', samples: [JSON.stringify(message)], ...(content === undefined ? {} : { contents: [JSON.stringify(content)] }) };
  received.execution.byScenario['b.feature:0|Fed'] = { receivedEvents: [event] };
  return received as unknown as ReportModel;
}

const edge = { fromService: 'inventory', toService: 'notifications', eventId: 'OrderConfirmed', toScenarios: 1 };
const proofOf = (from: ReportModel, to: ReportModel) => arrowProofsFor([from, to], [edge])[0]!;
const order = { orderId: 'o-1', customer: 'alice@shop.test', sku: 'mug', quantity: 2 };

describe('what an event arrow of the map proves', () => {
  it('finds a scenario of the receiver credible when what it receives has the fields and types the emitter publishes, whatever their values', () => {
    const proof = proofOf(producer([published(order)]), consumer([{ title: 'Mailed', useCase: 'Mail', messages: [{ ...order, orderId: 'o-9', quantity: 5 }] }]));

    expect(proof.level).toBe('content');
    expect(proof.receivers).toEqual([
      {
        title: 'Mailed',
        useCases: ['Mail'],
        status: 'credible',
        mismatches: [],
        received: JSON.stringify({ type: 'OrderConfirmed', payload: { ...order, orderId: 'o-9', quantity: 5 } }),
        nearest: JSON.stringify({ type: 'OrderConfirmed', payload: order }),
      },
    ]);
  });

  it('finds hypothetical a scenario fed a message the emitter never publishes, and says what differs', () => {
    const { customer: _left, ...withoutCustomer } = order;
    const proof = proofOf(producer([published(order)]), consumer([{ title: 'No customer', useCase: 'Mail', messages: [{ ...withoutCustomer, quantity: '1', gift: true }] }]));

    expect(proof.level).toBe('name');
    expect(proof.receivers[0]?.status).toBe('hypothetical');
    expect(proof.receivers[0]?.mismatches).toEqual([
      { kind: 'missing', path: 'customer' },
      { kind: 'type', path: 'quantity', expected: 'number', received: 'string' },
      { kind: 'extra', path: 'gift' },
    ]);
  });

  it('keeps, of a hypothetical scenario, the message that differs and the published one it is nearest to', () => {
    const { customer: _left, ...withoutCustomer } = order;
    const sold = { orderId: 'o-7', total: 12 };
    const proof = proofOf(producer([published(sold, order)]), consumer([{ title: 'No customer', useCase: 'Mail', messages: [order, withoutCustomer] }]));

    expect(proof.receivers[0]?.received).toBe(JSON.stringify({ type: 'OrderConfirmed', payload: withoutCustomer }));
    expect(proof.receivers[0]?.nearest).toBe(JSON.stringify({ type: 'OrderConfirmed', payload: order }));
  });

  it('holds the arrow proven by content as soon as one scenario of the receiver is credible', () => {
    const { customer: _left, ...withoutCustomer } = order;
    const proof = proofOf(producer([published(order)]), consumer([{ title: 'No customer', useCase: 'Mail', messages: [withoutCustomer] }, { title: 'Mailed', useCase: 'Mail', messages: [order] }]));

    expect(proof.level).toBe('content');
    expect(proof.receivers.map((receiver) => `${receiver.title}:${receiver.status}`)).toEqual(['No customer:hypothetical', 'Mailed:credible']);
  });

  it('compares the values of the fields that decide which use case runs: constant within each, different between them', () => {
    const status = (value: string, orderId: string) => ({ ...order, orderId, status: value });
    const proof = proofOf(
      producer([published(status('paid', 'o-1'))]),
      consumer([
        { title: 'Paid one', useCase: 'Ship', messages: [status('paid', 'o-2')] },
        { title: 'Paid two', useCase: 'Ship', messages: [status('paid', 'o-3')] },
        { title: 'Refunded', useCase: 'Refund', messages: [status('refunded', 'o-4')] },
      ]),
    );

    expect(proof.deciding).toEqual(['status']);
    expect(proof.receivers.map((receiver) => `${receiver.title}:${receiver.status}`)).toEqual(['Paid one:credible', 'Paid two:credible', 'Refunded:hypothetical']);
    expect(proof.receivers[2]?.mismatches).toEqual([{ kind: 'value', path: 'status', expected: '"paid"', received: '"refunded"' }]);
  });

  it('never takes an identifier for a deciding field: it changes within a use case', () => {
    const proof = proofOf(
      producer([published(order)]),
      consumer([
        { title: 'Told one', useCase: 'Tell', messages: [{ ...order, orderId: 'o-2' }] },
        { title: 'Told two', useCase: 'Tell', messages: [{ ...order, orderId: 'o-3' }] },
        { title: 'Mailed', useCase: 'Mail', messages: [{ ...order, orderId: 'o-4' }] },
      ]),
    );

    expect(proof.deciding).toEqual([]);
    expect(proof.level).toBe('content');
  });

  it('judges nothing where a message is missing: a scenario without its run, or an emitter that published none', () => {
    expect(proofOf(producer([published(order)]), consumer([{ title: 'Stale', useCase: 'Mail' }])).receivers[0]?.status).toBe('unjudged');
    expect(proofOf(producer([published(order)]), consumer([{ title: 'Stale', useCase: 'Mail' }]))).toMatchObject({ level: 'unjudged', missing: 'received' });
    expect(proofOf(producer([]), consumer([{ title: 'Mailed', useCase: 'Mail', messages: [order] }]))).toMatchObject({ level: 'unjudged', missing: 'published' });
  });

  it('reads a push as published bare and received with its type, and leaves aside a mail named like the event', () => {
    const push = producer([
      { system: 'push:live:OrderConfirmed', samples: [JSON.stringify(order)] },
      { system: 'mail:outbox:OrderConfirmed', samples: [JSON.stringify({ url: '/mail', body: '{}' })] },
    ]);

    expect(proofOf(push, fedWith({ type: 'OrderConfirmed', ...order }, order)).receivers[0]?.status).toBe('credible');
  });

  it('reads a push on a channel named after its view, as the emitter declares it', () => {
    const push = {
      project: 'inventory',
      systems: [{ name: 'live', family: 'push', observed: true }],
      execution: { byScenario: { 'a.feature:3|A': { observedEffects: [{ system: 'live:OrderConfirmed', samples: [JSON.stringify(order)] }] } } },
    } as unknown as ReportModel;

    expect(proofOf(push, fedWith({ type: 'OrderConfirmed', ...order }, order)).receivers[0]?.status).toBe('credible');
  });

  // 135: the same measure as the map's — what no phrase asserted too, and of a scenario not migrated yet, its pushes alone.
  it('reads what the emitter published unasserted, and of a scenario not migrated yet what it pushed, never what it put on a bus', () => {
    const emitter = (run: object) =>
      ({ project: 'inventory', systems: [{ name: 'live', family: 'push', observed: true }], execution: { byScenario: { 'a.feature:3|A': run } } }) as unknown as ReportModel;
    const fed = fedWith({ type: 'OrderConfirmed', ...order }, order);

    expect(proofOf(emitter({ silentEffects: [{ system: 'live:OrderConfirmed', samples: [JSON.stringify(order)] }] }), fed).receivers[0]?.status).toBe('credible');
    expect(proofOf(emitter({ effectsWhileNotMigrated: [{ system: 'live:OrderConfirmed', samples: [JSON.stringify(order)] }] }), fed).receivers[0]?.status).toBe('credible');
    expect(proofOf(emitter({ effectsWhileNotMigrated: [published(order)] }), fed)).toMatchObject({ level: 'unjudged', missing: 'published' });
  });

  describe('a receiver sent the event outside a When, to prepare its scenario', () => {
    const prepared = (scenarios: readonly { title: string; useCase: string; payload?: object; step?: string; deliveredInWhen?: object }[]) =>
      ({
        project: 'notifications',
        scenarios: scenarios.map((scenario, index) => ({
          key: `c.feature:${index}|${scenario.title}`,
          scenario: scenario.title,
          events: scenario.deliveredInWhen === undefined ? [] : ['OrderConfirmed'],
          actions: [scenario.useCase],
        })),
        execution: {
          byScenario: Object.fromEntries(
            scenarios.map((scenario, index) => [
              `c.feature:${index}|${scenario.title}`,
              {
                sentMessages: [{ id: 'OrderConfirmed', kind: 'push', step: scenario.step ?? 'given', ...(scenario.payload === undefined ? {} : { payload: JSON.stringify(scenario.payload) }) }],
                ...(scenario.deliveredInWhen === undefined ? {} : { receivedEvents: [{ id: 'OrderConfirmed', samples: [JSON.stringify(scenario.deliveredInWhen)] }] }),
              },
            ]),
          ),
        },
      }) as unknown as ReportModel;
    const emitter = producer([{ system: 'push:live:OrderConfirmed', samples: [JSON.stringify(order)] }]);

    it('judges the arrow by content even when its only receiver is fed in a Given, and names that step', () => {
      const proof = proofOf(emitter, prepared([{ title: 'Watching', useCase: 'Push', payload: order }]));

      expect(proof.level).toBe('content');
      expect(proof.receivers[0]).toMatchObject({ title: 'Watching', status: 'credible', step: 'given' });
    });

    it('finds hypothetical a preparation sent a message the emitter never publishes', () => {
      const proof = proofOf(emitter, prepared([{ title: 'Watching', useCase: 'Push', payload: { warehouse: 'w-1' } }]));

      expect(proof.receivers[0]).toMatchObject({ status: 'hypothetical', step: 'given' });
    });

    it('takes no deciding field from a preparation: it does not choose which use case runs', () => {
      const proof = proofOf(
        producer([published({ ...order, status: 'paid' })]),
        prepared([
          { title: 'Paid', useCase: 'Mail', deliveredInWhen: { type: 'OrderConfirmed', payload: { ...order, status: 'paid' } } },
          { title: 'Ready', useCase: 'Ship', payload: { type: 'OrderConfirmed', payload: { ...order, status: 'ready' } } },
        ]),
      );

      expect(proof.deciding).toEqual([]);
    });

    it('reads a scenario fed in a When by what it received there, never again by what it sent', () => {
      const proof = proofOf(emitter, prepared([{ title: 'Delivered', useCase: 'Push', step: 'when', payload: { warehouse: 'w-1' }, deliveredInWhen: order }]));

      expect(proof.receivers).toHaveLength(1);
      expect(proof.receivers[0]).toMatchObject({ status: 'credible' });
      expect(proof.receivers[0]?.step).toBeUndefined();
    });
  });

  it("takes off the emitter's message the envelope the receiver's factory put around the content, whatever its fields", () => {
    const wrapped = (content: object, context: object) => ({ type: 'OrderConfirmed', payload: content, context });
    const published = producer([{ system: 'bus:orders', samples: [JSON.stringify(wrapped(order, { id: 'c-1', emitter: 'inventory' }))] }]);
    const fed = fedWith(wrapped({ ...order, orderId: 'o-9' }, { id: 't-1', transactionId: 'txn-1', emitter: 'tests' }), { ...order, orderId: 'o-9' });

    expect(proofOf(published, fed).receivers[0]).toMatchObject({ status: 'credible', mismatches: [] });
  });

  it('compares the whole messages when the run kept no content, an envelope field differing then', () => {
    const published = producer([{ system: 'bus:orders', samples: [JSON.stringify({ type: 'OrderConfirmed', payload: order, context: { id: 'c-1' } })] }]);
    const fed = fedWith({ type: 'OrderConfirmed', payload: order, context: { id: 't-1', transactionId: 'txn-1' } });

    expect(proofOf(published, fed).receivers[0]?.mismatches).toEqual([{ kind: 'extra', path: 'context.transactionId' }]);
  });
});

// The emitter's view decodes its pushes for its own phrases; the map must judge the arrow by what was pushed.
describe('a push arrow whose emitter decodes its messages', () => {
  afterEach(() => forgetDrivers());

  async function emitterPushing(decode: (body: unknown) => unknown, body: object): Promise<ReportModel> {
    let deliver: (pushed: Adapters.PushedMessage) => void = () => {};
    const client: Adapters.PushClient = { async open(onMessage) { deliver = onMessage; }, async close() {} };
    useDrivers({ push: Drivers.push(client) });
    const live = Systems.PushChannel.create({ name: 'push:live', messages: { confirmed: pushMessage('OrderConfirmed', decode) } });
    await (live as unknown as { [WATCH_VIEW](): Promise<void> })[WATCH_VIEW]();
    const mark = await live.messages.confirmed.mark();
    deliver({ subject: 'OrderConfirmed', body });
    const delta = await live.messages.confirmed.since(mark);
    const effects = projectMovement({ system: live.messages.confirmed, delta });
    return producer(effects.map((effect) => ({ system: effect.system, samples: effect.samples ?? [] })));
  }

  it('finds credible a receiver fed the envelope the emitter pushed, when the view reads only what is inside', async () => {
    const emitter = await emitterPushing((body) => (body as { order: object }).order, { order });

    const proof = proofOf(emitter, fedWith({ order }));

    expect(proof.level).toBe('content');
    expect(proof.receivers[0]?.status).toBe('credible');
  });

  it('finds the message published when the view reads a single value of it', async () => {
    const emitter = await emitterPushing((body) => (body as { orderId: string }).orderId, order);

    const proof = proofOf(emitter, fedWith(order));

    expect(proof.level).toBe('content');
  });
});

describe('an event the run of the emitter attributes to no use case', () => {
  const sentOutside = (scenarios: readonly string[], within: readonly string[] = []): ReportModel =>
    ({
      project: 'inventory',
      scenarios: [...scenarios, ...within].map((key) => ({ key })),
      execution: {
        byScenario: Object.fromEntries([
          ...scenarios.map((key) => [key, { otherReactions: [published(order)] }]),
          ...within.map((key) => [key, { observedEffects: [published(order)] }]),
        ]),
      },
    }) as unknown as ReportModel;
  const fed = () => consumer([{ title: 'Mailed', useCase: 'Mail', messages: [order] }]);

  // What the run saw sent is published, whatever use case it is attributed to: the receiver's scenarios are compared to it.
  it('compares what the receiver receives with what the emitter sent attributed to no use case', () => {
    expect(proofOf(sentOutside(['a.feature:3|A']), fed()).level).toBe('content');
  });

  // Listing these scenarios would name nearly all of them, and none of them checks the event.
  it('counts the scenarios whose run sent it attributed to no use case, when no scenario sends it in one', () => {
    expect(proofOf(sentOutside(['a.feature:3|A', 'a.feature:9|B']), fed()).unattributed).toBe(2);
  });

  it('counts a scenario once, whatever the ways of doing it was played in', () => {
    const played = { ...sentOutside(['a.feature:3|A', 'a.feature:3|A · via the keyboard']), execution: { ...sentOutside(['a.feature:3|A', 'a.feature:3|A · via the keyboard']).execution, variants: { 'a.feature:3|A': [{ way: 'via the keyboard', key: 'a.feature:3|A · via the keyboard', status: 'passed' }] } } } as unknown as ReportModel;

    expect(proofOf(played, fed()).unattributed).toBe(1);
  });

  // The suite delivers itself the event that triggers a scenario: seen on a watched topic, it is no emission of the service.
  it('takes no event the run received for one the emitter sent', () => {
    const delivering = { project: 'inventory', scenarios: [{ key: 'a.feature:3|A' }], execution: { byScenario: { 'a.feature:3|A': { receivedEvents: [{ id: 'OrderConfirmed' }], otherReactions: [published(order)] } } } } as unknown as ReportModel;

    expect(proofOf(delivering, fed())).toMatchObject({ level: 'unjudged', missing: 'published' });
  });

  it('counts none when a scenario sends it in its act', () => {
    expect(proofOf(sentOutside(['a.feature:3|A'], ['a.feature:12|C']), fed())).not.toHaveProperty('unattributed');
  });
});
