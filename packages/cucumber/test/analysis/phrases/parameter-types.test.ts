import { describe, expect, it } from 'vitest';
import { readActorTypes, readParameterTypes } from '../../../src/analysis/phrases/parameter-types';
import { composeAction, normaliseRoute } from '../../../src/vocabulary/steps/convention';

describe('readParameterTypes', () => {
  // Without the project's own types, `an {actor} calls {verb} {action}` does not compile and the analysis is blind.
  it('reads a type declared with a regular expression', () => {
    expect(
      readParameterTypes(`
defineParameterType({ name: 'verb', regexp: /GET|POST/, transformer: (s) => s });
`),
    ).toEqual([{ name: 'verb', regexp: 'GET|POST' }]);
  });

  it('reads a declaration over several lines', () => {
    expect(
      readParameterTypes(`
defineParameterType({
  name: 'route',
  regexp: /\\S+/,
  transformer: (s) => s,
});
`),
    ).toEqual([{ name: 'route', regexp: '\\S+' }]);
  });

  it('accepts an expression given as a string', () => {
    expect(readParameterTypes(`defineParameterType({ name: 'x', regexp: '[a-z]+' })`)).toEqual([
      { name: 'x', regexp: '[a-z]+' },
    ]);
  });

  it('ignores an incomplete declaration rather than guessing', () => {
    expect(readParameterTypes(`defineParameterType({ name: 'x' })`)).toEqual([]);
  });
});

describe('readActorTypes', () => {
  it('reads the declared actor types', () => {
    expect(
      readActorTypes(`
actorTypes.define('customer', { authorization: () => '…' });
actorTypes.define('internal service', {});
`),
    ).toEqual(['customer', 'internal service']);
  });

  it('returns an empty list when the project declares none', () => {
    expect(readActorTypes('const x = 1;')).toEqual([]);
  });
});

describe('normaliseRoute', () => {
  it('replaces an identifier with its template', () => {
    expect(normaliseRoute('/v1/shipment/shipment-com-1')).toBe('/v1/shipment/:id');
  });

  it('keeps version numbers', () => {
    expect(normaliseRoute('/v1/order/42')).toBe('/v1/order/:id');
    expect(normaliseRoute('/v2/order')).toBe('/v2/order');
  });

  it('drops the query string', () => {
    expect(normaliseRoute('/v1/checkout?limit=200')).toBe('/v1/checkout');
  });

  it('leaves a route without identifier untouched', () => {
    expect(normaliseRoute('/v2/orders')).toBe('/v2/orders');
  });
});

describe('composeAction', () => {
  // A Cucumber Expression readily splits a call into two parameters.
  it('joins the verb and the route back', () => {
    expect(composeAction({ verb: 'POST', action: '/v1/shipment/shipment-1' })).toBe(
      'POST /v1/shipment/:id',
    );
  });

  it('makes do with what it has', () => {
    expect(composeAction({ action: '/v1/order' })).toBe('/v1/order');
    expect(composeAction({ verb: 'GET' })).toBe('GET');
  });

  it('returns undefined when there is nothing to compose', () => {
    expect(composeAction({ actor: 'customer' })).toBeUndefined();
  });
});
