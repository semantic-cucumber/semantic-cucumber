import { describe, expect, it } from 'vitest';
import { routesTaggedElsewhere } from '../../../../../src/model/judgements/project/coverage/routes-tagged-elsewhere';

const ship = { method: 'POST', path: '/orders/:orderId/ship', tag: 'orders' };
const parcel = { method: 'GET', path: '/orders/:orderId/parcel', tag: 'orders' };
const list = { method: 'GET', path: '/orders', tag: 'orders' };
const unclaimed = { method: 'GET', path: '/carriers', tag: 'carrier' };
const untagged = { method: 'GET', path: '/health' };
const routes = [ship, parcel, list, unclaimed, untagged];
const tags = new Map<string, readonly string[]>([
  ['ordering', ['orders']],
  ['shipping', []],
  ['billing', ['billing']],
]);

// The routes of a domain are those of its tags: the routes its use cases call under a tag of another domain are counted there.
describe('the routes the use cases of a domain call under the tag of another domain', () => {
  it('names them for the domain whose use cases call them, with the tags and the domains these tags attach them to', () => {
    const useCases = [
      { domain: 'shipping', name: 'Ship an order', routes: [{ method: 'POST', path: '/orders/:orderId/ship' }] },
      { domain: 'shipping', name: 'Track a parcel', routes: [{ method: 'GET', path: '/orders/:orderId/parcel' }] },
    ];

    expect(routesTaggedElsewhere(routes, useCases, tags)).toEqual([
      {
        domain: 'shipping',
        tags: ['orders'],
        owners: ['ordering'],
        routes: [
          { method: 'POST', path: '/orders/:orderId/ship', useCase: 'Ship an order' },
          { method: 'GET', path: '/orders/:orderId/parcel', useCase: 'Track a parcel' },
        ],
      },
    ]);
  });

  it('names them for a domain that has its own tags too', () => {
    const useCases = [{ domain: 'billing', name: 'Bill the orders', routes: [{ method: 'GET', path: '/orders' }] }];

    expect(routesTaggedElsewhere(routes, useCases, tags).map((found) => [found.domain, found.routes.length])).toEqual([['billing', 1]]);
  });

  // A route under a tag no domain takes is outside every domain: the suggestion of a tag tells it, not this judgement.
  it('leaves alone the routes of a tag no domain takes, those without a tag, and those of the domain itself', () => {
    const useCases = [
      { domain: 'shipping', name: 'List the carriers', routes: [{ method: 'GET', path: '/carriers' }, { method: 'GET', path: '/health' }] },
      { domain: 'ordering', name: 'List the orders', routes: [{ method: 'GET', path: '/orders' }] },
    ];

    expect(routesTaggedElsewhere(routes, useCases, tags)).toEqual([]);
  });

  it('leaves alone the use cases of no domain the project takes', () => {
    const useCases = [{ domain: '—', name: 'Ship an order', routes: [{ method: 'POST', path: '/orders/:orderId/ship' }] }];

    expect(routesTaggedElsewhere(routes, useCases, tags)).toEqual([]);
  });

  // An excluded route that fits the call better is the route called: the call must not fall back on a counted one.
  it('leaves alone a call that reaches an excluded route, even when a counted route of another tag would fit it', () => {
    const shipAll = { method: 'POST', path: '/orders/all/ship', tag: 'internal' };
    const useCases = [{ domain: 'shipping', name: 'Ship every order', routes: [{ method: 'POST', path: '/orders/all/ship' }] }];

    expect(routesTaggedElsewhere([...routes, shipAll], useCases, tags, ['/orders/all/*'])).toEqual([]);
  });

  it('names a route once for its domain, whichever of its use cases call it', () => {
    const calling = (name: string) => ({ domain: 'shipping', name, routes: [{ method: 'POST', path: '/orders/o-42/ship' }] });

    expect(routesTaggedElsewhere(routes, [calling('Ship an order'), calling('Ship an order again')], tags)[0]?.routes).toEqual([
      { method: 'POST', path: '/orders/:orderId/ship', useCase: 'Ship an order' },
    ]);
  });
});
