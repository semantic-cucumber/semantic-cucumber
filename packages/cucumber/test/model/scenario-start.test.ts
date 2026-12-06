import { describe, expect, it } from 'vitest';
import { startedByOf } from '../../src/model/scenario-model';
import { startingActorsOf, startingEventOf } from '../../src/model/scenario-start';

describe('who starts a scenario', () => {
  it('is the actor playing its use case, and not the one its Background names', () => {
    const cancelling = { actors: ['customer', 'support agent'], actions: ['Cancel an order'], performances: [{ actor: 'support agent', action: 'Cancel an order' }], events: [] };

    expect(startedByOf(cancelling)).toEqual({ actors: ['support agent'] });
  });

  it('is each actor playing once, when the scenario plays twice', () => {
    const twice = { actors: ['customer'], actions: ['Place an order', 'Cancel an order'], performances: [{ actor: 'customer', action: 'Place an order' }, { actor: 'customer', action: 'Cancel an order' }] };

    expect(startedByOf(twice)).toEqual({ actors: ['customer'] });
  });

  it('is the event received when no one plays, whoever opened the page before it', () => {
    const shipped = { actors: ['customer'], actions: ['Show the customer the parcel left'], performances: [], events: ['orderShipped'] };

    expect(startedByOf(shipped)).toEqual({ event: 'orderShipped' });
  });

  it('is the actors named, for a scenario of gestures that plays no use case', () => {
    expect(startedByOf({ actors: ['visitor'], actions: [], performances: [], events: [] })).toEqual({ actors: ['visitor'] });
  });

  it('crosses every actor with every use case, for a model written without its performances', () => {
    expect(startedByOf({ actors: ['customer', 'auditor'], actions: ['Place an order'] })).toEqual({ actors: ['customer', 'auditor'] });
  });

  it('is no one, for a scenario that names no actor and receives nothing', () => {
    expect(startedByOf({ actors: [], actions: [] })).toBeUndefined();
  });
});

describe('what a view reads of who starts a scenario', () => {
  it('names the actors, and no event', () => {
    const played = { startedBy: { actors: ['customer'] } };

    expect([startingActorsOf(played), startingEventOf(played)]).toEqual([['customer'], undefined]);
  });

  it('names the event, and no actor', () => {
    const received = { startedBy: { event: 'orderShipped' } };

    expect([startingActorsOf(received), startingEventOf(received)]).toEqual([[], 'orderShipped']);
  });

  it('names nothing when no one starts it', () => {
    expect([startingActorsOf({}), startingEventOf({})]).toEqual([[], undefined]);
  });
});
