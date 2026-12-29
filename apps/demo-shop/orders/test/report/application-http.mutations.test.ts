import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { reportMutations } from '../../../../../tools/report-mutations/report-suite';
import { httpArrows, incomingArrows, mapBoxes, sourceBoxes, stackedRoutes } from '../../../../../tools/report-mutations/map-markup';
import { mapDataOfPage, serveApplication, type PlayedProject, type ServedApplication } from '../../../../../tools/report-mutations/served-project';

// Orders' only run played place-order alone; the map tells it, and its HTTP arrows tell the
// routes that run called, with the requests it sent, and those it never called.
const suites = ['orders', 'inventory', 'catalog', 'shipping'].map((service) => reportMutations(`apps/demo-shop/${service}`));
let application: ServedApplication;
let page: string;

beforeAll(async () => {
  const ordersPlaced = suites[0]!.playNarrowedTo('features/ordering/place-order.feature');
  await suites[1]!.play();
  await suites[2]!.play();
  await suites[3]!.play();
  const played: PlayedProject[] = [ordersPlaced, suites[1]!.asPlayed, suites[2]!.asPlayed, suites[3]!.asPlayed];
  application = await serveApplication(played);
  page = await (await application.fetch('/applications/demo-shop/')).text();
}, 40 * 60_000);
afterAll(async () => {
  application?.close();
  for (const suite of suites) await suite.cleanUp();
});

const project = (service: string) => `@demo-shop/${service}`;
const routesOf = (from: string, to: string) => {
  const drawn = httpArrows(page).find((call) => call.from === project(from) && call.to === project(to));
  if (drawn === undefined) throw new Error(`No arrow from ${from} to ${to} on the map.`);
  return mapDataOfPage(page).calls[drawn.index]!.routes;
};
const routeOf = (from: string, to: string, route: string) => routesOf(from, to).find((shown) => shown.text.split(' · ')[0] === route)!;
const boxOf = (service: string) => mapBoxes(page).find((box) => box.service === project(service))!;

// Read in the code: orders' features hold 32 scenarios, 11 of them in place-order.feature. Placing an order reserves
// the stock with POST /reservations, sending { orderId, customer, sku, quantity }; only a cancellation releases it,
// with POST /releases, and place-order cancels nothing.
describe('the map of an application whose service ran part of its suite', () => {
  it('marks the box of that service as a partial run, with how much of its suite it played', () => {
    const orders = boxOf('orders');

    expect(orders.classes).toContain('partial');
    expect(orders.title).toContain('played 11 of its 32 scenarios');
    expect(boxOf('inventory').classes).not.toContain('partial');
  });

  it('tells, on an arrow, the route that run never called', () => {
    expect(routeOf('orders', 'inventory', 'POST /releases').text).toBe('POST /releases · never called during the run');
    expect(routeOf('orders', 'inventory', 'POST /reservations').text).not.toContain('never called');
  });

  it('names that route last beside the arrow, greyed, and explains the grey in the key', () => {
    const arrow = httpArrows(page).find((call) => call.from === project('orders') && call.to === project('inventory'))!;
    const stacked = stackedRoutes(page).filter((route) => route.call === arrow.index);

    expect(stacked.map((route) => [route.route, route.classes.includes('never')])).toEqual([
      ['POST /reservations', false],
      ['POST /releases', true],
    ]);
    expect(page).toContain('exchange.legend.neverCalled');
  });

  it('keeps the requests the run sent on a route, each with the scenario that sent it', () => {
    const samples = routeOf('orders', 'inventory', 'POST /reservations').samples;
    const confirmed = samples.find((sample) => sample.scenario.includes('The stock is reserved, the order is confirmed'));

    expect(confirmed).toBeDefined();
    expect(JSON.parse(confirmed!.body!)).toMatchObject({ sku: 'mug-blue', quantity: 2 });
    expect(routeOf('orders', 'inventory', 'POST /releases').samples).toEqual([]);
  });

  // Read in the code: orders publishes OrderCancelled when an order is cancelled, which place-order never does;
  // shipping declares the event in semantics/messages/orders.ts, the file named after its emitter.
  it('brings an event its run did not emit from the box of that service, not from a box outside the application', () => {
    const fromOutside = incomingArrows(page).map((arrow) => `${arrow.producer} → ${arrow.to}`);
    const senders = sourceBoxes(page).map((box) => box.label);

    expect(fromOutside).toContain(`${project('orders')} → ${project('shipping')}`);
    expect(senders).not.toContain('orders');
  });
});
