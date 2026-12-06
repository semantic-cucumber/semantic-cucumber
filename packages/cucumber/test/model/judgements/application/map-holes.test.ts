import { describe, expect, it } from 'vitest';
import type { ApplicationExchanges } from '../../../../src/model/judgements/application/application-exchanges';
import { NO_HTTP, type ExpectedRoute } from '../../../../src/model/judgements/application/http-links';
import { holeLine } from '../../../../src/report/pages/application/map/panel/hole-list-view';
import { holesOf } from '../../../../src/model/judgements/application/map-holes';
import { textsInEnglish } from '../../../report/texts-in-english';

const service = (name: string, partner = false) => ({ name, measured: true, emits: 0, receives: 0, ...(partner ? { partner: {} } : {}) });
const route = (method: string, path: string): ExpectedRoute => ({ system: 'orders', method, path });

describe('the holes of the map: what no test of the application plays yet', () => {
  it('names an event no service is tested receiving, a route the called service never plays, a route played for a service no service calls, each by an id that designates it', () => {
    const cancel = route('DELETE', '/orders/:id');
    const invoice = { method: 'POST', path: '/orders/{id}/invoice', scenarios: ['invoice.feature:4|invoice'] };
    const exchanges: ApplicationExchanges = {
      services: [service('storefront'), service('orders'), service('shipping')],
      edges: [],
      loose: [{ eventId: 'orderPlaced', fromService: 'orders' }],
      http: {
        ...NO_HTTP,
        links: [{ fromService: 'storefront', toService: 'orders', routes: [route('GET', '/orders/:id'), cancel], suspect: false, unplayed: [cancel] }],
        uncalled: [{ toService: 'orders', routes: [invoice] }],
      },
    };

    expect(holesOf(exchanges)).toEqual([
      { id: 'unreceivedEvent:orders:orderPlaced', kind: 'unreceivedEvent', fromService: 'orders', eventId: 'orderPlaced' },
      { id: 'unplayedRoute:storefront>orders:DELETE /orders/:id', kind: 'unplayedRoute', fromService: 'storefront', toService: 'orders', route: cancel },
      { id: 'uncalledRoute:orders:POST /orders/{id}/invoice', kind: 'uncalledRoute', toService: 'orders', route: invoice },
    ]);
  });

  it("leaves out what a partner emits: its receivers live in its own application", () => {
    const exchanges: ApplicationExchanges = {
      services: [service('orders'), service('payments', true)],
      edges: [],
      loose: [{ eventId: 'refundIssued', fromService: 'payments' }],
    };

    expect(holesOf(exchanges)).toEqual([]);
  });

  it('finds no route hole when no run told what the called service plays', () => {
    const exchanges: ApplicationExchanges = {
      services: [service('storefront'), service('orders')],
      edges: [],
      loose: [],
      http: { ...NO_HTTP, links: [{ fromService: 'storefront', toService: 'orders', routes: [route('GET', '/orders/:id')], suspect: false }] },
    };

    expect(holesOf(exchanges)).toEqual([]);
  });

  it('names a route the called service could not measure apart from the unplayed ones, with why, never as a test to write', () => {
    const read = route('GET', '/orders');
    const exchanges: ApplicationExchanges = {
      services: [service('storefront'), service('orders')],
      edges: [],
      loose: [],
      http: {
        ...NO_HTTP,
        links: [{ fromService: 'storefront', toService: 'orders', routes: [read], suspect: false, unplayed: [], unmeasured: { routes: [read], why: { cause: 'unrecordedCalls' } } }],
      },
    };

    expect(holesOf(exchanges)).toEqual([
      { id: 'unmeasuredRoute:storefront>orders:GET /orders', kind: 'unmeasuredRoute', fromService: 'storefront', toService: 'orders', route: read, why: { cause: 'unrecordedCalls' } },
    ]);
  });

  it('says in its line why a route is not measured: what to fix to know', () => {
    const hole = (why: { cause: 'unrecordedCalls' } | { cause: 'partialRun'; played: number; total: number }) =>
      ({ id: '', kind: 'unmeasuredRoute', fromService: 'storefront', toService: 'orders', route: route('GET', '/orders'), why }) as const;

    expect(textsInEnglish(holeLine(hole({ cause: 'unrecordedCalls' })))).toBe('GET /orders · storefront → orders — calls not recorded: set the baseUrl field of back() in the init.ts of orders');
    expect(textsInEnglish(holeLine(hole({ cause: 'partialRun', played: 1, total: 24 })))).toBe('GET /orders · storefront → orders — partial run, 1 of 24 scenarios: run the whole suite of orders again');
  });
});
