import { describe, expect, it } from 'vitest';
import { bindingsOf, misnamedParameters, parameterNamesOf, routePattern } from '../../src/http/route-template';

const matches = (template: string, bound: Readonly<Record<string, string>>, path: string) => new RegExp(`^${routePattern(template, bound)}$`, 'u').test(path);

describe('the parameters a route template names', () => {
  it('names each :parameter, a whole segment or part of one', () => {
    expect(parameterNamesOf('/orders/:orderId/files/:name.json')).toEqual(['orderId', 'name']);
  });
});

describe('the values bound to a route', () => {
  it('binds to the path the names the template has, and leaves the others to the query', () => {
    expect(bindingsOf('/orders/:orderId', { orderId: '7', status: 'open' })).toEqual({ path: { orderId: '7' }, query: { status: 'open' } });
  });

  it('never takes a name for the parameter whose name merely starts with it', () => {
    expect(bindingsOf('/orders/:orderId', { order: 'A' })).toEqual({ path: {}, query: { order: 'A' } });
  });
});

describe('the pattern a route template matches', () => {
  it('leaves an unbound parameter free within its segment', () => {
    expect(matches('/orders/:orderId', {}, '/orders/42')).toBe(true);
    expect(matches('/orders/:orderId', {}, '/orders/42/items')).toBe(false);
  });

  it('keeps what surrounds a parameter inside a segment', () => {
    expect(matches('/files/:name.json', {}, '/files/report.json')).toBe(true);
    expect(matches('/files/:name.json', {}, '/files/report.txt')).toBe(false);
  });

  it('takes a bound value as written or as a client that encodes its URL sends it', () => {
    expect(matches('/customers/:email', { email: 'alice@demo-shop.test' }, '/customers/alice@demo-shop.test')).toBe(true);
    expect(matches('/customers/:email', { email: 'alice@demo-shop.test' }, '/customers/alice%40demo-shop.test')).toBe(true);
    expect(matches('/customers/:email', { email: 'alice@demo-shop.test' }, '/customers/bob%40demo-shop.test')).toBe(false);
  });

  it('reads a dot of the template as a dot, not as any character', () => {
    expect(matches('/v1/a.b', {}, '/v1/axb')).toBe(false);
  });
});

describe('a bound name that looks like a path parameter written otherwise', () => {
  it('is the start of a parameter, or the same name in another case', () => {
    expect(misnamedParameters('/orders/:orderId/lines/:lineNo', { order: 'A', lineno: '2', status: 'open' })).toEqual([
      { bound: 'order', parameter: 'orderId' },
      { bound: 'lineno', parameter: 'lineNo' },
    ]);
  });

  it('is none when every name is a parameter or a plain query', () => {
    expect(misnamedParameters('/orders/:orderId', { orderId: '7', status: 'open' })).toEqual([]);
  });
});
