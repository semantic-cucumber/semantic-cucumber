import * as fs from 'node:fs';
import * as path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { replaceForOneRun } from '../../../../../tools/report-mutations/mutation-files';
import { reportMutations } from '../../../../../tools/report-mutations/report-suite';
import { httpArrows } from '../../../../../tools/report-mutations/map-markup';
import { drawnElements } from '../../../../../tools/report-mutations/page-markup';
import { mapDataOfPage, serveApplication, type ServedApplication } from '../../../../../tools/report-mutations/served-project';

// A route two services of the application serve is told, and no arrow carries it.
const catalogRoutes = path.resolve(__dirname, '../../../catalog/openapi.json');
const suites = ['orders', 'inventory', 'catalog'].map((service) => reportMutations(`apps/demo-shop/${service}`));
let application: ServedApplication;
let page: string;

beforeAll(async () => {
  await suites[0]!.play();
  await suites[1]!.play();
  const mutant = replaceForOneRun(catalogRoutes, servingReservationsToo(fs.readFileSync(catalogRoutes, 'utf8')));
  try {
    await suites[2]!.play();
  } finally {
    mutant.restore();
  }
  application = await serveApplication(suites.map((suite) => suite.asPlayed));
  page = await (await application.fetch('/applications/demo-shop/')).text();
}, 40 * 60_000);
afterAll(async () => {
  application?.close();
  for (const suite of suites) await suite.cleanUp();
});

/** The mutant: catalog publishes `POST /reservations`, which only inventory serves in its code. */
function servingReservationsToo(openApi: string): string {
  const document = JSON.parse(openApi) as { paths: Record<string, unknown> };
  document.paths['/reservations'] = { post: { summary: 'Mutant: a route inventory serves', responses: { '201': { description: 'Created' } } } };
  return JSON.stringify(document, null, 2);
}

const project = (service: string) => `@demo-shop/${service}`;
const routesOfArrow = (index: number) => mapDataOfPage(page).calls[index]!.routes.map((route) => route.text.split(' · ')[0]);
const routesOf = (from: string, to: string) => {
  const drawn = httpArrows(page).find((call) => call.from === project(from) && (call.to ?? call.system) === project(to));
  return drawn === undefined ? undefined : routesOfArrow(drawn.index);
};

// Read in the services' code: orders calls inventory on POST /reservations and POST /releases, catalog on
// GET /products/{sku}; inventory serves the first two, catalog the third.
describe('a route two services of an application serve', () => {
  it('is listed under the map, with the services that serve it', () => {
    const flagged = drawnElements(page, 'div', 'map-flags').map(({ body }) => body).join('');

    expect(flagged).toContain('POST /reservations, which @demo-shop/orders expects of inventory, is served by');
    expect(flagged).toContain(project('catalog'));
    expect(flagged).toContain(project('inventory'));
  });

  it('is carried by no arrow to one of its servers, while the routes each service alone serves keep theirs', () => {
    expect(routesOf('orders', 'inventory')).toEqual(['POST /releases']);
    expect(routesOf('orders', 'catalog')).toEqual(['GET /products/:sku']);
  });

  it('is carried by an arrow to a « ? » naming the services that serve it', () => {
    const doubt = httpArrows(page).filter((call) => call.kind === 'ambiguous' && call.from === project('orders'));

    expect(doubt.length).toBe(1);
    expect([...doubt[0]!.candidates!].sort()).toEqual([project('catalog'), project('inventory')]);
    expect(routesOfArrow(doubt[0]!.index)).toEqual(['POST /reservations']);
  });

  it('counts once, among the scenarios that called a route, the one a second way of doing played again', () => {
    // Read by a neutral agent in orders/src and the features: four scenarios of place-order reach POST /reservations
    // (:14, :25, :35, :46), and the first is played a second time by the legacy route (plan coverage): five calls.
    // Three scenarios of cancel-order reach POST /releases (:12, :21, :39), each played once.
    const saidOf = (index: number) => mapDataOfPage(page).calls[index]!.routes.map((route) => route.text);
    const doubt = httpArrows(page).find((call) => call.kind === 'ambiguous' && call.from === project('orders'));
    const toInventory = httpArrows(page).find((call) => call.from === project('orders') && (call.to ?? call.system) === project('inventory'));

    expect(saidOf(doubt!.index)).toEqual(['POST /reservations · 5 calls in 4 scenarios']);
    expect(saidOf(toInventory!.index)).toEqual(['POST /releases · 3 calls in 3 scenarios']);
  });
});
