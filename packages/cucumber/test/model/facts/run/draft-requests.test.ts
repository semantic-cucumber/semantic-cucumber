import { describe, expect, it } from 'vitest';
import { draftRequests } from '../../../../src/model/facts/run/draft-requests';

const readOrder = { description: 'Read an order', routes: [{ method: 'GET', path: '/v1/order/:id' }] };

describe('the requests of a draft', () => {
  it('names the use case whose route a request lands on', () => {
    expect(draftRequests([{ method: 'GET', path: '/v1/order/o1' }], [readOrder])).toEqual([{ method: 'GET', path: '/v1/order/o1', useCase: 'Read an order' }]);
  });

  it('names none when no use case has the route', () => {
    expect(draftRequests([{ method: 'POST', path: '/orders/batch' }], [readOrder])).toEqual([{ method: 'POST', path: '/orders/batch' }]);
  });

  it('prefers the use case of the route with the more literal segments, as the route coverage does', () => {
    const countOrders = { description: 'Count the orders', routes: [{ method: 'GET', path: '/v1/order/count' }] };

    expect(draftRequests([{ method: 'GET', path: '/v1/order/count' }], [readOrder, countOrders])[0]?.useCase).toBe('Count the orders');
  });

  it('tells each request once, however many times the scenario sent it', () => {
    const twice = [{ method: 'GET', path: '/v1/order/o1' }, { method: 'GET', path: '/v1/order/o1' }];

    expect(draftRequests(twice, [readOrder])).toHaveLength(1);
  });
});
