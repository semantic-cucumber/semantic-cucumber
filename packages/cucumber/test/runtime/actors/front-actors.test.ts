import { describe, expect, it } from 'vitest';
import { Actors as BackActors } from '../../../src/index';
import { Actors } from '../../../src/entry-points/front';
import { Actor } from '../../../src/runtime/actors/actor';
import { identityOf } from '../../../src/runtime/actors/actor-identity';
import { ActorTypeRegistry } from '../../../src/runtime/actors/actor-registry';
import { SCREEN_GESTURES } from '../../../src/vocabulary/steps/screen-gestures';
import { ANONYMOUS } from '../../../src/runtime/actors/authentication';

describe('the actors of a front', () => {
  it('are people only: signed in or anonymous', () => {
    expect(Object.keys(Actors)).toEqual(['Human', 'Anonymous', 'create']);
  });

  it('are created by the same call as those of a back, in the scenario being played', () => {
    expect(Actors.create).toBe(BackActors.create);
  });

  it('are declared like any other, a class of the project and the anonymous one as is', () => {
    class Customer extends Actors.Human {}
    const types = new ActorTypeRegistry();

    types.define('customer', Customer);
    types.define('visitor', Actors.Anonymous);

    expect(types.names()).toEqual(['customer', 'visitor']);
    expect(new Customer('Alice', 'customer')).toBeInstanceOf(Actor);
  });

  it('alone have the gestures: an actor of a back has none', () => {
    const havingEveryGesture = (actor: object) => SCREEN_GESTURES.every((gesture) => gesture in actor);
    const havingOne = (actor: object) => SCREEN_GESTURES.some((gesture) => gesture in actor);

    expect(havingEveryGesture(new Actors.Human('Alice', 'customer'))).toBe(true);
    expect(havingEveryGesture(new Actors.Anonymous('visitor', 'visitor'))).toBe(true);
    expect(havingOne(new BackActors.Human('Alice', 'customer'))).toBe(false);
  });

  it('hold an anonymous one without credentials, which no class extends', () => {
    class Visitor extends Actors.Anonymous {}
    const visitor = new Actors.Anonymous('visitor', 'visitor');

    expect(visitor[ANONYMOUS]).toBe(true);
    expect(identityOf(visitor).credentials()).toEqual({});
    expect(() => new ActorTypeRegistry().define('visitor', Visitor)).toThrow(/Visitor.*extends Actors\.Anonymous, which cannot be extended/);
  });
});
