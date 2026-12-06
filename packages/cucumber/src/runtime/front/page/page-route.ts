import { assertionEvidence } from '../../fact-checks/assertion-evidence';
import { formatValue } from '../closest-element';
import { routeMatchesPattern } from '../../../vocabulary/route-pattern';

/** A typed page's route is a pattern: `/products/:sku` is the page of every product. */
export function assertOnPage(rows: unknown, pattern: string): void {
  const observed = (Array.isArray(rows) ? rows : [rows]) as readonly { route?: unknown }[];
  const onPage = observed.filter((row) => typeof row.route === 'string' && routeMatchesPattern(pattern, row.route));
  if (onPage.length === 0) {
    const routes = observed.map((row) => formatValue(row.route)).join(', ');
    throw new Error(`The route is not the page's ${pattern}; observed: ${routes || 'no route'}.`);
  }
  assertionEvidence.report(rows, onPage);
}
