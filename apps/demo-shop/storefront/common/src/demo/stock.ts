import { isEmailAddress } from '../notifications-api';
import { nextId } from './database';
import { json, refused, type DemoCall, type DemoResponse, type DemoService } from './http';

function stockLevels({ request, database }: DemoCall): DemoResponse {
  const skus = (request.query.get('skus') ?? '').split(',').filter(Boolean);
  const levels = database.products
    .filter((product) => skus.includes(product.sku))
    .map((product) => (product.expectedBack === undefined ? { sku: product.sku, available: product.available } : { sku: product.sku, available: product.available, expectedBack: product.expectedBack }));
  return json(200, levels);
}

export const inventoryService: DemoService = [{ method: 'GET', pattern: '/stock', handle: stockLevels }];

function createAlert({ request, database }: DemoCall): DemoResponse {
  const { sku, email, categoryDeals } = (request.body ?? {}) as { sku?: unknown; email?: unknown; categoryDeals?: unknown };
  if (typeof sku !== 'string' || typeof email !== 'string' || !isEmailAddress(email)) return refused(400, 'An alert needs a product and an e-mail address.');
  const alert = { id: nextId(database, 'al'), sku, email: email.trim(), categoryDeals: categoryDeals === true };
  database.alerts.push(alert);
  return json(201, { id: alert.id });
}

function cancelAlert({ params, database }: DemoCall): DemoResponse {
  const before = database.alerts.length;
  database.alerts = database.alerts.filter((alert) => alert.id !== params['alertId']);
  return database.alerts.length < before ? json(204) : refused(404, 'No such alert.');
}

export const notificationsService: DemoService = [
  { method: 'POST', pattern: '/stock-alerts', handle: createAlert },
  { method: 'DELETE', pattern: '/stock-alerts/:alertId', handle: cancelAlert },
];
