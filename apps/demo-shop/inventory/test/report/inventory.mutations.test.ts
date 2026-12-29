import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { reportMutations } from '../../../../../tools/report-mutations/report-suite';
import { backWaysForwardShown, guidanceItemsShown } from '../../../../../tools/report-mutations/ways-forward';
import { departuresFromTheReference } from '../../../../../tools/report-mutations/reference-screens';
import { reportScreensOf } from '../../../../../tools/report-views/screens';

const inventory = reportMutations('apps/demo-shop/inventory', { stack: 'mysql,kafka' });

beforeAll(() => inventory.play(), 20 * 60_000);
afterAll(() => inventory.cleanUp());

describe('the screens of the suite as written', () => {
  it('are those of the reference, read as a replay', () => {
    expect(departuresFromTheReference('demo-shop-inventory', inventory.asPlayed)).toEqual([]);
  });
});

describe('every fact the suite checks', () => {
  for (const mutant of inventory.sweep.without.Then.Fact().mutants) {
    it(`is shown unasserted once "${mutant.removedStep}" is removed from "${mutant.scenario}"`, () => {
      expect(mutant).toShowWhatItsKindImplies();
    });
  }
});

describe('every status the suite asserts', () => {
  for (const mutant of inventory.sweep.without.Then.HttpStatus().mutants) {
    it(`leaves its case uncovered once "${mutant.removedStep}" is removed from "${mutant.scenario}"`, () => {
      expect(mutant).toShowWhatItsKindImplies();
    });
  }
});

// The one case the score of the suite as written says missing: restocking a product without a token (no 401 asserted).
describe('the call to action of the home', () => {
  it('asks to write the one missing case', () => {
    expect(backWaysForwardShown(inventory.report)).toEqual([{ kind: 'cases', count: 1 }]);
    expect(guidanceItemsShown(inventory.report, 'cases')).toEqual([{ label: 'Restock a product', detail: 'unauthenticated' }]);
  });
});

describe('the suite as written', () => {
  // The figures the report shows; a change of the lib that moves them says so here.
  it('counts its scenarios, and the cases it covers out of those it expects', () => {
    // 4 release-stock + 2 reservation-access + 3 reserve-stock + 1 read-stock + 5 restock; the default stack (mysql, kafka) filters no tag.
    expect(inventory.report.corpus.scenarios).toBe(15);
    // Expected and applicable cases only, a 400 no expected case; no path param, notFound only where a scenario asserts a 404:
    // Reserve the stock of an order 3/3: nominal, unauthenticated, forbidden covered; its 400 out of the count.
    // Release the stock of an order 3/3: nominal, unauthenticated, forbidden covered; its 400 out of the count.
    // Read the stock of products 1/1, public (unauthenticated, forbidden n/a): nominal covered by the visitor's 200.
    // Restock a product 3/4, restricted: nominal (Will, 200), forbidden (the internal service, 403),
    //   notFound (Will, 404, restock.feature:37) covered; unauthenticated (no 401) uncovered.
    expect(inventory.everywhere).toShowScore({ coveredCases: 10, totalCases: 11 });
  });

  it('covers the 404 a scenario gets on a route naming no resource, the product in the body', () => {
    expect(inventory.report).toHaveCase('Restock a product', 'notFound', 'covered'); // restock.feature:37, Will receives 404
  });

  it('lets only a service with the right reserve or release stock', () => {
    // The service with the reserve role gets a 2xx on both; a 2xx makes the actor allowed.
    expect(inventory.report).toHaveRight('Reserve the stock of an order', 'internal service', 'allowed');
    expect(inventory.report).toHaveRight('Release the stock of an order', 'internal service', 'allowed');
  });
});

// The findings of 088: these fail until it fixes them.
describe('what the report once got wrong', () => {
  // reserve-stock.feature names what the service is told, « RESERVED » or « SHORTAGE », with a placeholder called outcome.
  it('lists as response codes only the statuses its phrases assert', () => {
    const screens = JSON.stringify(reportScreensOf(inventory.report, new Date(0)));
    const listed = [...screens.matchAll(/"code":"([^"]*)"/g)].map((match) => match[1]!);

    expect(listed).toContain('200');
    expect([...new Set(listed.filter((code) => !/^\d{3}$/.test(code)))]).toEqual([]);
  });

  it('measures its HTTP routes against the routes of its OpenAPI', () => {
    const routes = inventory.report.http;
    // The mysql,kafka stack filters no tag, so the scenarios outside @migrated play too:
    // reserve-stock.feature:13 POST /reservations, release-stock.feature:7 POST /releases,
    // read-stock.feature:7 GET /stock, restock.feature:9 POST /restocks.
    expect(routes).toMatchObject({ total: 4, covered: 4, orphans: [] });
    expect(routes?.untested.map((route) => `${route.method} ${route.path}`)).toEqual([]);
  });
});
