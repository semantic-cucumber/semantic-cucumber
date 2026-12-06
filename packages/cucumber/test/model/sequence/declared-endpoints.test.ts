import { describe, expect, it } from 'vitest';
import { declaredEndpoints, matchDeclaredEndpoint, routeMatchesPath } from '../../../src/model/sequence/declared-endpoints';

describe('declared endpoints', () => {
  const endpoints = declaredEndpoints([
    {
      system: 'customers:directory',
      backend: 'customers',
      view: 'directory',
      endpoints: [
        { method: 'get', path: '/users/:id', description: 'Read a user' },
        { description: 'Outbox operation without route' },
      ],
    },
  ]);

  it('keeps only routed endpoints, method normalized', () => {
    expect(endpoints).toEqual([
      { system: 'customers:directory', backend: 'customers', view: 'directory', method: 'GET', path: '/users/:id', description: 'Read a user' },
    ]);
  });

  it('matches a route as a suffix of the concrete path, parameters included', () => {
    expect(routeMatchesPath('/users/:id', '/api/v2/users/42')).toBe(true);
    expect(routeMatchesPath('/users/:id', '/users/42/orders')).toBe(false);
    expect(routeMatchesPath(undefined, '/users/42')).toBe(false);
  });

  it('requires the same method when the endpoint declares one', () => {
    expect(matchDeclaredEndpoint(endpoints, 'GET', '/users/42')?.description).toBe('Read a user');
    expect(matchDeclaredEndpoint(endpoints, 'POST', '/users/42')).toBeUndefined();
  });
});
