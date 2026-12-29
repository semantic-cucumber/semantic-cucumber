import { describe, expect, it } from 'vitest';
import { Actors } from '../../../src/index';
import { Actor, AnonymousActor, ConsumerActor, HumanActor, CronActor, ServiceActor, SystemActor, WebhookActor } from '../../../src/runtime/actors/actor';

describe('Actors — discoverable namespace of actor kinds', () => {
  it('maps each kind to its class (typed re-export, not a copy)', () => {
    expect(Actors.Human).toBe(HumanActor);
    expect(Actors.System).toBe(SystemActor);
    expect(Actors.Cron).toBe(CronActor);
    expect(Actors.Service).toBe(ServiceActor);
    expect(Actors.Anonymous).toBe(AnonymousActor);
    expect(Actors.Consumer).toBe(ConsumerActor);
    expect(Actors.Webhook).toBe(WebhookActor);
  });

  it('builds an actor of the right type through the namespace', () => {
    const customer = new Actors.Human('customer', 'human');
    expect(customer).toBeInstanceOf(HumanActor);
    expect(customer).toBeInstanceOf(Actor);
  });

  it('builds what a message or a third party triggers as a system, never as a person', () => {
    const stockUpdates = new Actors.Consumer('stock updates', 'stockUpdates');
    const paymentProvider = new Actors.Webhook('payment provider', 'paymentProvider');

    for (const actor of [stockUpdates, paymentProvider]) {
      expect(actor).toBeInstanceOf(SystemActor);
      expect(actor).not.toBeInstanceOf(HumanActor);
    }
    expect(stockUpdates).not.toBeInstanceOf(WebhookActor);
    expect(paymentProvider).not.toBeInstanceOf(ConsumerActor);
  });

  it('extends like the class, to declare a business actor', () => {

    class Customer extends Actors.Human {}
    expect(new Customer('bob', 'human')).toBeInstanceOf(HumanActor);
  });
});
