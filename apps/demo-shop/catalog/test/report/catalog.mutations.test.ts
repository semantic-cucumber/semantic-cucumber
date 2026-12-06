import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { reportMutations, type MutationHandle } from '../../../../../tools/report-mutations/report-suite';

const catalog = reportMutations('apps/demo-shop/catalog', { stack: 'kafka' });
const facts = catalog.sweep.without.Then.Fact().mutants;
const onTheBus = (mutant: MutationHandle) => mutant.swept?.systems.some((system) => system.startsWith('bus:')) === true;

beforeAll(() => catalog.play(), 20 * 60_000);
afterAll(() => catalog.cleanUp());

describe('every fact the suite checks', () => {
  for (const mutant of facts.filter((mutant) => !onTheBus(mutant))) {
    it(`is shown unasserted once "${mutant.removedStep}" is removed from "${mutant.scenario}"`, () => {
      expect(mutant).toShowWhatItsKindImplies();
    });
  }
});

describe('every status the suite asserts', () => {
  for (const mutant of catalog.sweep.without.Then.HttpStatus().mutants) {
    it(`leaves its case uncovered once "${mutant.removedStep}" is removed from "${mutant.scenario}"`, () => {
      expect(mutant).toShowWhatItsKindImplies();
    });
  }
});

describe('the holes left on purpose', () => {
  const priceChange = catalog.scenario('A merchandiser changes a price');

  it('shows the price history written and never asserted', () => {
    expect(priceChange).toShowHole('db:catalog.priceHistory'); // the price history the merchandiser's change writes
  });

  it('does not test a customer withdrawing a product, though it tests a customer changing a price', () => {
    expect(catalog.report).toHaveCase('Withdraw a product from sale', 'forbidden', 'missing'); // no 403 scenario on it
    expect(catalog.report).toHaveRight('Withdraw a product from sale', 'customer', 'unknown'); // no scenario has a customer withdraw
    expect(catalog.report).toHaveRight('Change the price of a product', 'customer', 'refused'); // "A customer cannot change a price": 403
  });
});

describe('the suite as written', () => {
  it('shows who may do what', () => {
    expect(catalog.report).toHaveRight('Create a product', 'merchandiser', 'allowed'); // Mia receives 201
    expect(catalog.report).toHaveRight('Read a product', 'visitor', 'allowed'); // the visitor receives 200
  });
});

// The findings of 088: these fail until it fixes them.
describe('what the report once got wrong', () => {
  it('shows the products collection the price step checks, not the whole database', () => {
    // "the price of … goes from … to …" observes catalogDb.collections.products.updated: its effect is that collection.
    expect(catalog.scenario('A merchandiser changes a price')).toHaveEffect('db:catalog.products');
  });

  // The figures the report shows; a change of the lib that moves them says so here.
  it('counts its scenarios, and the cases it covers out of those it expects, with the access rules', () => {
    // 4 browse + 7 manage-products + 8 reviews.
    expect(catalog.report.corpus.scenarios).toBe(19);
    // Expected and applicable cases only, the access rules applied; a 400 is no expected case:
    // Browse a category (public, :category) 1/2: nominal; notFound missing; unauthenticated, forbidden n/a.
    // Read a product (public, :sku) 2/2: nominal, notFound (withdrawn product) covered.
    // Read the reviews of a product (public, :sku) 2/2: nominal, notFound (product not on sale) covered.
    // Review a product (:sku) 3/4: nominal, unauthenticated (visitor 401), forbidden (merchandiser 403) covered;
    //   notFound missing; its 400 and its 503 (customers unavailable) are not expected cases.
    // Create a product (no path param) 1/3: nominal; unauthenticated, forbidden missing; 409 not an expected case.
    // Put a product on sale 1/4: nominal; unauthenticated, forbidden, notFound missing.
    // Change the price of a product 2/4: nominal, forbidden covered; unauthenticated, notFound missing; its 400 out of the count.
    // Withdraw a product from sale 1/4: nominal; unauthenticated, forbidden, notFound missing.
    // Covered 1+2+2+3+1+1+2+1 = 13, expected 2+2+2+4+3+4+4+4 = 25.
    expect(catalog.everywhere).toShowScore({ coveredCases: 13, totalCases: 25 });
  });

  it('asks customers for the name of whoever reviews, and tests it down', () => {
    expect(catalog.report).toHaveDependency('Review a product', 'customers:profiles', { failureTested: true }); // "No review is recorded while customers is unavailable"
  });

  for (const mutant of facts.filter(onTheBus)) {
    it(`shows "${mutant.removedStep}" unasserted once removed, on every run`, () => {
      expect(mutant).toShowWhatItsKindImplies();
    });
  }

  it('expects no unauthenticated or forbidden caller on the public reads of the catalogue', () => {
    // Demo-shop declares `access: 'public'` on both reads, these cases not applicable.
    expect(catalog.report).toHaveCase('Read a product', 'unauthenticated', 'n/a');
    expect(catalog.report).toHaveCase('Read a product', 'forbidden', 'n/a');
    expect(catalog.report).toHaveCase('Browse a category', 'unauthenticated', 'n/a');
    expect(catalog.report).toHaveCase('Browse a category', 'forbidden', 'n/a');
  });

  it('measures its HTTP routes against the routes of its OpenAPI', () => {
    const routes = catalog.report.http;
    // Every route of openapi.json is sent by a When of a scenario the kafka stack plays (no tag filter):
    // manage-products.feature:11 POST /products, browse.feature:16 GET /products/{sku}, browse.feature:11 the category,
    // manage-products.feature:28 PUT the price, :22 publish, :48 withdraw,
    // reviews.feature:17 GET the reviews, :10 POST a review.
    expect(routes).toMatchObject({ total: 8, covered: 8, orphans: [] });
    expect(routes?.untested.map((route) => `${route.method} ${route.path}`)).toEqual([]);
  });
});
