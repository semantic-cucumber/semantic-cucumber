import { describe, expect, it } from 'vitest';
import { Actors } from '../../../src/index';
import { Actor, HumanActor, CronActor, ServiceActor, SystemActor } from '../../../src/runtime/actors/actor';

describe('Actors — discoverable namespace of actor kinds', () => {
  it('maps each kind to its class (typed re-export, not a copy)', () => {
    expect(Actors.Human).toBe(HumanActor);
    expect(Actors.System).toBe(SystemActor);
    expect(Actors.Cron).toBe(CronActor);
    expect(Actors.Service).toBe(ServiceActor);
  });

  it('builds an actor of the right type through the namespace', () => {
    const customer = new Actors.Human('customer', 'human');
    expect(customer).toBeInstanceOf(HumanActor);
    expect(customer).toBeInstanceOf(Actor);
  });

  it('extends like the class, to declare a business actor', () => {

    class Customer extends Actors.Human {}
    expect(new Customer('bob', 'human')).toBeInstanceOf(HumanActor);
  });
});
