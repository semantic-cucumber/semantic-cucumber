import { describe, expect, it } from 'vitest';
import { exchangesOf, type ServiceEvents } from '../../../../src/model/judgements/application/application-exchanges';
import { partnersOf } from '../../../../src/model/judgements/application/application-partners';
import type { ExpectedRoute } from '../../../../src/model/judgements/application/http-links';

const events = (name: string, emitted: string[], received: string[] = []): ServiceEvents => ({ name, emitted, received: received.map((id) => ({ id, scenarios: 1 })) });
const route = (system: string, line: string): ExpectedRoute => ({ system, method: line.split(' ')[0]!, path: line.split(' ')[1]! });
const served = (...lines: string[]) => lines.map((line) => ({ method: line.split(' ')[0]!, path: line.split(' ')[1]! }));

const orders = { name: 'orders', events: events('orders', ['OrderPlaced'], ['PaymentTaken']), http: { served: served('POST /orders'), expected: [route('billing', 'POST /invoices')] } };
const stock = { name: 'stock', events: events('stock', [], ['OrderPlaced']) };

describe("an application's known partners", () => {
  it('are the projects outside it that receive or emit one of its events, kept to those events only', () => {
    const mail = { name: 'mail', application: 'Support', exchanges: { events: events('mail', ['MailSent'], ['OrderPlaced', 'TicketOpened']) } };
    const payments = { name: 'payments', exchanges: { events: events('payments', ['PaymentTaken', 'PaymentLogged']) } };

    expect(partnersOf([orders, stock], [mail, payments])).toEqual([
      { name: 'mail', partner: { application: 'Support' }, events: events('mail', [], ['OrderPlaced']) },
      { name: 'payments', partner: {}, events: events('payments', ['PaymentTaken']) },
    ]);
  });

  it('are the projects that serve a route the application calls, kept to the routes they serve, none they call', () => {
    const billing = { name: 'billing', exchanges: { http: { served: served('POST /invoices'), expected: [route('ledger', 'POST /entries')] } } };

    expect(partnersOf([orders, stock], [billing])).toEqual([{ name: 'billing', partner: {}, http: { served: served('POST /invoices'), expected: [] } }]);
  });

  it('leave out a project that exchanges nothing with the application', () => {
    const tool = { name: 'tool', exchanges: { events: events('tool', ['Built'], ['Deployed']) } };

    expect(partnersOf([orders, stock], [tool])).toEqual([]);
  });

  it('leave out a project named like a service of the application: a copy of it, not a partner', () => {
    const copy = { name: 'stock', exchanges: { events: events('stock', [], ['OrderPlaced']) } };

    expect(partnersOf([orders, stock], [copy])).toEqual([]);
  });

  it('leave out a route two partners serve: the API stays unknown', () => {
    const billing = { name: 'billing', exchanges: { http: { served: served('POST /invoices'), expected: [] } } };
    const billingMirror = { name: 'billing-mirror', exchanges: { http: { served: served('POST /invoices'), expected: [] } } };

    expect(partnersOf([orders, stock], [billing, billingMirror])).toEqual([]);
  });
});

describe('the exchanges of an application with its partners', () => {
  it('carry a route to the service of the application that serves it, before a partner that serves it too', () => {
    const invoices = { name: 'invoices', http: { served: served('POST /invoices'), expected: [] } };
    const billing = { name: 'billing', partner: {}, http: { served: served('POST /invoices'), expected: [] } };

    expect(exchangesOf([orders, invoices, billing]).http?.links.map((link) => link.toService)).toEqual(['invoices']);
  });

  it('draw no event between two partners', () => {
    const mail = { name: 'mail', partner: {}, events: events('mail', ['MailSent'], ['OrderPlaced']) };
    const archive = { name: 'archive', partner: {}, events: events('archive', [], ['MailSent']) };

    expect(exchangesOf([orders, mail, archive]).edges.map((edge) => `${edge.fromService} → ${edge.toService}`)).toEqual(['orders → mail']);
  });

  it('name each partner with its application, none for a project of none', () => {
    const mail = { name: 'mail', partner: { application: 'Support' }, events: events('mail', [], ['OrderPlaced']) };

    expect(exchangesOf([orders, mail]).services.map((service) => service.partner)).toEqual([undefined, { application: 'Support' }]);
  });
});
