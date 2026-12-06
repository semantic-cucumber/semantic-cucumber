import * as fs from 'node:fs';
import * as path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { replaceForOneRun } from '../../../../../tools/report-mutations/mutation-files';
import { reportMutations } from '../../../../../tools/report-mutations/report-suite';
import { mapDataOfPage, serveApplication, type ServedApplication } from '../../../../../tools/report-mutations/served-project';

// An arrow whose emitter publishes what no scenario of its receiver is fed is joined by name only.
const reserveStock = path.resolve(__dirname, '../../../inventory/src/reserve-stock.ts');
const suites = ['inventory', 'notifications'].map((service) => reportMutations(`apps/demo-shop/${service}`));
let application: ServedApplication;
let page: string;

beforeAll(async () => {
  const mutant = replaceForOneRun(reserveStock, quantityWrittenAsText(fs.readFileSync(reserveStock, 'utf8')));
  try {
    await suites[0]!.play();
  } finally {
    mutant.restore();
  }
  await suites[1]!.play();
  application = await serveApplication(suites.map((suite) => suite.asPlayed));
  page = await (await application.fetch('/applications/demo-shop/')).text();
}, 40 * 60_000);
afterAll(async () => {
  application?.close();
  for (const suite of suites) await suite.cleanUp();
});

/** The mutant: inventory confirms an order with its quantity written as text. */
function quantityWrittenAsText(source: string): string {
  const confirmed = "return { type: 'OrderConfirmed', payload: { orderId, customer, sku, quantity } };";
  if (!source.includes(confirmed)) throw new Error('The mutant no longer finds where inventory confirms an order.');
  return source.replace(confirmed, "return { type: 'OrderConfirmed', payload: { orderId, customer, sku, quantity: String(quantity) } };");
}

type Told = { level: string; said: string; groups: { useCase: string; scenarios: { status: string; differences: { path: string; said: string }[] }[] }[] };
const proofOf = (from: string, eventId: string, to: string) => mapDataOfPage(page).proofs[`@demo-shop/${from}|${eventId}|@demo-shop/${to}`]! as unknown as Told;

// Read in the code: notifications' scenarios on OrderConfirmed are fed a quantity written as a number
// (notify-customer.feature), and inventory now publishes it as text.
describe('an event arrow whose emitter publishes what its receiver is never fed', () => {
  it('is joined by name only, no scenario of the receiver being fed what the emitter publishes', () => {
    const proof = proofOf('inventory', 'OrderConfirmed', 'notifications');

    expect(proof.level).toBe('name');
    expect(proof.groups.flatMap((group) => group.scenarios).every((scenario) => scenario.status !== 'credible')).toBe(true);
    const differences = proof.groups.flatMap((group) => group.scenarios).flatMap((scenario) => scenario.differences.map((difference) => difference.said));
    expect(differences).toContain('quantity: number here, string at @demo-shop/inventory');
  });

  it('leaves joined by content an arrow the mutant does not touch', () => {
    expect(proofOf('inventory', 'StockShortage', 'notifications').level).toBe('content');
  });
});
