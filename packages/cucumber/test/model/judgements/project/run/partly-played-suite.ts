import { scenarioKey } from '../../../../../src/vocabulary/scenario-identity';
import type { ScenarioModel } from '../../../../../src/model/scenario-model';
import type { ScenarioRun } from '../../../../../src/model/facts/run/execution';
import { buildReportModel, type ReportAnalysis, type ReportModel } from '../../../../../src/model/judgements/project/model';

const ORDERS = 'features/orders/place-order.feature';
const ORDER_ACCESS = 'features/orders/order-access.feature';
const CANCELLATION = 'features/orders/cancel-order.feature';
const CATALOG = 'features/catalog/browse.feature';

function scenario(feature: string, line: number, name: string, over: Partial<ScenarioModel> = {}): ScenarioModel {
  return {
    feature,
    scenario: name,
    line,
    key: scenarioKey(feature, line, name),
    actors: ['customer'],
    actions: [],
    outcomes: [],
    entities: [],
    facts: [],
    roles: [],
    rolesExplicit: false,
    scope: [],
    scopeExplicit: false,
    scopeKind: null,
    authentications: [],
    writes: [],
    dependencies: [],
    ...over,
  };
}

export const placed = scenario(ORDERS, 7, 'A customer places an order', { actions: ['Place an order'], outcomes: ['201'] });
export const refused = scenario(ORDER_ACCESS, 5, 'A visitor cannot place an order', { actions: ['Place an order'], outcomes: ['401'], actors: ['visitor'] });
export const cancelled = scenario(CANCELLATION, 6, 'A customer cancels an order', { actions: ['Cancel an order'], outcomes: ['204'] });
export const browsed = scenario(CATALOG, 9, 'A visitor browses the catalog', { actions: ['Browse the catalog'], outcomes: ['200'] });
export const viewed = scenario(CATALOG, 14, 'A visitor views a product', { actions: ['View a product'], outcomes: ['200'] });
export const restocked = scenario(CATALOG, 20, 'A product back in stock is announced', { triggered: ['Announce a product back in stock'], events: ['stock.replenished'] });
export const legacy = scenario(CATALOG, 31, 'An old scenario not migrated yet');
export const everyScenario = [placed, refused, cancelled, browsed, viewed, restocked, legacy];

export const analysis = {
  models: everyScenario,
  actions: [
    { name: 'placeOrder', description: 'Place an order', domain: 'orders', routes: [{ method: 'POST', path: '/orders' }], access: 'authenticated' },
    { name: 'cancelOrder', description: 'Cancel an order', domain: 'orders', routes: [{ method: 'DELETE', path: '/orders/:id' }], access: 'authenticated' },
    { name: 'browseCatalog', description: 'Browse the catalog', domain: 'catalog', routes: [{ method: 'GET', path: '/products' }], access: 'public' },
    { name: 'viewProduct', description: 'View a product', domain: 'catalog', routes: [{ method: 'GET', path: '/products/:id' }], access: 'public' },
    { name: 'listFeaturedProducts', description: 'List the featured products', domain: 'catalog', routes: [{ method: 'GET', path: '/products/featured' }], access: 'public' },
    { name: 'announceBackInStock', description: 'Announce a product back in stock', domain: 'catalog', routes: [], message: 'stockReplenished' },
  ],
  events: [{ name: 'stockReplenished', id: 'stock.replenished', topic: 'stock', line: 3 }],
  featureFiles: 4,
  stepFiles: 1,
} as unknown as ReportAnalysis;

export const inventory = { routes: [{ method: 'POST', path: '/orders' }, { method: 'DELETE', path: '/orders/{orderId}' }, { method: 'GET', path: '/products' }, { method: 'GET', path: '/products/{productId}' }, { method: 'GET', path: '/products/featured' }, { method: 'GET', path: '/stock' }] };

export const runOf = (model: ScenarioModel, calls: ScenarioRun['sutCalls'] = []): ScenarioRun => ({ feature: model.feature, scenario: model.scenario, line: model.line, status: 'passed', durationMs: 1, sutCalls: calls });
/** The report of a run of these scenarios, which says what it played of the suite: a part chosen by hand unless told otherwise. */
export const reportOf = (runs: readonly ScenarioRun[], suitePlayed: ScenarioRun['suitePlayed'] = 'part'): ReportModel => buildReportModel(analysis, { runs: runs.map((run) => ({ ...run, suitePlayed })), http: inventory });
