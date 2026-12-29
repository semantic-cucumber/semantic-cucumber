import { describe, expect, it } from 'vitest';
import { type SemanticOperation } from '../../../src/vocabulary/steps/convention';
import { withOperations } from '../../../src/runtime/steps/semantic-operations';
import { builtByLibrary } from '../../built-by-library';

type Shape = 'phrase' | 'options' | 'body';

/** What Cucumber received for the one step an operation registered, each argument by its kind. */
function receivedByCucumber(register: (operations: Record<SemanticOperation, (...args: unknown[]) => unknown>) => void): Shape[] {
  const received: unknown[][] = [];
  const define = (...args: unknown[]) => {
    received.push(args);
  };
  register(withOperations(define) as unknown as Record<SemanticOperation, (...args: unknown[]) => unknown>);
  expect(received).toHaveLength(1);
  return received[0]!.map((argument) => (typeof argument === 'string' ? 'phrase' : typeof argument === 'function' ? 'body' : 'options'));
}

const property = { name: 'restricted', establish: () => undefined };
const requests = builtByLibrary({ name: 'requests' });

describe('what an operation leaves Cucumber of the arguments it was given', () => {
  it.each<[string, (operations: Record<SemanticOperation, (...args: unknown[]) => unknown>) => void]>([
    ['an actor shown with its type', (o) => o.ActorIs('{actorName} is a {actorType}', () => undefined)],
    ['roles given as a list', (o) => o.ActorHasRoles('the {actor} is an admin', ['admin'])],
    ['roles given as a list, applied by a callback', (o) => o.ActorHasRoles('the {actor} is an admin', ['admin'], () => undefined)],
    ['roles applied by a callback alone', (o) => o.ActorHasRoles('the {actor} is an admin', () => undefined)],
    ['an access to a scope', (o) => o.ActorHasAccessToScope('the {actor} has access to order {order:scope}', () => undefined)],
    ['an access to a scope named by its label', (o) => o.ActorHasAccessToScope('the {actor} has access to another account', 'another account', () => undefined)],
    ['a property of the actor', (o) => o.ActorProperty('the {actor} email is unconfirmed', property)],
    ['a signed-in actor', (o) => o.ActorSignedIn('the {actor} is signed in')],
    ['a signed-out actor', (o) => o.ActorSignedOut('the {actor} is signed out')],
    ['invalid credentials, named by their label', (o) => o.ActorHasInvalidCredentials('the {actor} token expired', 'expired', () => undefined)],
    ['a state', (o) => o.State('the stock is empty')],
    ['a resource in a scope', (o) => o.ResourceInScope('a request {hash:resource} on order {order:scope}')],
    ['a resource in a scope named by its label', (o) => o.ResourceInScope('the requests of another account', 'another account')],
    ['an event received', (o) => o.MessageReceived('the order is paid', () => undefined)],
    ['an HTTP status the library checks', (o) => o.HttpStatus('the {actor} receives {int}')],
    ['a result', (o) => o.Result('the {actor} is answered')],
  ])('%s: the phrase and one body', (_name, register) => {
    expect(receivedByCucumber(register)).toEqual(['phrase', 'body']);
  });

  it.each<[string, (operations: Record<SemanticOperation, (...args: unknown[]) => unknown>) => void]>([
    ['an action performed', (o) => o.ActorPerforms('the {actor} pays', () => undefined)],
    ['an action performed, its default way named', (o) => o.ActorPerforms('the {actor} pays', 'by card', () => undefined)],
    ['a fact checked', (o) => o.Fact('the order is recorded')],
  ])('%s: the phrase, the options its timeout is read from when the step runs, and one body', (_name, register) => {
    expect(receivedByCucumber(register)).toEqual(['phrase', 'options', 'body']);
  });

  it('keeps the options the suite wrote second, and still one body', () => {
    expect(receivedByCucumber((o) => o.ActorHasRoles('the {actor} is an admin', { timeout: 1_000 }, ['admin']))).toEqual(['phrase', 'options', 'body']);
  });

  it('applies a state and a resource through their system, after the registration that left Cucumber its body', () => {
    expect(receivedByCucumber((o) => (o.State('the stock is empty') as { applyIn: (...args: unknown[]) => unknown }).applyIn(requests, () => undefined))).toEqual([
      'phrase',
      'body',
    ]);
  });
});
