import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { reportMutations } from '../../../../../tools/report-mutations/report-suite';
import { httpArrows } from '../../../../../tools/report-mutations/map-markup';
import { mapDataOfPage, serveApplication, type ServedApplication } from '../../../../../tools/report-mutations/served-project';

// catalog reads the account of the signed-in customer on GET /customers/me (semantics/systems/customers.ts).
// customers serves that route under "Read my account", and GET /customers/:id under "Read a customer's account"
// (customers, semantics/domains/accounts/use-cases.ts).
const suites = ['catalog', 'customers'].map((service) => reportMutations(`apps/demo-shop/${service}`));
let application: ServedApplication;
let page: string;

beforeAll(async () => {
  for (const suite of suites) await suite.play();
  application = await serveApplication(suites.map((suite) => suite.asPlayed));
  page = await (await application.fetch('/applications/demo-shop/')).text();
}, 40 * 60_000);
afterAll(async () => {
  application?.close();
  for (const suite of suites) await suite.cleanUp();
});

describe('a call to a route written in full, beside one a parameter of which could stand for its segment', () => {
  it('names, in what the call may start, the use case of the route it reaches alone', () => {
    const toCustomers = httpArrows(page).find((call) => call.from === '@demo-shop/catalog' && call.to === '@demo-shop/customers');
    const started = (mapDataOfPage(page).calls[toCustomers!.index]!.flow ?? []).map((step) => step.text);

    expect(started).toEqual(['@demo-shop/catalog → @demo-shop/customers · GET /customers/me · use case "Read my account"']);
  });
});
