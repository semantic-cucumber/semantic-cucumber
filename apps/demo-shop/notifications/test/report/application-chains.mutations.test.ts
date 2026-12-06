import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { compactChain, type CrossingChain } from '../../../../../packages/cucumber/src/model/judgements/application/crossing-scenarios';
import { reportMutations } from '../../../../../tools/report-mutations/report-suite';
import { serveApplication, type ServedApplication } from '../../../../../tools/report-mutations/served-project';

// The Box of demo-shop listed OrderConfirmed as « IN → SH → NO », a sequence that never happens.
const suites = ['inventory', 'shipping', 'notifications', 'orders'].map((service) => reportMutations(`apps/demo-shop/${service}`));
let application: ServedApplication;
let chains: readonly CrossingChain[];

beforeAll(async () => {
  for (const suite of suites) await suite.play();
  application = await serveApplication(suites.map((suite) => suite.asPlayed));
  chains = await application.boxChains('demo-shop');
}, 40 * 60_000);
afterAll(async () => {
  application?.close();
  for (const suite of suites) await suite.cleanUp();
});

const chainOf = (eventId: string) => {
  const chain = chains.find((candidate) => candidate.eventId === eventId);
  if (chain === undefined) throw new Error(`No chain of ${eventId} in the Box; it lists ${chains.map((candidate) => candidate.eventId).join(', ')}.`);
  return chain;
};
const hopsOf = (chain: CrossingChain) => chain.hops.map((hop) => `${hop.fromService} → ${hop.toService}`).sort();
const projectOf = (service: string) => `@demo-shop/${service}`;
// The line the list draws, its marks read as their letters.
type LinePiece = { readonly text: string } | { readonly mark: { readonly letters: string } };
const drawnLineOf = (chain: CrossingChain) =>
  ((chain as CrossingChain & { line?: readonly LinePiece[] }).line ?? []).map((piece) => ('text' in piece ? piece.text : piece.mark.letters)).join('');

// Read in the services' code by a neutral agent: inventory publishes OrderConfirmed, shipping and notifications
// consume it and publish nothing on it; orders publishes OrderCancelled, which only shipping consumes.
describe('the chains of the Box of an application', () => {
  it('draw OrderConfirmed as a broadcast: shipping and notifications reached from inventory, never one from the other', () => {
    const chain = chainOf('OrderConfirmed');

    expect(drawnLineOf(chain)).toMatch(/^\w+ → \{\w+, \w+\}$/);
    expect(hopsOf(chain)).toEqual([`${projectOf('inventory')} → ${projectOf('notifications')}`, `${projectOf('inventory')} → ${projectOf('shipping')}`]);
    expect(compactChain(chain.shape, (name) => name.replace('@demo-shop/', ''))).toMatch(/^inventory → \{(shipping, notifications|notifications, shipping)\}$/);
  });

  it('draw OrderCancelled as the one hop it is', () => {
    expect(compactChain(chainOf('OrderCancelled').shape, (name) => name.replace('@demo-shop/', ''))).toBe('orders → shipping');
  });
});
