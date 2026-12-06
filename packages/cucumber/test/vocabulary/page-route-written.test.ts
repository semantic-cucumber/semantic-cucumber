import { describe, expect, it } from 'vitest';
import { pageRouteMiswritten } from '../../src/vocabulary/route-pattern';

describe('how the route of a page is written', () => {
  it('is right from its first /, as the address of the browser reads it', () => {
    expect(pageRouteMiswritten('/orders/:orderId')).toBeUndefined();
    expect(pageRouteMiswritten('/')).toBeUndefined();
  });

  // A page is known by its path: two pages that differ by their query would share every address of the screen, and
  // its query is given when it is opened.
  it('is refused with its path when it declares a query', () => {
    expect(pageRouteMiswritten('/orders?tab=:tab')).toEqual({ corrected: '/orders', declaresAQuery: true });
    expect(pageRouteMiswritten('/orders/:orderId?tab=:tab')).toEqual({ corrected: '/orders/:orderId', declaresAQuery: true });
    expect(pageRouteMiswritten('orders?tab=lines')).toEqual({ corrected: '/orders', declaresAQuery: true });
  });

  it('is corrected with its first / when written without one', () => {
    expect(pageRouteMiswritten('orders/:orderId')).toEqual({ corrected: '/orders/:orderId' });
    expect(pageRouteMiswritten(':shop/orders')).toEqual({ corrected: '/:shop/orders' });
    expect(pageRouteMiswritten('')).toEqual({ corrected: '/' });
  });

  // An address or a wildcard has no path to begin from: a slash in front would make another wrong route.
  it('is refused without a correction when it is no path', () => {
    expect(pageRouteMiswritten('http://localhost:4200/orders')).toEqual({});
    expect(pageRouteMiswritten('*')).toEqual({});
  });

  // A relative path, a fragment or a blank has no path the application serves: a slash in front would name another.
  it('is refused without a correction when it is a path relative to the page shown, or a fragment', () => {
    expect(pageRouteMiswritten('./orders')).toEqual({});
    expect(pageRouteMiswritten('../orders')).toEqual({});
    expect(pageRouteMiswritten('#/orders')).toEqual({});
    expect(pageRouteMiswritten(' /orders')).toEqual({});
  });
});
