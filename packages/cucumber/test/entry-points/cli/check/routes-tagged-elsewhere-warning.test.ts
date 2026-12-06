import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { routesTaggedElsewhereWarning } from '../../../../src/entry-points/cli/check/routes-tagged-elsewhere-warning';

const found = [
  {
    domain: 'shipping',
    tags: ['order'],
    owners: ['order'],
    routes: [
      { method: 'POST', path: '/orders/:id/ship', useCase: 'Ship an order' },
      { method: 'GET', path: '/orders/:id/parcel', useCase: 'Track a parcel' },
    ],
  },
];

// The routes of a domain are those of its tags: check says where that contradicts the use cases, before any run.
describe('the warning of check on the routes a domain calls under the tag of another', () => {
  it('names the domain, the tag and the domain it attaches them to, each route and the use case that calls it, and the remedy', () => {
    const warning = routesTaggedElsewhereWarning(found, createTranslator(CATALOGS.en, 'en'));

    expect(warning?.text.split('\n')).toEqual([
      '⚠ 2 routes called by the use cases of the domain shipping carry the tag order. All the routes of the tag order are associated with the domain order, and these 2 routes are therefore counted under order.',
      '    POST /orders/:id/ship   called by “Ship an order”',
      '    GET /orders/:id/parcel   called by “Track a parcel”',
      '  → Give these routes a first tag of shipping in the OpenAPI, or move these use cases and their features under order.',
    ]);
    expect(warning?.summary).toBe('2 routes counted under the domain of their tag');
  });

  it('speaks of the one route and the one use case that calls it', () => {
    const one = [{ ...found[0]!, routes: [found[0]!.routes[0]!] }];

    expect(routesTaggedElsewhereWarning(one, createTranslator(CATALOGS.en, 'en'))?.text.split('\n').at(-1)).toBe(
      '  → Give this route a first tag of shipping in the OpenAPI, or move this use case and its features under order.',
    );
  });

  it('says nothing when no domain calls a route under the tag of another', () => {
    expect(routesTaggedElsewhereWarning([], createTranslator(CATALOGS.en, 'en'))).toBeUndefined();
  });
});
