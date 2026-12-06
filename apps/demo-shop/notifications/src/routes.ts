import type { JsonRequest, JsonResponse } from '../../shared/src/json-http-server.ts';
import { parseStockAlert, type StockAlertStore } from './stock-alerts.ts';

export interface NotificationsDependencies {
  readonly isConsuming: () => boolean;
  readonly alerts: StockAlertStore;
  readonly newAlertId: () => string;
}

const STOCK_ALERT = /^\/stock-alerts\/([^/]+)$/;

export async function routeRequest(request: JsonRequest, dependencies: NotificationsDependencies): Promise<JsonResponse> {
  // Healthy only once the consumer receives its feed: a test that publishes
  // before that would race the subscription and lose its event.
  if (request.method === 'GET' && request.path === '/health') {
    return dependencies.isConsuming() ? { status: 200, body: { status: 'UP' } } : { status: 503, body: { status: 'STARTING' } };
  }
  if (request.method === 'POST' && request.path === '/stock-alerts') return createAlert(request, dependencies);
  const alert = request.method === 'DELETE' ? STOCK_ALERT.exec(request.path) : null;
  if (alert) return cancelAlert(dependencies, decodeURIComponent(alert[1]!));
  return { status: 404, body: { error: `No route for ${request.method} ${request.path}.` } };
}

// A visitor asks without signing in: the e-mail is where to write, nothing more is needed.
async function createAlert(request: JsonRequest, dependencies: NotificationsDependencies): Promise<JsonResponse> {
  const parsed = parseStockAlert(request.body);
  if ('error' in parsed) return { status: 400, body: { error: parsed.error } };
  const id = dependencies.newAlertId();
  await dependencies.alerts.add({ id, ...parsed });
  return { status: 201, body: { id } };
}

// The id is the only key to an alert: whoever was given it may take the alert back.
async function cancelAlert(dependencies: NotificationsDependencies, alertId: string): Promise<JsonResponse> {
  return (await dependencies.alerts.remove(alertId)) ? { status: 204, body: undefined } : { status: 404, body: { error: `No alert ${alertId}.` } };
}
