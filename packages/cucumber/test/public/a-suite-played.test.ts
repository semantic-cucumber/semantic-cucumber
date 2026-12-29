import { beforeAll, describe, expect, it } from 'vitest';
import {
  ActorProperty,
  Actors,
  Messages,
  Given,
  initSemantics,
  now,
  Then,
  UseCases,
  When,
  type Credentials,
  type Infra,
  type Instant,
} from '../../src/index';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { playFeature, type Envelope } from './play-feature';

const FEATURE = `Feature: Orders

  Scenario: A customer places an order
    Given Alice is a customer
    And Alice has a voucher
    When Alice orders 2 units of mug
    Then Alice is told the order o-1 is placed

  Scenario: The stock confirms an order
    When the stock confirms the order o-1

  Scenario: A check that does not hold
    When the customer orders 1 units of mug
    Then the customer is told the order o-2 is placed
`;

class Customer extends Actors.Human {
  vouchers = 0;

  override credentials(): Credentials {
    return { headers: { Authorization: `Bearer ${this.name}` } };
  }
}

const placeOrder = UseCases.create({
  description: 'Place an order',
  http: {
    route: { method: 'POST', path: '/orders' },
    access: 'authenticated',
    exec: (http, { sku, quantity }: { sku: string; quantity: number }) => http.call<{ id: string }>({ body: { sku, quantity } }),
  },
});
const orderConfirmed = Messages.create<{ orderId: string }>({ topic: 'stock', name: 'OrderConfirmed', key: ({ orderId }) => orderId });
const voucher = new ActorProperty('holds a voucher', { establish: (actor) => void ((actor as Customer).vouchers += 1) });

const requests: Adapters.OutgoingHttpRequest[] = [];
const messages: Parameters<NonNullable<Infra['publishMessage']>>[0][] = [];
const introduced: Customer[] = [];
const momentsRead: Instant[] = [];

function declareTheSuite(): void {
  initSemantics({
    actors: { customer: Customer },
    infra: {
      activate: () => undefined,
      sendRequest: async (request) => {
        requests.push(request);
        return { status: 201, headers: {}, body: { id: 'o-1' } };
      },
      publishMessage: async (message) => void messages.push(message),
      messageFactories: { json: (type, payload) => ({ type, payload }) },
    },
  });

  Given.Actor('{actorName} is a {actorType}', ({ actorName, actorType }) => {
    const actor = Actors.create(actorName, actorType);
    introduced.push(actor as Customer);
    momentsRead.push(now());
    return actor;
  });
  Given.ActorHasProperty('{actor} has a voucher', voucher);
  When.ActorPerforms('(the ){actor} orders {quantity:int} units of {sku:word}', async ({ actor, quantity, sku }) => {
    momentsRead.push(now());
    await actor.performs(placeOrder, { sku, quantity });
  });
  When.MessageReceived('the stock confirms the order {orderId:word}', (incoming, { orderId }) => incoming.deliver(orderConfirmed, { orderId }));
  Then.Result('(the ){actor} is told the order {id:word} is placed').of(placeOrder, (result, { id }) => result.body.should.match({ id }));
}

function stepStatusesOf(scenario: string, envelopes: readonly Envelope[]): string[] {
  const pickle = envelopes.find((envelope) => envelope.pickle?.name === scenario)?.pickle;
  const testCase = envelopes.find((envelope) => envelope.testCase !== undefined && envelope.testCase.pickleId === pickle?.id)?.testCase;
  const phrases = new Set(testCase?.testSteps.filter((step) => step.pickleStepId !== undefined).map((step) => step.id));
  return envelopes.flatMap(({ testStepFinished }) => (testStepFinished !== undefined && phrases.has(testStepFinished.testStepId) ? [testStepFinished.testStepResult.status] : []));
}

describe('a suite written with the public entry alone, played by Cucumber', () => {
  let envelopes: readonly Envelope[] = [];
  let startedAt = 0;
  let endedAt = 0;

  beforeAll(async () => {
    startedAt = Date.now();
    ({ envelopes } = await playFeature(FEATURE, declareTheSuite));
    endedAt = Date.now();
  }, 60_000);

  it('passes the steps whose checks hold, and fails the one whose check does not', () => {
    expect(stepStatusesOf('A customer places an order', envelopes)).toEqual(['PASSED', 'PASSED', 'PASSED', 'PASSED']);
    expect(stepStatusesOf('The stock confirms an order', envelopes)).toEqual(['PASSED']);
    expect(stepStatusesOf('A check that does not hold', envelopes)).toEqual(['PASSED', 'FAILED']);
  });

  it('introduces an actor of the class its type is declared with, in the state its property establishes', () => {
    expect(introduced).toHaveLength(1);
    expect(introduced[0]).toBeInstanceOf(Customer);
    expect(introduced[0]).toMatchObject({ name: 'Alice', type: 'customer', vouchers: 1 });
  });

  it('calls the route of a use case with the credentials of the actor who performs it', () => {
    const called = requests.map(({ method, path: route, headers, body }) => ({ method, route, authorization: headers['Authorization'], body }));

    expect(called).toEqual([
      { method: 'POST', route: '/orders', authorization: 'Bearer Alice', body: { sku: 'mug', quantity: 2 } },
      { method: 'POST', route: '/orders', authorization: 'Bearer customer', body: { sku: 'mug', quantity: 1 } },
    ]);
  });

  it('publishes an event on its topic, under its key, in the format of its channel', () => {
    expect(messages.map(({ topic, key, body }) => ({ topic, key, body }))).toEqual([
      { topic: 'stock', key: 'o-1', body: { type: 'OrderConfirmed', payload: { orderId: 'o-1' } } },
    ]);
  });

  it('gives the steps of one scenario one now, taken while it is played', () => {
    const [atTheGiven, atTheWhen] = momentsRead;

    expect(atTheGiven?.written).toBe('now');
    expect(atTheWhen?.getTime()).toBe(atTheGiven?.getTime());
    expect(atTheGiven?.getTime()).toBeGreaterThanOrEqual(startedAt);
    expect(atTheGiven?.getTime()).toBeLessThanOrEqual(endedAt);
  });
});
