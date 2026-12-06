import * as fs from 'node:fs';
import * as path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { replaceForOneRun } from '../../../../../tools/report-mutations/mutation-files';
import { reportMutations } from '../../../../../tools/report-mutations/report-suite';
import { eventArrows, eventTrunks, externalApiBoxes, httpArrows, incomingArrows, mapBoxes, sourceBoxes } from '../../../../../tools/report-mutations/map-markup';
import { mapDataOfPage, serveApplication, type ServedApplication } from '../../../../../tools/report-mutations/served-project';

// 131: the map of an application draws what reaches it from outside, its partners, its fronts and its shared events
// in their bands. customers is left unplayed on purpose; catalog is moved to an application of its own once played.
const catalogSettings = path.resolve(__dirname, '../../../catalog/semantic-cucumber.json');
const suites = ['inventory', 'shipping', 'notifications', 'orders', 'storefront', 'catalog'].map((service) => reportMutations(`apps/demo-shop/${service}`));
let application: ServedApplication;
let page: string;
let wholePage: string;

beforeAll(async () => {
  for (const suite of suites) await suite.play();
  application = await serveApplication(suites.map((suite) => suite.asPlayed));
  wholePage = await (await application.fetch('/applications/demo-shop/')).text();
  const moved = replaceForOneRun(catalogSettings, inItsOwnApplication(fs.readFileSync(catalogSettings, 'utf8')));
  try {
    page = await (await application.fetch('/applications/demo-shop/')).text();
  } finally {
    moved.restore();
  }
}, 40 * 60_000);
afterAll(async () => {
  application?.close();
  for (const suite of suites) await suite.cleanUp();
});

/** The server reads a project's application from its settings at each page: catalog now belongs to another one. */
function inItsOwnApplication(settings: string): string {
  return `${JSON.stringify({ ...(JSON.parse(settings) as object), application: 'catalog-team' }, null, 2)}\n`;
}

const project = (service: string) => `@demo-shop/${service}`;
const boxes = () => mapBoxes(page).map((box) => ({ ...box, partner: box.classes.includes('partner') }));
const boxOf = (service: string) => {
  const box = boxes().find((candidate) => candidate.service === project(service));
  if (box === undefined) throw new Error(`No box of ${service} on the map; it draws ${boxes().map((candidate) => candidate.service).join(', ')}.`);
  return box;
};
const applicationBoxes = () => boxes().filter((box) => !box.partner);
const edges = (html = page) => eventArrows(html);
const trunks = () => eventTrunks(page);
const calls = () => httpArrows(page);
/** Each HTTP arrow of a map: who calls, the service or the external system it reaches, the routes it carries. */
const routedCalls = (html: string) => {
  const data = mapDataOfPage(html);
  return httpArrows(html).map((call) => ({
    kind: call.kind,
    from: call.from,
    to: call.to ?? `external:${call.system}`,
    routes: data.calls[call.index]!.routes.map((route) => route.text.split(' · ')[0]!).sort(),
  }));
};
const sources = () => sourceBoxes(page);
const externalApis = () => externalApiBoxes(page).filter((api) => !api.classes.includes('ambiguous'));
const incomingInto = (service: string) => {
  const data = mapDataOfPage(page);
  return incomingArrows(page)
    .filter((arrow) => arrow.to === project(service))
    .map((arrow) => data.incoming[arrow.index]!);
};

// Read in the services' code: inventory publishes OrderConfirmed, which shipping and notifications both consume;
// every other event has a single consumer. notifications pushes orderShipped and orderDelivered to the storefront
// over its WebSocket. customers publishes CustomerRegistered and CustomerDeleted, which notifications consumes.
// orders calls catalog on GET /products/:sku, and catalog itself calls customers; orders calls a payment provider and
// shipping a carrier, neither a service of demo-shop.
// Every arrow of the map, against the code read by a neutral agent (apps/demo-shop/*/src). Events: orders publishes
// OrderCancelled (shipping consumes it); inventory OrderConfirmed (shipping, notifications), StockShortage and
// StockReplenished (notifications); shipping OrderShipped and OrderDelivered (notifications); catalog PriceChanged and
// ProductWithdrawn (nobody); customers CustomerRegistered and CustomerDeleted (notifications, customers unplayed here);
// notifications pushes orderShipped and orderDelivered to the storefront, which sends it `mute` on the same socket.
// HTTP between back services: orders calls catalog on GET /products/:sku and inventory on POST /reservations and
// POST /releases, plus a payment provider; shipping calls a carrier and customers; catalog calls customers;
// notifications a mail API.
describe('every arrow of the map, against the code', () => {
  const project = (service: string) => `@demo-shop/${service}`;
  const arrow = (eventId: string, from: string, to?: string) => `${eventId}: ${project(from)} → ${to === undefined ? 'nobody' : project(to)}`;

  it('draws an event arrow for each event a service publishes and another consumes, and no other', () => {
    const drawn = edges(wholePage).map((edge) => `${edge.eventId}: ${edge.from} → ${edge.to ?? 'nobody'}`).sort();

    expect(drawn).toEqual(
      [
        arrow('OrderCancelled', 'orders', 'shipping'),
        arrow('OrderConfirmed', 'inventory', 'shipping'),
        arrow('OrderConfirmed', 'inventory', 'notifications'),
        arrow('StockShortage', 'inventory', 'notifications'),
        arrow('StockReplenished', 'inventory', 'notifications'),
        arrow('OrderShipped', 'shipping', 'notifications'),
        arrow('OrderDelivered', 'shipping', 'notifications'),
        arrow('orderShipped', 'notifications', 'storefront'),
        arrow('orderDelivered', 'notifications', 'storefront'),
        arrow('mute', 'storefront', 'notifications'),
        arrow('PriceChanged', 'catalog'),
        arrow('ProductWithdrawn', 'catalog'),
      ].sort(),
    );
  });

  it('draws the HTTP arrows between the back services with the routes their code calls', () => {
    const between = routedCalls(wholePage).filter((call) => call.from !== project('storefront') && !call.to.startsWith('external:'));

    expect(between.map((call) => `${call.from} → ${call.to}: ${call.routes.join(', ')}`).sort()).toEqual(
      [`${project('orders')} → ${project('catalog')}: GET /products/:sku`, `${project('orders')} → ${project('inventory')}: POST /releases, POST /reservations`].sort(),
    );
  });

  it('draws the calls to what demo-shop does not serve here as external, from the services whose code makes them', () => {
    const callers = routedCalls(wholePage).filter((call) => call.to.startsWith('external:') && call.from !== project('storefront')).map((call) => call.from);

    expect([...new Set(callers)].sort()).toEqual([project('catalog'), project('notifications'), project('orders'), project('shipping')]);
  });
});

describe('the map of an application', () => {
  it('draws the one event two services receive from a same emitter as a trunk, and no other', () => {
    expect(trunks()).toEqual([`${project('inventory')}|OrderConfirmed`]);
    expect(edges().filter((edge) => edge.eventId === 'OrderConfirmed').map((edge) => edge.to).sort()).toEqual([project('notifications'), project('shipping')]);
  });

  it('draws what notifications pushes to the storefront as arrows marked as pushed', () => {
    const pushed = edges().filter((edge) => edge.from === project('notifications') && edge.to === project('storefront'));

    expect(pushed.map((edge) => edge.eventId).sort()).toEqual(['orderDelivered', 'orderShipped']);
    expect(pushed.filter((edge) => edge.label !== undefined).length).toBeGreaterThan(0);
    for (const { label } of pushed.filter((edge) => edge.label !== undefined)) expect(label).toMatch(/^🔌 /);
  });

  it('draws the events of a service the application does not hold as arriving from outside, above the services', () => {
    const fromCustomers = incomingInto('notifications');

    expect(fromCustomers.flatMap((group) => group.eventIds).sort()).toEqual(['CustomerDeleted', 'CustomerRegistered']);
    expect(fromCustomers.flatMap((group) => group.said).join(' ')).toContain('customers');
    const source = sources().find((candidate) => candidate.label === 'customers');
    expect(source).toBeDefined();
    for (const box of applicationBoxes().filter((candidate) => candidate.service !== project('storefront'))) expect(source!.y).toBeLessThan(box.y);
  });

  it('draws the front above the services it calls, nothing reaching it from outside', () => {
    const front = boxOf('storefront');

    for (const box of applicationBoxes().filter((candidate) => candidate.service !== front.service)) expect(front.y).toBeLessThan(box.y);
  });

  it('draws the external APIs below every service of the application', () => {
    expect(externalApis().length).toBeGreaterThan(0);
    const lowest = Math.max(...applicationBoxes().map((box) => box.y));
    for (const api of externalApis()) expect(api.y).toBeGreaterThan(lowest);
  });

  it('draws catalog, moved to an application of its own, as a partner below the services, reached by its callers', () => {
    const catalog = boxOf('catalog');

    expect(catalog.partner).toBe(true);
    // Under its name the partner's application; over it, in the hover, the application the map belongs to.
    expect(catalog.sub).toBe('catalog-team');
    expect(catalog.title).toContain('outside this application (demo-shop)');
    expect(calls().some((call) => call.from === project('orders') && call.to === project('catalog'))).toBe(true);
    expect(calls().filter((call) => call.from === project('catalog'))).toEqual([]);
    for (const box of applicationBoxes()) expect(catalog.y).toBeGreaterThan(box.y);
  });
});
